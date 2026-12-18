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
  PostgresRuntimeStore,
  WORLD_EPOCH_MS,
  createJob,
  type SqlClient,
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

const DAY_MS = 86_400_000;
type Calendar = { epochMs: number; tickMs: number };

// At most one boundary per window, even for non-minute ticks and partial days.
export function economyCatchUpLimit(configured: number, clock: Calendar): number {
  dailyPeriod(clock, 0);
  return Math.min(
    configured,
    Math.floor(DAY_MS / clock.tickMs),
    ECONOMY_WORLD_CYCLE_TICKS.logistics,
  );
}

// Cycle zero is the UTC date of genesis. Later cycles begin at the first tick
// on or after midnight. A retry's mutable runAtTick never defines the period.
export function dailyPeriod(clock: Calendar, cycle: number): Omit<WorldDailyPayload, 'tick'> {
  if (
    !Number.isSafeInteger(cycle) ||
    cycle < 0 ||
    !Number.isSafeInteger(clock.tickMs) ||
    clock.tickMs < 1 ||
    clock.tickMs > DAY_MS
  )
    throw new Error('Calendario diario inválido');
  const midnight = (Math.floor(clock.epochMs / DAY_MS) + cycle) * DAY_MS;
  const tick = Math.max(0, Math.ceil((midnight - clock.epochMs) / clock.tickMs));
  return { cycle, scheduledTick: tick, day: new Date(midnight).toISOString().slice(0, 10) };
}

export function verifyDailyMessage(
  clock: Calendar,
  key: string,
  payload: unknown,
): WorldDailyPayload {
  const match = /^economy\.world\.daily:(0|[1-9]\d*):apply$/.exec(key);
  if (!match) throw new Error('Identidad diaria inválida');
  const expected = dailyPeriod(clock, Number(match[1]));
  const actual = payload as Partial<WorldDailyPayload> | null;
  if (
    actual?.cycle !== expected.cycle ||
    actual.scheduledTick !== expected.scheduledTick ||
    typeof actual.tick !== 'number' ||
    !Number.isSafeInteger(actual.tick) ||
    actual.tick < expected.scheduledTick ||
    actual.day !== expected.day ||
    Object.keys(actual).length !== 4
  )
    throw new Error('Conciliar mensaje diario y recibos antes de continuar');
  return { ...expected, tick: actual.tick };
}

/** Conexión dedicada, sin transacción exterior: el mundo y sus pruebas de
 * entrega deben corresponder al mismo corte aunque otro worker avance. */
export async function readDailySnapshot(client: SqlClient, worldId: string) {
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  try {
    const runtime = new PostgresRuntimeStore(client);
    const world = await runtime.loadWorld(worldId);
    if (!world) throw new Error('No se recuperó el calendario del mundo inicializado');
    const clock = await runtime.loadClock(worldId);
    if (
      !clock ||
      clock.tick !== world.state.clock.tick ||
      clock.epochMs !== world.state.clock.epochMs ||
      clock.tickMs !== world.state.clock.tickMs
    )
      throw new Error('Reloj persistido contradictorio');
    // Un worker antiguo pudo usar la clave del tick B al completar A. Un
    // trabajo aún vivo no debe tener efectos: el commit actual es atómico.
    const occupied = await client.query(
      `SELECT j.id FROM runtime_jobs j
       WHERE j.world_id=$1 AND j.handler='world.tick' AND j.status IN ('pending','leased')
       AND (EXISTS (SELECT 1 FROM runtime_events e WHERE e.world_id=j.world_id
                    AND e.idempotency_key='world-tick:'||(j.payload->>'tick'))
         OR EXISTS (SELECT 1 FROM runtime_outbox o WHERE o.world_id=j.world_id
                    AND o.dedupe_key='world-tick:'||(j.payload->>'tick')))
       LIMIT 1`,
      [worldId],
    );
    if (occupied.rows.length) throw new Error('Conciliar la clave de world.tick antes del relevo');
    await verifyDailyCoverage(client, worldId, world.state.clock);
    const unmatched = await client.query(
      `SELECT 1 FROM economy_payroll_run p WHERE p.world_id=$1 AND (
       p.idempotency_key <> 'payroll:'||p.world_id||':'||p.company_id||':'||to_char(p.day,'YYYY-MM-DD')
       OR NOT EXISTS (SELECT 1 FROM runtime_outbox o WHERE o.world_id=p.world_id
         AND o.topic='economy.world.daily' AND o.payload->>'day'=to_char(p.day,'YYYY-MM-DD'))
       OR (p.paid_minor>0 AND NOT EXISTS (SELECT 1 FROM economy_journal j
          WHERE j.world_id=p.world_id AND j.id=p.journal_id))
       ) LIMIT 1`,
      [worldId],
    );
    if (unmatched.rows.length) throw new Error('Conciliar evidencia de nómina antes del relevo');
    await client.query('COMMIT');
    return world.state;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

// Una sola fotografía de ambas colas. No crear trabajos retrospectivos: un
// hueco puede ser una liquidación ya archivada o una pérdida de evidencia.
export async function verifyDailyCoverage(
  client: SqlClient,
  worldId: string,
  clock: Calendar & { tick: number },
): Promise<void> {
  dailyPeriod(clock, 0);
  if (
    !Number.isSafeInteger(clock.tick) ||
    clock.tick < 0 ||
    !Number.isSafeInteger(clock.epochMs) ||
    clock.epochMs < 0 ||
    !Number.isSafeInteger(clock.epochMs + clock.tick * clock.tickMs)
  )
    throw new Error('Calendario diario fuera de rango');
  const elapsed = (clock.epochMs % DAY_MS) + clock.tick * clock.tickMs;
  if (!Number.isSafeInteger(elapsed) || elapsed < 0)
    throw new Error('Calendario diario fuera de rango');
  const current = Math.floor(elapsed / DAY_MS);
  const result = await client.query(
    `
    SELECT (j.handler<>'economy.world.daily' OR j.subsystem<>'economy'
          OR o.topic<>'economy.world.daily' OR e.type<>'economy.world.daily.scheduled' OR e.version<>1) AS occupied,
           j.id, j.payload->'cycle' AS cycle, j.payload->'scheduledTick' AS planned,
           j.payload ? 'scheduledTick' AS has_planned,
           o.published_at_ms AS published, r.cycle_no AS closed,
           (r.status='completed' AND r.metrics->'dailyReceipt'=o.payload AND i.cycle_no IS NOT NULL) AS matched,
           i.cycle_no AS snapshot, j.run_at_tick AS tick, j.attempts,
           j.dedupe_key AS key, j.status, o.dedupe_key AS message, o.payload, o.dead_lettered_at_ms AS dead, e.tick AS executed, e.payload AS evidence, e.subject AS subject
    FROM (SELECT * FROM runtime_jobs WHERE world_id=$1 AND (handler='economy.world.daily' OR dedupe_key LIKE 'economy.world.daily:%' OR id LIKE 'economy-world-daily-%')) j
    FULL JOIN (SELECT * FROM runtime_outbox WHERE world_id=$1 AND (topic='economy.world.daily' OR dedupe_key LIKE 'economy.world.daily:%')) o
      ON o.dedupe_key=j.dedupe_key||':apply'
    FULL JOIN (SELECT * FROM runtime_events WHERE world_id=$1 AND (type='economy.world.daily.scheduled' OR idempotency_key LIKE 'economy.world.daily:%')) e
      ON e.idempotency_key=j.dedupe_key||':event'
    FULL JOIN (SELECT * FROM economy_cycle_run WHERE world_id=$1 AND cycle_kind='indicators') r
      ON to_jsonb(r.cycle_no)=j.payload->'cycle'
    FULL JOIN (SELECT cycle_no FROM economy_indicator_snapshot WHERE world_id=$1) i
      ON i.cycle_no=r.cycle_no`,
    [worldId],
  );
  if (clock.tick === 0 && result.rows.length === 0) return; // génesis, antes del primer calendario
  const seen = new Set<number>();
  for (const row of result.rows as Record<string, unknown>[]) {
    const cycle = row['cycle'];
    if (typeof cycle !== 'number' || seen.has(cycle))
      throw new Error('Origen diario ausente o duplicado');
    const period = dailyPeriod(clock, cycle);
    if (
      row['occupied'] === true ||
      row['id'] !== `economy-world-daily-${cycle}` ||
      row['key'] !== `economy.world.daily:${cycle}` ||
      (row['has_planned'] === true && row['planned'] !== period.scheduledTick) ||
      Number(row['tick']) < period.scheduledTick ||
      (row['attempts'] === 0 && Number(row['tick']) !== period.scheduledTick)
    )
      throw new Error('Conciliar calendario de trabajos diarios antes del relevo');
    if (row['status'] === 'dead' || row['dead'] != null)
      throw new Error('Ciclo diario agotado: conciliar antes de reanudar');
    if (row['status'] === 'done') {
      if (
        typeof row['message'] !== 'string' ||
        cycle > current ||
        row['subject'] !== row['id'] ||
        !row['evidence'] ||
        verifyDailyMessage(clock, row['message'], row['evidence']).tick !==
          Number(row['executed']) ||
        Number(row['executed']) > clock.tick ||
        Number(row['executed']) < Number(row['tick']) ||
        verifyDailyMessage(clock, row['message'], row['payload']).tick !==
          Number(row['executed']) ||
        verifyDailyMessage(clock, row['message'], row['payload']).cycle !== cycle
      )
        throw new Error('Trabajo diario sin evidencia de entrega compatible');
    } else if (row['message'] !== null || row['evidence'] != null) {
      throw new Error('Mensaje diario sin trabajo confirmado');
    }
    if (
      (row['published'] != null || row['closed'] != null || row['snapshot'] != null) &&
      row['matched'] !== true
    )
      throw new Error('Conciliar recibo de cierre diario antes del relevo');
    seen.add(cycle);
  }
  for (let cycle = 0; cycle <= current; cycle++) {
    if (!seen.has(cycle))
      throw new Error(`Falta evidencia del ciclo diario ${cycle}; detener el relevo`);
  }
}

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
export function createEconomyCycleHandlers(): HandlerMap {
  return {
    'economy.state-market.restock': (job: ScheduledJob, ctx: JobContext) => {
      const roll = ctx.rng('economy').nextUint32();
      const payload: RestockCyclePayload = {
        cycle: Math.floor(job.runAtTick / ECONOMY_CYCLE_TICKS.restock),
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
        cycle: Math.floor(job.runAtTick / ECONOMY_CYCLE_TICKS.cadecaRate),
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
      const payload: WorldLogisticsPayload = { tick: ctx.clock.tick };
      ctx.publish({
        topic: 'economy.world.logistics',
        payload: payload as unknown as Parameters<JobContext['emit']>[0]['payload'],
        key: `${job.dedupeKey}:apply`,
      });
    },
    'economy.world.daily': (job: ScheduledJob, ctx: JobContext) => {
      const cycle = (job.payload as Partial<WorldDailyPayload> | null)?.cycle;
      if (cycle === undefined || job.dedupeKey !== `economy.world.daily:${cycle}`)
        throw new Error('Identidad diaria inválida');
      const payload = { ...dailyPeriod(ctx.clock, cycle), tick: ctx.clock.tick };
      const planned = (job.payload as Partial<WorldDailyPayload>).scheduledTick;
      if (
        (planned !== undefined && planned !== payload.scheduledTick) ||
        job.runAtTick < payload.scheduledTick ||
        job.runAtTick > payload.tick
      )
        throw new Error('Trabajo diario reprogramado inválido');
      if (!Number.isSafeInteger(payload.tick) || payload.tick < payload.scheduledTick)
        throw new Error('Período diario aún no vencido');
      ctx.emit({
        type: 'economy.world.daily.scheduled',
        version: 1,
        subject: job.id,
        key: `${job.dedupeKey}:event`,
        payload: { ...payload },
      });
      ctx.publish({
        topic: 'economy.world.daily',
        payload: payload as unknown as Parameters<JobContext['emit']>[0]['payload'],
        key: `${job.dedupeKey}:apply`,
      });
    },
    'economy.treasury.period': (job: ScheduledJob, ctx: JobContext) => {
      const payload: TreasuryCyclePayload = {
        cycle: Math.floor(job.runAtTick / ECONOMY_CYCLE_TICKS.treasuryPeriod),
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
  calendar: Calendar = { epochMs: WORLD_EPOCH_MS, tickMs: 60000 },
): Promise<void> {
  if (!Number.isSafeInteger(tick) || tick < 0) {
    return;
  }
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
    const daily = window.handler === 'economy.world.daily';
    const base = daily
      ? Math.floor(((calendar.epochMs % DAY_MS) + tick * calendar.tickMs) / DAY_MS)
      : Math.floor(tick / window.period);
    for (const offset of [0, 1] as const) {
      const cycle = base + offset;
      const runAtTick = daily ? dailyPeriod(calendar, cycle).scheduledTick : window.period * cycle;
      if (runAtTick < 0) {
        continue;
      }
      await store.scheduleJob(
        createJob({
          id: `${window.id}-${cycle}`,
          subsystem: 'economy',
          handler: window.handler,
          runAtTick,
          payload: daily ? { cycle, scheduledTick: runAtTick } : { cycle },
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
        if (message.topic === 'economy.world.daily' || !isIdempotencyConflict(caught)) throw caught;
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
      if (world === undefined) throw new Error('OMEGA no disponible para aplicar el mensaje');
      const tick = typeof payload['tick'] === 'number' ? payload['tick'] : 0;
      const nowMs = calendar.worldEpochMs + tick * calendar.tickMs;
      throwIfAborted(signal);
      await world.advanceForeignTrade(worldId, tick, { nowMs, tick });
      throwIfAborted(signal);
      await world.advanceLogistics(worldId, tick, { nowMs, tick });
      return;
    }
    case 'economy.world.daily': {
      if (world === undefined) throw new Error('OMEGA no disponible para aplicar el mensaje');
      const { tick, scheduledTick, cycle, day } = verifyDailyMessage(
        { epochMs: calendar.worldEpochMs, tickMs: calendar.tickMs },
        message.dedupeKey,
        payload,
      );
      const nowMs = calendar.worldEpochMs + tick * calendar.tickMs;
      const dailyReceipt = { cycle, scheduledTick, tick, day };
      if (await world.dailyClosed(worldId, dailyReceipt)) return;
      const scheduledMs = calendar.worldEpochMs + scheduledTick * calendar.tickMs;
      const context = { nowMs, tick };
      const scheduled = { nowMs: scheduledMs, tick: scheduledTick };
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
      await world.snapshotIndicators(worldId, cycle, { ...scheduled, dailyReceipt });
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
