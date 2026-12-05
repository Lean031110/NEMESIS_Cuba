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
import { RuntimeEngine, type HandlerMap, type PersistedRuntimeState, type RuntimeCheckpoint } from './engine.js';
import type { OutboxMessage } from './events.js';
import { OptimisticConcurrencyError, PersistenceError, PostgresRuntimeStore } from './postgres.js';
import type { ScheduledJob } from './scheduler.js';

export type RunOutcome = 'idle' | 'executed' | 'failed' | 'dead';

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
