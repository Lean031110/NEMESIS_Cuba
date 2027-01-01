/**
 * Worker durable: ejecuta un trabajo por transacción (doc 57 Fase 1).
 *
 * Contrato:
 * - El handler se ejecuta dentro de la transacción que guarda estado, eventos,
 *   outbox y el cierre del trabajo. Si algo falla, no queda nada a medias.
 * - `attempts` se incrementa al reclamar, no al terminar: un worker que muere
 *   consume un intento y el trabajo no se reclama para siempre.
 * - Tras un fallo, el trabajo vuelve a `pending` con retraso determinista o
 *   pasa a `dead` al agotar `max_attempts`.
 * - El outbox se publica al menos una vez; el consumidor deduplica con el
 *   inbox, de modo que una entrega repetida no repite el efecto.
 *
 * El cliente SQL debe ser una conexión dedicada: la transacción incluye el
 * handler y no se puede compartir con otra ejecución concurrente.
 */
import { randomUUID } from 'node:crypto';
import { WORLD_EPOCH_MS } from './clock.js';
import {
  RuntimeEngine,
  type HandlerMap,
  type PersistedRuntimeState,
  type RuntimeCheckpoint,
} from './engine.js';
import type { OutboxMessage } from './events.js';
import { OptimisticConcurrencyError, PersistenceError, PostgresRuntimeStore } from './postgres.js';
import { createJob, type ScheduledJob } from './scheduler.js';

export type RunOutcome = 'idle' | 'executed' | 'failed' | 'dead';

export interface OutboxLeaseDrainOptions {
  /**
   * Envía el mensaje fuera de PostgreSQL. El `signal` se aborta cuando el
   * publicador pierde el lease (renovación rechazada o fallo de base de
   * datos durante el heartbeat), para que el transporte pueda cancelar.
   */
  readonly publish: (message: OutboxMessage, signal: AbortSignal) => Promise<void>;
  /**
   * Fuente de tiempo en milisegundos. Se consulta **en cada paso** (reclamo,
   * renovación, liberación y confirmación), nunca se congela al inicio del
   * drenaje. Inyectable para pruebas deterministas.
   */
  readonly clock?: () => number;
  /** Publicador; por defecto el `owner` del worker. */
  readonly owner?: string;
  readonly leaseMs?: number;
  readonly maxMessages?: number;
  readonly baseBackoffMs?: number;
  readonly maxBackoffMs?: number;
  /**
   * Periodo de renovación mientras `publish()` está pendiente. Por defecto
   * `leaseMs / 3` (mínimo 1 ms) y siempre se limpia al terminar.
   */
  readonly heartbeatIntervalMs?: number;
  /** Token nuevo por reclamación; inyectable para pruebas deterministas. */
  readonly tokenFactory?: () => string;
}

/** Entero válido para las opciones del drenaje, con mínimo explícito. */
function requireDrainInt(value: number, label: string, min: number): number {
  if (!Number.isSafeInteger(value) || value < min) {
    throw new PersistenceError(
      `${label} inválido: ${String(value)} (se esperaba un entero seguro >= ${min})`,
    );
  }
  return value;
}

/**
 * Backoff determinista `base * 2^(attempts-1)` acotado a `maxMs`. El
 * exponente se limita antes de multiplicar para no desbordar el entero seguro.
 */
function backoffDelay(attempts: number, baseMs: number, maxMs: number): number {
  if (baseMs === 0) {
    return 0;
  }
  const exponent = Math.max(0, attempts - 1);
  if (exponent > 52) {
    return maxMs;
  }
  const scaled = baseMs * 2 ** exponent;
  return Number.isSafeInteger(scaled) ? Math.min(maxMs, scaled) : maxMs;
}

export interface OutboxLeaseDrainReport {
  readonly published: number;
  readonly failed: number;
  readonly dead: number;
  /** Envíos que ocurrieron pero cuyo lease ya no era vigente al confirmar. */
  readonly leasesLost: number;
}

function worldTickJob(tick: number): ScheduledJob {
  return createJob({
    id: `world-tick-${tick}`,
    subsystem: 'world',
    handler: 'world.tick',
    runAtTick: tick,
    payload: { tick },
    dedupeKey: `world.tick:${tick}`,
    // Reclamar consume un intento incluso si el proceso muere antes del handler.
    maxAttempts: 3,
  });
}

export interface ClockSyncOptions {
  /** Reserva el trabajo del tick alcanzado en la transacción del reloj. */
  readonly scheduleTick?: boolean;
  readonly periodicJobs?: (previous: number, tick: number) => Iterable<ScheduledJob>;
  /**
   * Ticks máximos aplicados en **una** llamada. Si el mundo quedó atrás, el
   * llamador repite sin dormir: el límite evita transacciones enormes, no
   * introduce deriva (el objetivo se recalcula con el reloj real).
   */
  readonly maxCatchUpTicks?: number;
}

export interface ClockSyncReport {
  readonly previousTick: number;
  readonly tick: number;
  readonly advanced: number;
  readonly targetTick: number;
  /** `true` si todavía queda avance pendiente para alcanzar el reloj real. */
  readonly catchUpPending: boolean;
}

export interface DurableWorkerOptions {
  readonly store: PostgresRuntimeStore;
  readonly worldId: string;
  readonly owner: string;
  readonly handlers: HandlerMap;
  readonly leaseMs?: number;
}

export class DurableWorker {
  readonly #store: PostgresRuntimeStore;
  readonly #worldId: string;
  readonly #owner: string;
  readonly #handlers: HandlerMap;
  readonly #leaseMs: number;

  constructor(options: DurableWorkerOptions) {
    if (options.worldId.trim().length === 0) {
      throw new PersistenceError('el mundo del worker no puede estar vacío');
    }
    if (options.owner.trim().length === 0) {
      throw new PersistenceError('el propietario del worker no puede estar vacío');
    }
    this.#store = options.store;
    this.#worldId = options.worldId;
    this.#owner = options.owner;
    this.#handlers = options.handlers;
    this.#leaseMs = options.leaseMs ?? 30_000;
  }

  get worldId(): string {
    return this.#worldId;
  }

  /** Crea el mundo si no existe (semilla explícita, nunca azar). */
  async ensureWorld(seed: string, epochMs = WORLD_EPOCH_MS, tickMs = 60_000): Promise<void> {
    const existing = await this.#store.loadWorld(this.#worldId);
    if (existing !== null) {
      return;
    }
    const engine = RuntimeEngine.create({ seed, worldId: this.#worldId, epochMs, tickMs });
    const checkpoint = engine.checkpoint();
    await this.#store.saveWorld(this.#worldId, checkpoint.state, checkpoint.stateHash, 0);
  }

  /** Carga estado, eventos y reconstruye el motor verificado. */
  async loadEngine(): Promise<{ engine: RuntimeEngine; version: number }> {
    const world = await this.#store.loadWorld(this.#worldId);
    if (world === null) {
      throw new PersistenceError(`el mundo ${this.#worldId} no existe`);
    }
    const events = await this.#store.loadEvents(this.#worldId);
    const checkpoint: RuntimeCheckpoint = {
      state: world.state,
      stateHash: world.stateHash,
      events,
    };
    const engine = RuntimeEngine.restore(checkpoint, {
      worldId: this.#worldId,
      owner: this.#owner,
      leaseMs: this.#leaseMs,
    });
    return { engine, version: world.version };
  }

  /**
   * Sincroniza el reloj del mundo con el **tiempo real transcurrido** desde el
   * epoch persistido. No avanza un tick por iteración del bucle: un segundo
   * real nunca produce más de un segundo simulado.
   *
   * El objetivo se calcula con `nowMs` inyectable (nunca con el reloj del
   * navegador ni con un contador interno). El avance se persiste de forma
   * atómica y serializado por fila, así que dos workers del mismo mundo no
   * duplican el reloj y un reinicio continúa desde el tick guardado.
   */
  async advanceWorldToNow(nowMs: number, options: ClockSyncOptions = {}): Promise<ClockSyncReport> {
    if (!Number.isSafeInteger(nowMs) || nowMs < 0) {
      throw new PersistenceError(`reloj inválido: ${String(nowMs)} (se esperaba un entero >= 0)`);
    }
    const maxCatchUpTicks = options.maxCatchUpTicks ?? 1_440;
    if (!Number.isSafeInteger(maxCatchUpTicks) || maxCatchUpTicks < 1) {
      throw new PersistenceError(`maxCatchUpTicks inválido: ${String(maxCatchUpTicks)}`);
    }

    const clock = await this.#store.loadClock(this.#worldId);
    if (clock === null) {
      throw new PersistenceError(`el mundo ${this.#worldId} no existe`);
    }
    if (nowMs < clock.epochMs) {
      return {
        previousTick: clock.tick,
        tick: clock.tick,
        advanced: 0,
        targetTick: clock.tick,
        catchUpPending: false,
      };
    }

    const elapsedMs = nowMs - clock.epochMs;
    const targetTick = Math.floor(elapsedMs / clock.tickMs);
    const report = await this.#store.advanceWorldClock(
      this.#worldId,
      targetTick,
      maxCatchUpTicks,
      options.scheduleTick ? worldTickJob : undefined,
      options.periodicJobs,
    );
    return { ...report, catchUpPending: report.tick < report.targetTick };
  }

  /**
   * Programa el trabajo durable `world.tick` de un tick concreto.
   *
   * El id y la clave son deterministas, y la inserción es «solo si falta»:
   * reintentos, reinicios o dos workers no crean dos veces el mismo tick ni
   * resucitan un trabajo ya completado.
   */
  /**
   * Programa un trabajo durable cualquiera (contrato público del scheduler).
   * Los módulos de dominio (economía, eventos, ...) usan este método para
   * registrar ciclos sin tocar las tablas del runtime.
   */
  async scheduleJob(job: ScheduledJob): Promise<boolean> {
    return this.#store.insertJobIfAbsent(this.#worldId, job);
  }

  async scheduleWorldTick(tick: number): Promise<boolean> {
    if (!Number.isSafeInteger(tick) || tick < 0) {
      throw new PersistenceError(`tick inválido: ${String(tick)}`);
    }
    return this.#store.insertJobIfAbsent(this.#worldId, worldTickJob(tick));
  }

  /**
   * Avanza el reloj manualmente `ticks` (operación explícita, no del bucle).
   * Se conserva para herramientas y pruebas; el worker de producción usa
   * `advanceWorldToNow`.
   */
  async advanceTime(ticks = 1): Promise<number> {
    const { engine, version } = await this.loadEngine();
    engine.advanceTime(ticks);
    const checkpoint = engine.checkpoint();
    await this.#store.saveWorld(this.#worldId, checkpoint.state, checkpoint.stateHash, version);
    return checkpoint.state.clock.tick;
  }

  /**
   * Reclama y ejecuta como mucho un trabajo. Devuelve qué ocurrió, sin lanzar
   * por un fallo de dominio (el fallo ya quedó registrado en la base).
   */
  async runOnce(nowMs: number): Promise<RunOutcome> {
    // Cargar estado para obtener el tick (necesario para reclamar).
    const initial = await this.loadEngine();
    const tick = initial.engine.clock.tick;

    const job = await this.#store.claimNextJob(
      this.#worldId,
      tick,
      this.#owner,
      nowMs,
      nowMs + this.#leaseMs,
    );
    if (job === null) {
      return 'idle';
    }

    let domainError: unknown = null;
    try {
      await this.#store.transaction(async () => {
        // Bloqueo del mundo para serializar workers del mismo mundo.
        const world = await this.#store.loadWorldForUpdate(this.#worldId);
        if (world === null) {
          throw new PersistenceError(`el mundo ${this.#worldId} no existe`);
        }
        const events = await this.#store.loadEvents(this.#worldId);
        const checkpoint: RuntimeCheckpoint = {
          state: world.state,
          stateHash: world.stateHash,
          events,
        };
        const engine = RuntimeEngine.restore(checkpoint, {
          worldId: this.#worldId,
          owner: this.#owner,
          leaseMs: this.#leaseMs,
        });

        const result = engine.runJob(job, this.#handlers);
        await this.#store.appendEvents(this.#worldId, result.events);
        await this.#store.appendOutbox(this.#worldId, result.outbox);
        await this.#store.saveWorld(this.#worldId, result.state, result.stateHash, world.version);
        await this.#store.finishJob(this.#worldId, job.id, 'done', this.#owner);
      });
    } catch (error) {
      domainError = error;
    }

    if (domainError !== null) {
      return this.#recordFailure(job, domainError);
    }
    return 'executed';
  }

  async #recordFailure(job: ScheduledJob, error: unknown): Promise<RunOutcome> {
    const message = error instanceof Error ? error.message : String(error);
    const reason =
      error instanceof OptimisticConcurrencyError
        ? `conflicto de versión: ${message}`
        : error instanceof PersistenceError
          ? `fallo de persistencia: ${message}`
          : message;

    const attempts = job.attempts;
    const exhausted = attempts >= job.maxAttempts;

    if (exhausted) {
      await this.#store.finishJob(this.#worldId, job.id, 'dead', this.#owner, reason);
      return 'dead';
    }

    await this.#store.deferJob(
      this.#worldId,
      job.id,
      this.#owner,
      job.runAtTick + attempts,
      reason,
    );
    return 'failed';
  }

  /**
   * Publica el outbox pendiente. Entrega al menos una vez; si el publicador
   * falla, el mensaje se reintenta y `attempts` lo refleja.
   */
  async drainOutbox(
    nowMs: number,
    publish: (message: OutboxMessage) => Promise<void>,
  ): Promise<{ published: number; failed: number }> {
    const messages = await this.#store.loadOutbox(this.#worldId);
    let published = 0;
    let failed = 0;

    for (const message of messages) {
      if (message.publishedAtMs !== undefined) {
        continue;
      }
      try {
        await publish(message);
        await this.#store.markOutboxPublished(this.#worldId, message.id, nowMs);
        published += 1;
      } catch {
        await this.#store.failOutbox(this.#worldId, message.id);
        failed += 1;
      }
    }

    return { published, failed };
  }

  /**
   * Publica el outbox con concesión durable (lease) por mensaje.
   *
   * Contrato:
   * - Primero se reclama y se confirma el lease en PostgreSQL; después se
   *   publica fuera; al final se confirma con el token. Ninguna transacción
   *   permanece abierta mientras se habla con el transporte.
   * - Dos publicadores concurrentes no reclaman el mismo mensaje mientras el
   *   lease está vigente (`FOR UPDATE SKIP LOCKED`).
   * - Un fallo de transporte libera el lease con backoff determinista; al
   *   agotar `max_attempts` el mensaje pasa a dead-letter inspeccionable.
   * - Si el envío pudo aceptarse y la confirmación falla (o el lease venció
   *   mientras se publicaba), el mensaje se reentrega: at-least-once. La
   *   unicidad del efecto la da el inbox del consumidor, no el publicador.
   * - Un fallo de PostgreSQL al confirmar **no** se trata como fallo de
   *   transporte: se propaga como `PersistenceError` para no reenviar a ciegas.
   */
  async drainOutboxLeased(options: OutboxLeaseDrainOptions): Promise<OutboxLeaseDrainReport> {
    const publish = options.publish;
    if (typeof publish !== 'function') {
      throw new PersistenceError('drainOutboxLeased requiere una función publish');
    }
    const owner = options.owner ?? this.#owner;
    if (owner.trim().length === 0) {
      throw new PersistenceError('el publicador del outbox no puede estar vacío');
    }
    const clock = options.clock ?? (() => Date.now());
    const readNow = (): number => {
      const value = clock();
      if (!Number.isSafeInteger(value) || value < 0) {
        throw new PersistenceError(`reloj inválido: ${String(value)} (se esperaba un entero >= 0)`);
      }
      return value;
    };
    const leaseMs = requireDrainInt(options.leaseMs ?? this.#leaseMs, 'duración de lease', 1);
    const maxMessages = requireDrainInt(options.maxMessages ?? 100, 'maxMessages', 0);
    const baseBackoffMs = requireDrainInt(options.baseBackoffMs ?? 1_000, 'baseBackoffMs', 0);
    const maxBackoffMs = requireDrainInt(
      options.maxBackoffMs ?? 60_000,
      'maxBackoffMs',
      baseBackoffMs,
    );
    const heartbeatIntervalMs = requireDrainInt(
      options.heartbeatIntervalMs ?? Math.max(1, Math.floor(leaseMs / 3)),
      'heartbeatIntervalMs',
      1,
    );
    const tokenFactory = options.tokenFactory ?? (() => randomUUID());

    let published = 0;
    let failed = 0;
    let dead = 0;
    let leasesLost = 0;

    for (let i = 0; i < maxMessages; i += 1) {
      const claimedAtMs = readNow();
      const token = tokenFactory();
      const lease = await this.#store.claimOutboxMessage({
        worldId: this.#worldId,
        owner,
        token,
        nowMs: claimedAtMs,
        leaseMs,
      });
      if (lease === null) {
        break;
      }

      // Heartbeat: renueva el lease mientras el transporte está pendiente. La
      // cadena serial evita renovaciones solapadas; `clearInterval` + `await`
      // garantizan que no queda ningún temporizador ni promesa en vuelo.
      const controller = new AbortController();
      let leaseLost = false;
      let heartbeatError: unknown = null;
      let heartbeat: Promise<void> = Promise.resolve();
      const timer = setInterval(() => {
        heartbeat = heartbeat.then(async () => {
          if (leaseLost || heartbeatError !== null) {
            return;
          }
          try {
            const renewed = await this.#store.renewOutboxLease({
              worldId: this.#worldId,
              messageId: lease.message.id,
              owner,
              token,
              nowMs: readNow(),
              leaseMs,
            });
            if (!renewed) {
              leaseLost = true;
              controller.abort(new PersistenceError('lease perdido durante el envío'));
            }
          } catch (error) {
            heartbeatError = error;
            leaseLost = true;
            controller.abort(error instanceof Error ? error : new PersistenceError(String(error)));
          }
        });
      }, heartbeatIntervalMs);
      timer.unref();

      let transportError: unknown = null;
      try {
        await publish(lease.message, controller.signal);
      } catch (error) {
        transportError = error;
      } finally {
        clearInterval(timer);
        await heartbeat;
      }

      // Un fallo de PostgreSQL en el heartbeat no es un fallo del transporte:
      // se propaga como error de persistencia y el lease queda para que venza.
      if (heartbeatError !== null) {
        const detail =
          heartbeatError instanceof Error ? heartbeatError.message : String(heartbeatError);
        throw new PersistenceError(
          `falló la renovación del lease de ${lease.message.id} mientras se publicaba: ${detail}`,
        );
      }

      if (leaseLost) {
        // Sin autoridad no se confirma ni se libera: el mensaje se reentrega
        // en un drenaje posterior. Se corta este drenaje para no reclamar en
        // caliente el mismo mensaje que otro publicador acaba de tomar.
        leasesLost += 1;
        break;
      }

      if (transportError !== null) {
        const detail =
          transportError instanceof Error ? transportError.message : String(transportError);
        const nowMs = readNow();
        const nextAttemptMs = Math.min(
          Number.MAX_SAFE_INTEGER,
          nowMs + backoffDelay(lease.message.attempts, baseBackoffMs, maxBackoffMs),
        );
        const outcome = await this.#store.releaseFailedOutboxLease({
          worldId: this.#worldId,
          messageId: lease.message.id,
          owner,
          token,
          nowMs,
          nextAttemptMs,
          lastError: `transporte: ${detail}`,
        });
        if (outcome === 'dead') {
          dead += 1;
        } else if (outcome === 'lost') {
          leasesLost += 1;
        } else {
          failed += 1;
        }
        continue;
      }

      let delivered: boolean;
      try {
        delivered = await this.#store.markOutboxDelivered({
          worldId: this.#worldId,
          messageId: lease.message.id,
          owner,
          token,
          nowMs: readNow(),
        });
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        throw new PersistenceError(
          `el mensaje ${lease.message.id} se envió pero falló la confirmación en PostgreSQL: ${detail}`,
        );
      }
      if (delivered) {
        published += 1;
      } else {
        // El lease venció mientras se publicaba y otro publicador lo reclamó.
        // El envío ya ocurrió: se reentregará (at-least-once).
        leasesLost += 1;
      }
    }

    return { published, failed, dead, leasesLost };
  }

  /**
   * Consume un mensaje entrante con efecto único: `true` solo la primera vez,
   * incluso si el transporte lo entrega varias veces o el proceso reinicia.
   */
  async processIncoming<T>(messageId: string, apply: () => Promise<T>): Promise<T | null> {
    let result: T | null = null;
    let wasFirst = false;
    await this.#store.transaction(async () => {
      const first = await this.#store.recordInbox(this.#worldId, messageId);
      if (!first) {
        return;
      }
      wasFirst = true;
      result = await apply();
    });
    if (!wasFirst) {
      return null;
    }
    return result;
  }

  /** Estado actualmente persistido (para inspección y pruebas). */
  async persistedState(): Promise<PersistedRuntimeState | null> {
    const world = await this.#store.loadWorld(this.#worldId);
    return world?.state ?? null;
  }
}
