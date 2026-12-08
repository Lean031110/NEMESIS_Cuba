/**
 * Ciclos económicos del worker: decisiones deterministas + aplicación contable.
 *
 * Arquitectura (doc 45 §5, doc 56 §13):
 *  1. El **motor determinista** ejecuta handlers que deciden CUÁNDO y con qué
 *     intensidad ocurre cada ciclo (RNG del mundo, eventos versionados y
 *     mensajes de outbox). El motor nunca toca SQL del ledger.
 *  2. El **consumidor de outbox** aplica el efecto en el ledger con su propia
 *     transacción y clave idempotente derivada de la clave del mensaje: un
 *     reintento del transporte nunca duplica efectos.
 *
 * El ledger (EconomyStore) sigue siendo la única autoridad de saldos.
 */
import {
  WORLD_EPOCH_MS,
  createJob,
  type HandlerMap,
  type JobContext,
  type OutboxMessage,
  type ScheduledJob,
} from '@nemesis/runtime';
import type { EconomyStore } from '@nemesis/economy-store';

/** Períodos de ciclo en ticks del mundo (tick estándar: 60 s). */
export const ECONOMY_CYCLE_TICKS = {
  restock: 1_440, // un día de juego
  cadecaRate: 10_080, // una semana de juego
  treasuryPeriod: 43_200, // un mes de juego
} as const;

export interface RestockCyclePayload {
  readonly cycle: number;
  /** Intensidad de reposición en bp sobre el déficit (0-10000), del RNG. */
  readonly intensityBp: number;
}

export interface CadecaRateCyclePayload {
  readonly cycle: number;
  /** Campo legado opcional; el consumidor usa la presión real del mercado. */
  readonly driftBp?: number;
}

export interface TreasuryCyclePayload {
  readonly cycle: number;
}

/**
 * Handlers deterministas: la única fuente de aleatoriedad es el RNG del
 * mundo persistido. Emite el evento versionado y el mensaje de outbox.
 */
export function createEconomyCycleHandlers(): HandlerMap {
  return {
    'economy.state-market.restock': (job: ScheduledJob, ctx: JobContext) => {
      const roll = ctx.rng('economy').nextUint32();
      const payload: RestockCyclePayload = {
        cycle: Math.floor(ctx.clock.tick / ECONOMY_CYCLE_TICKS.restock),
        intensityBp: 5_000 + (roll % 5_000), // 50 % a 100 % del déficit
      };
      ctx.emit({
        type: 'economy.state_market.restock_decided',
        version: 1,
        payload: payload as unknown as Parameters<JobContext['emit']>[0]['payload'],
        key: `${job.dedupeKey}:event`,
        subject: job.id,
      });
      ctx.publish({
        topic: 'economy.state-market.restock',
        payload: payload as unknown as Parameters<JobContext['emit']>[0]['payload'],
        key: `${job.dedupeKey}:apply`,
      });
    },
    'economy.cadeca.rate-review': (job: ScheduledJob, ctx: JobContext) => {
      const payload: CadecaRateCyclePayload = {
        cycle: Math.floor(ctx.clock.tick / ECONOMY_CYCLE_TICKS.cadecaRate),
      };
      ctx.emit({
        type: 'economy.cadeca.rate_reviewed',
        version: 1,
        payload: payload as unknown as Parameters<JobContext['emit']>[0]['payload'],
        key: `${job.dedupeKey}:event`,
        subject: job.id,
      });
      ctx.publish({
        topic: 'economy.cadeca.rate-review',
        payload: payload as unknown as Parameters<JobContext['emit']>[0]['payload'],
        key: `${job.dedupeKey}:apply`,
      });
    },
    'economy.treasury.period': (job: ScheduledJob, ctx: JobContext) => {
      const payload: TreasuryCyclePayload = {
        cycle: Math.floor(ctx.clock.tick / ECONOMY_CYCLE_TICKS.treasuryPeriod),
      };
      ctx.emit({
        type: 'economy.treasury.period_closed',
        version: 1,
        payload: payload as unknown as Parameters<JobContext['emit']>[0]['payload'],
        key: `${job.dedupeKey}:event`,
        subject: job.id,
      });
      ctx.publish({
        topic: 'economy.treasury.period',
        payload: payload as unknown as Parameters<JobContext['emit']>[0]['payload'],
        key: `${job.dedupeKey}:apply`,
      });
    },
  };
}

/** Programa los trabajos de ciclo vencidos en la ventana actual (idempotente). */
export async function scheduleEconomyCycleJobs(
  store: {
    scheduleJob(job: ScheduledJob): Promise<boolean>;
  },
  worldId: string,
  tick: number,
): Promise<void> {
  if (!Number.isSafeInteger(tick) || tick < 0) {
    return;
  }
  void worldId;
  const windows = [
    {
      period: ECONOMY_CYCLE_TICKS.restock,
      id: 'economy-restock',
      handler: 'economy.state-market.restock',
      dedupe: 'economy.state_market.restock',
    },
    {
      period: ECONOMY_CYCLE_TICKS.cadecaRate,
      id: 'economy-cadeca',
      handler: 'economy.cadeca.rate-review',
      dedupe: 'economy.cadeca.rate_review',
    },
    {
      period: ECONOMY_CYCLE_TICKS.treasuryPeriod,
      id: 'economy-treasury',
      handler: 'economy.treasury.period',
      dedupe: 'economy.treasury.period',
    },
  ];
  // Se programan la ventana actual y la siguiente. Los trabajos viven en
  // PostgreSQL: si el worker cae, el siguiente ciclo sigue programado y se
  // ejecuta al reiniciar. La clave de deduplicación hace la operación única.
  for (const window of windows) {
    const base = Math.floor(tick / window.period);
    for (const offset of [0, 1] as const) {
      const cycle = base + offset;
      const runAtTick = window.period * cycle;
      if (runAtTick < 0) {
        continue;
      }
      await store.scheduleJob(
        createJob({
          id: `${window.id}-${cycle}`,
          subsystem: 'economy',
          handler: window.handler,
          runAtTick,
          payload: { cycle },
          dedupeKey: `${window.dedupe}:${cycle}`,
          maxAttempts: 3,
        }),
      );
    }
  }
}

function utcPeriod(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
 * Consumidor de outbox económico: envuelve al transporte (JSONL hoy, broker
 * real mañana) y aplica en el ledger los temas economy.* antes de publicar.
 * La clave idempotente es la del mensaje: reintentos no duplican efectos.
 */
export function createEconomyOutboxPublisher(options: {
  readonly store: EconomyStore;
  readonly worldId: string;
  readonly now?: () => Date;
  readonly worldEpochMs?: number;
  readonly tickMs?: number;
  readonly write: (line: string) => void;
}): (message: OutboxMessage, signal: AbortSignal) => Promise<void> {
  const { store, worldId } = options;
  const now = options.now ?? (() => new Date());
  const worldEpochMs = options.worldEpochMs ?? WORLD_EPOCH_MS;
  const tickMs = options.tickMs ?? 60_000;
  return async function publish(message: OutboxMessage, signal: AbortSignal): Promise<void> {
    if (signal.aborted) {
      throw new Error('publicación cancelada: el lease ya no es vigente');
    }
    if (typeof message.topic === 'string' && message.topic.startsWith('economy.')) {
      await applyEconomyMessage(store, worldId, message, now(), { worldEpochMs, tickMs });
    }
    options.write(
      JSON.stringify({
        transport: 'jsonl',
        topic: message.topic,
        dedupeKey: message.dedupeKey,
        payload: message.payload,
        at: now().toISOString(),
      }),
    );
  };
}

async function applyEconomyMessage(
  store: EconomyStore,
  worldId: string,
  message: OutboxMessage,
  at: Date,
  calendar: { worldEpochMs: number; tickMs: number },
): Promise<void> {
  const payload = (message.payload ?? {}) as Record<string, unknown>;
  switch (message.topic) {
    case 'economy.state-market.restock': {
      // La intensidad del ciclo decide cuánto del déficit se repone; el
      // ledger limita el resultado a `restockUnits` y al presupuesto real.
      const rawIntensity = payload['intensityBp'];
      const intensityBp =
        typeof rawIntensity === 'number' && Number.isFinite(rawIntensity)
          ? Math.max(0, Math.min(10_000, Math.round(rawIntensity)))
          : 5_000;
      const products = await store.listStateProducts(worldId);
      const restocks = products
        .map((product) => {
          const capacity = Math.max(product.stockUnits, product.restockUnits * 2);
          const deficit = Math.max(0, capacity - product.stockUnits);
          const units = Math.min(product.restockUnits, Math.ceil((deficit * intensityBp) / 10_000));
          return { productId: product.productId, units };
        })
        .filter((r) => r.units > 0);
      await store.applyStateMarketRestock(worldId, {
        restocks,
        idempotencyKey: message.dedupeKey,
        decidedBy: 'economy-cycle',
      });
      return;
    }
    case 'economy.cadeca.rate-review': {
      const rate = await store.getCadecaRate(worldId);
      const pressureBp = await store.getMarketPressureBp(worldId);
      const bandBp = store.rules.cadeca.bandBp;
      const driftBp = Math.max(-bandBp, Math.min(bandBp, pressureBp));
      const next = Math.max(1, rate.rateMinor + Math.round((rate.rateMinor * driftBp) / 10_000));
      await store.applyCadecaRate(worldId, {
        rateMinor: next,
        decidedBy: 'economy-cycle',
        idempotencyKey: message.dedupeKey,
      });
      return;
    }
    case 'economy.treasury.period': {
      // El período fiscal sigue el calendario del mundo, no el reloj UTC del
      // host: mismo tick + misma regla => mismo período reproducible.
      const cycle = typeof payload['cycle'] === 'number' ? payload['cycle'] : 0;
      const worldMs =
        calendar.worldEpochMs + cycle * ECONOMY_CYCLE_TICKS.treasuryPeriod * calendar.tickMs;
      await store.applyTreasuryPeriod(worldId, {
        period: utcPeriod(new Date(worldMs)),
        idempotencyKey: message.dedupeKey,
      });
      return;
    }
    default:
      // Tema económico desconocido: se registra y no se aplica nada.
      return;
  }
}
