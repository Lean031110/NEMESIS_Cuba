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
import type { EconomyWorldStore } from '@nemesis/economy-world';

/** Períodos de ciclo en ticks del mundo (tick estándar: 60 s). */
export const ECONOMY_CYCLE_TICKS = {
  restock: 1_440, // un día de juego
  cadecaRate: 10_080, // una semana de juego
  treasuryPeriod: 43_200, // un mes de juego
} as const;

/** Cadencia de la economía nacional viva (tick estándar: 60 s). */
export const ECONOMY_WORLD_CYCLE_TICKS = {
  logistics: 60, // cada hora de juego
  daily: 1_440, // un día de juego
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

export interface WorldLogisticsPayload {
  readonly executionTick: number;
  readonly tick: number;
}

export interface WorldDailyPayload {
  readonly cycle: number;
  /** Tick actual del worker; se usa para avanzar logística, no para el ciclo. */
  readonly tick: number;
  /** Tick programado del trabajo; define la identidad y la fecha del ciclo. */
  readonly scheduledTick: number;
  readonly day: string;
}

/**
 * Handlers deterministas: la única fuente de aleatoriedad es el RNG del
 * mundo persistido. Emite el evento versionado y el mensaje de outbox.
 */
function originalTick(job: ScheduledJob, period: number): number {
  const payload = job.payload;
  if (
    typeof payload !== 'object' ||
    !payload ||
    !('cycle' in payload) ||
    typeof payload.cycle !== 'number' ||
    !Number.isSafeInteger(payload.cycle) ||
    payload.cycle < 0 ||
    !job.dedupeKey.endsWith(':' + payload.cycle) ||
    payload.cycle * period > job.runAtTick
  )
    throw new Error('Ciclo inconsistente');
  return payload.cycle * period;
}

export function createEconomyCycleHandlers(): HandlerMap {
  return {
    'economy.state-market.restock': (job: ScheduledJob, ctx: JobContext) => {
      const roll = ctx.rng('economy').nextUint32();
      const payload: RestockCyclePayload = {
        cycle: originalTick(job, ECONOMY_CYCLE_TICKS.restock) / ECONOMY_CYCLE_TICKS.restock,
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
        cycle: originalTick(job, ECONOMY_CYCLE_TICKS.cadecaRate) / ECONOMY_CYCLE_TICKS.cadecaRate,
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
    'economy.world.logistics': (job: ScheduledJob, ctx: JobContext) => {
      const payload: WorldLogisticsPayload = {
        tick: originalTick(job, ECONOMY_WORLD_CYCLE_TICKS.logistics),
        executionTick: ctx.clock.tick,
      };
      ctx.publish({
        topic: 'economy.world.logistics',
        payload: payload as unknown as Parameters<JobContext['emit']>[0]['payload'],
        key: `${job.dedupeKey}:apply`,
      });
    },
    'economy.world.daily': (job: ScheduledJob, ctx: JobContext) => {
      const scheduledTick = originalTick(job, ECONOMY_WORLD_CYCLE_TICKS.daily);
      const cycle = Math.floor(scheduledTick / ECONOMY_WORLD_CYCLE_TICKS.daily);
      const worldMs = ctx.clock.epochMs + scheduledTick * ctx.clock.tickMs;
      const payload: WorldDailyPayload = {
        cycle,
        tick: ctx.clock.tick,
        scheduledTick,
        day: new Date(worldMs).toISOString().slice(0, 10),
      };
      ctx.publish({
        topic: 'economy.world.daily',
        payload: payload as unknown as Parameters<JobContext['emit']>[0]['payload'],
        key: `${job.dedupeKey}:apply`,
      });
    },
    'economy.treasury.period': (job: ScheduledJob, ctx: JobContext) => {
      const payload: TreasuryCyclePayload = {
        cycle:
          originalTick(job, ECONOMY_CYCLE_TICKS.treasuryPeriod) /
          ECONOMY_CYCLE_TICKS.treasuryPeriod,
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
  for (const job of economyWindows(tick, tick)) await store.scheduleJob(job);
}

/** Incluye cada frontera cruzada y reserva la siguiente, aun tras una caída. */
export function* economyWindows(previous: number, tick: number): Generator<ScheduledJob> {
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
    {
      period: ECONOMY_WORLD_CYCLE_TICKS.logistics,
      id: 'economy-world-logistics',
      handler: 'economy.world.logistics',
      dedupe: 'economy.world.logistics',
    },
    {
      period: ECONOMY_WORLD_CYCLE_TICKS.daily,
      id: 'economy-world-daily',
      handler: 'economy.world.daily',
      dedupe: 'economy.world.daily',
    },
  ];
  // Se programan la ventana actual y la siguiente. Los trabajos viven en
  // PostgreSQL: si el worker cae, el siguiente ciclo sigue programado y se
  // ejecuta al reiniciar. La clave de deduplicación hace la operación única.
  for (const window of windows) {
    const last = Math.floor(tick / window.period) + 1;
    for (let cycle = Math.floor(previous / window.period); cycle <= last; cycle++) {
      const runAtTick = window.period * cycle;
      if (runAtTick < 0) {
        continue;
      }
      yield createJob({
        id: `${window.id}-${cycle}`,
        subsystem: 'economy',
        handler: window.handler,
        runAtTick,
        payload: { cycle },
        dedupeKey: `${window.dedupe}:${cycle}`,
        maxAttempts: 3,
      });
    }
  }
}

function utcPeriod(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) {
    throw new Error('publicación cancelada: el lease ya no es vigente');
  }
}

function isIdempotencyConflict(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { readonly code?: unknown }).code === 'idempotency_conflict'
  );
}

/**
 * Consumidor de outbox económico: envuelve al transporte (JSONL hoy, broker
 * real mañana) y aplica en el ledger los temas economy.* antes de publicar.
 * La clave idempotente es la del mensaje: reintentos no duplican efectos.
 */
export function createEconomyOutboxPublisher(options: {
  readonly store: EconomyStore;
  readonly world?: EconomyWorldStore;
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
    throwIfAborted(signal);
    if (typeof message.topic === 'string' && message.topic.startsWith('economy.')) {
      try {
        await applyEconomyMessage(
          store,
          options.world,
          worldId,
          message,
          now(),
          { worldEpochMs, tickMs },
          signal,
        );
      } catch (caught) {
        // Si un intento anterior ya aplicó el mensaje con otro cuerpo
        // calculado, el ledger responde con conflicto de idempotencia. El
        // efecto ya está comprometido: el reintento solo debe publicarlo.
        if (!isIdempotencyConflict(caught)) throw caught;
      }
      // La transacción aplicada no se revierte; se evita publicar y se deja
      // que el reintento idempotente del scheduler cierre el mensaje.
      throwIfAborted(signal);
    }
    throwIfAborted(signal);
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
  world: EconomyWorldStore | undefined,
  worldId: string,
  message: OutboxMessage,
  at: Date,
  calendar: { worldEpochMs: number; tickMs: number },
  signal: AbortSignal,
): Promise<void> {
  const payload = (message.payload ?? {}) as Record<string, unknown>;
  throwIfAborted(signal);
  switch (message.topic) {
    case 'economy.state-market.restock': {
      throwIfAborted(signal);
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
      throwIfAborted(signal);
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
    case 'economy.world.logistics': {
      if (world === undefined) return;
      // Mensajes anteriores conservan tick como único instante disponible.
      const tick = payload['executionTick'] ?? payload['tick'];
      if (typeof tick !== 'number' || !Number.isSafeInteger(tick) || tick < 0)
        throw new Error('Tick logístico inválido');
      const nowMs = calendar.worldEpochMs + tick * calendar.tickMs;
      if (!Number.isSafeInteger(nowMs) || Math.abs(nowMs) > 8.64e15)
        throw new Error('Instante logístico fuera de rango');
      throwIfAborted(signal);
      await world.advanceForeignTrade(worldId, tick, { nowMs, tick });
      throwIfAborted(signal);
      await world.advanceLogistics(worldId, tick, { nowMs, tick });
      return;
    }
    case 'economy.world.daily': {
      if (world === undefined) return;
      const tick = typeof payload['tick'] === 'number' ? payload['tick'] : 0;
      const cycle = typeof payload['cycle'] === 'number' ? payload['cycle'] : 0;
      const day = typeof payload['day'] === 'string' ? payload['day'] : '1970-01-01';
      const scheduledTick =
        typeof payload['scheduledTick'] === 'number' ? payload['scheduledTick'] : tick;
      const nowMs = calendar.worldEpochMs + tick * calendar.tickMs;
      const scheduledMs = calendar.worldEpochMs + scheduledTick * calendar.tickMs;
      const context = { nowMs, tick };
      const scheduled = { nowMs: scheduledMs, tick: scheduledTick };
      if (!Number.isSafeInteger(nowMs) || Math.abs(nowMs) > 8.64e15)
        throw new Error('Instante logístico fuera de rango');
      throwIfAborted(signal);
      await world.advanceForeignTrade(worldId, tick, context);
      throwIfAborted(signal);
      await world.advanceLogistics(worldId, tick, context);
      throwIfAborted(signal);
      await world.runForeignTradeCycle(worldId, cycle, tick, context);
      throwIfAborted(signal);
      await world.runProductionCycle(worldId, cycle, scheduled);
      throwIfAborted(signal);
      await world.runReplenishmentCycle(worldId, cycle, tick, context);
      throwIfAborted(signal);
      await world.runPayrollCycle(worldId, day, scheduled);
      throwIfAborted(signal);
      await world.runHouseholdCycle(worldId, cycle, scheduled);
      throwIfAborted(signal);
      await world.updatePrices(worldId, cycle, scheduled);
      throwIfAborted(signal);
      await world.snapshotIndicators(worldId, cycle, scheduled);
      return;
    }
    case 'economy.treasury.period': {
      throwIfAborted(signal);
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
