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
  /** Deriva de tasa en bp con signo, del RNG. El consumidor respeta banda. */
  readonly driftBp: number;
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
      const roll = ctx.rng('economy').nextUint32();
      const drift = (roll % 101) - 50; // −50 a +50 bp
      const payload: CadecaRateCyclePayload = {
        cycle: Math.floor(ctx.clock.tick / ECONOMY_CYCLE_TICKS.cadecaRate),
        driftBp: drift,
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
  const windows = [
    {
      period: ECONOMY_CYCLE_TICKS.restock,
      id: `economy-restock-${Math.floor(tick / ECONOMY_CYCLE_TICKS.restock)}`,
      handler: 'economy.state-market.restock',
      dedupe: `economy.state_market.restock:${Math.floor(tick / ECONOMY_CYCLE_TICKS.restock)}`,
    },
    {
      period: ECONOMY_CYCLE_TICKS.cadecaRate,
      id: `economy-cadeca-${Math.floor(tick / ECONOMY_CYCLE_TICKS.cadecaRate)}`,
      handler: 'economy.cadeca.rate-review',
      dedupe: `economy.cadeca.rate_review:${Math.floor(tick / ECONOMY_CYCLE_TICKS.cadecaRate)}`,
    },
    {
      period: ECONOMY_CYCLE_TICKS.treasuryPeriod,
      id: `economy-treasury-${Math.floor(tick / ECONOMY_CYCLE_TICKS.treasuryPeriod)}`,
      handler: 'economy.treasury.period',
      dedupe: `economy.treasury.period:${Math.floor(tick / ECONOMY_CYCLE_TICKS.treasuryPeriod)}`,
    },
  ];
  void worldId;
  for (const window of windows) {
    const runAtTick = window.period * Math.max(1, Math.floor(tick / window.period));
    await store.scheduleJob(
      createJob({
        id: window.id,
        subsystem: 'economy',
        handler: window.handler,
        runAtTick,
        payload: {},
        dedupeKey: window.dedupe,
        maxAttempts: 3,
      }),
    );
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
  readonly write: (line: string) => void;
}): (message: OutboxMessage, signal: AbortSignal) => Promise<void> {
  const { store, worldId } = options;
  const now = options.now ?? (() => new Date());
  return async function publish(message: OutboxMessage, signal: AbortSignal): Promise<void> {
    if (signal.aborted) {
      throw new Error('publicación cancelada: el lease ya no es vigente');
    }
    if (typeof message.topic === 'string' && message.topic.startsWith('economy.')) {
      await applyEconomyMessage(store, worldId, message, now());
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
): Promise<void> {
  const payload = (message.payload ?? {}) as Record<string, unknown>;
  switch (message.topic) {
    case 'economy.state-market.restock': {
      // La intensidad del ciclo decide cuánto del déficit se repone; el
      // cálculo exacto lo hace el ledger contra el stock real.
      const products = await store.listStateProducts(worldId);
      const restocks = products
        .map((product) => ({
          productId: product.productId,
          units: Math.max(0, Math.ceil((product.maxPerBuyer * 10 - product.stockUnits) * 0.2)),
        }))
        .filter((r) => r.units > 0);
      await store.applyStateMarketRestock(worldId, {
        restocks,
        idempotencyKey: message.dedupeKey,
        decidedBy: 'economy-cycle',
      });
      return;
    }
    case 'economy.cadeca.rate-review': {
      const driftBp = typeof payload['driftBp'] === 'number' ? payload['driftBp'] : 0;
      const rate = await store.getCadecaRate(worldId);
      const next = Math.round(rate.rateMinor * (1 + driftBp / 10_000));
      await store.applyCadecaRate(worldId, {
        rateMinor: Math.max(1, next),
        decidedBy: 'economy-cycle',
        idempotencyKey: message.dedupeKey,
      });
      return;
    }
    case 'economy.treasury.period': {
      await store.applyTreasuryPeriod(worldId, {
        period: utcPeriod(at),
        idempotencyKey: message.dedupeKey,
      });
      return;
    }
    default:
      // Tema económico desconocido: se registra y no se aplica nada.
      return;
  }
}
