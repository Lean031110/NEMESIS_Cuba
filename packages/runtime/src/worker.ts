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
import { RuntimeEngine, type HandlerMap, type PersistedRuntimeState, type RuntimeCheckpoint } from './engine.js';
import type { OutboxMessage } from './events.js';
import { OptimisticConcurrencyError, PersistenceError, PostgresRuntimeStore } from './postgres.js';
import type { ScheduledJob } from './scheduler.js';

export type RunOutcome = 'idle' | 'executed' | 'failed' | 'dead';

export interface OutboxLeaseDrainOptions {
  /** Publicador; por defecto el `owner` del worker. */
  readonly owner?: string;
  readonly leaseMs?: number;
  readonly maxMessages?: number;
  readonly baseBackoffMs?: number;
  readonly maxBackoffMs?: number;
  /** Token nuevo por reclamación; inyectable para pruebas deterministas. */
  readonly tokenFactory?: () => string;
}

export interface OutboxLeaseDrainReport {
  readonly published: number;
  readonly failed: number;
  readonly dead: number;
  /** Envíos que ocurrieron pero cuyo lease ya no era vigente al confirmar. */
  readonly leasesLost: number;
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
  async ensureWorld(seed: string, epochMs = 0, tickMs = 60_000): Promise<void> {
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
   * Avanza el reloj del mundo y lo persiste con versión optimista. Es una
   * operación propia, no un efecto secundario de ejecutar trabajos.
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

    await this.#store.deferJob(this.#worldId, job.id, this.#owner, job.runAtTick + attempts, reason);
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
  async drainOutboxLeased(
    nowMs: number,
    publish: (message: OutboxMessage) => Promise<void>,
    options: OutboxLeaseDrainOptions = {},
  ): Promise<OutboxLeaseDrainReport> {
    const owner = options.owner ?? this.#owner;
    if (owner.trim().length === 0) {
      throw new PersistenceError('el publicador del outbox no puede estar vacío');
    }
    const leaseMs = options.leaseMs ?? this.#leaseMs;
    const maxMessages = options.maxMessages ?? 100;
    const baseBackoffMs = options.baseBackoffMs ?? 1_000;
    const maxBackoffMs = options.maxBackoffMs ?? 60_000;
    const tokenFactory = options.tokenFactory ?? (() => randomUUID());

    let published = 0;
    let failed = 0;
    let dead = 0;
    let leasesLost = 0;

    for (let i = 0; i < maxMessages; i += 1) {
      const token = tokenFactory();
      const lease = await this.#store.claimOutboxMessage({
        worldId: this.#worldId,
        owner,
        token,
        nowMs,
        leaseMs,
      });
      if (lease === null) {
        break;
      }

      try {
        await publish(lease.message);
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        // Backoff determinista: base * 2^(intentos-1), acotado.
        const exponent = Math.max(0, lease.message.attempts - 1);
        const backoffMs = Math.min(maxBackoffMs, baseBackoffMs * 2 ** exponent);
        const outcome = await this.#store.releaseFailedOutboxLease({
          worldId: this.#worldId,
          messageId: lease.message.id,
          owner,
          token,
          nowMs,
          nextAttemptMs: nowMs + backoffMs,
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
          publishedAtMs: nowMs,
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
