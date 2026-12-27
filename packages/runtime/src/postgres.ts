/**
 * Persistencia del núcleo de ejecución en PostgreSQL (doc 57 Fase 1).
 *
 * Todas las operaciones están acotadas por mundo:
 * - Estado con versión optimista.
 * - Eventos con secuencia **por mundo** y clave de idempotencia única por
 *   mundo; el identificador del evento también se deriva del mundo.
 * - Trabajos con clave primaria (world_id, id): el mismo id en dos mundos son
 *   dos trabajos distintos y no pueden interferir.
 * - Outbox e inbox durables, también por mundo.
 * - El reclamo incrementa `attempts` y excluye los trabajos agotados: un
 *   worker que muere repetidamente termina en dead-letter, no en bucle.
 *
 * El módulo no importa `pg` en tiempo de carga: acepta cualquier cliente con
 * `query` (y `exec` para el esquema), incluido PGlite en pruebas.
 */
import type { EventRecord, OutboxMessage } from './events.js';
import { canonicalJson, hashJson, type JsonValue } from './hash.js';
import type { PersistedRuntimeState } from './engine.js';
import type { JobStatus, ScheduledJob } from './scheduler.js';

export interface SqlResult {
  readonly rows: readonly unknown[];
}

export interface SqlClient {
  query(text: string, params?: readonly unknown[]): Promise<SqlResult>;
  /** Ejecuta varias sentencias (DDL). Obligatorio para `applySchema`. */
  exec?(text: string): Promise<void>;
}

export class PersistenceError extends Error {
  override readonly name: string = 'PersistenceError';
}

export class TickConflictError extends PersistenceError {}

export class OptimisticConcurrencyError extends PersistenceError {
  override readonly name: string = 'OptimisticConcurrencyError';
}

export interface OutboxLease {
  readonly message: OutboxMessage;
  readonly owner: string;
  readonly token: string;
  readonly leaseUntilMs: number;
}

/** Resultado de liberar una concesión fallida. */
export type OutboxFailureOutcome = 'retry' | 'dead' | 'lost';

export interface OutboxLeaseState {
  readonly id: string;
  readonly attempts: number;
  readonly maxAttempts: number;
  readonly nextAttemptMs: number;
  readonly publishedAtMs?: number;
  readonly leaseOwner?: string;
  readonly leaseToken?: string;
  readonly leaseUntilMs?: number;
  readonly lastError?: string;
  readonly deadLetteredAtMs?: number;
}

export interface WorldRow {
  readonly version: number;
  readonly state: PersistedRuntimeState;
  readonly stateHash: string;
}

export interface WorldClockRow {
  readonly version: number;
  readonly tick: number;
  readonly epochMs: number;
  readonly tickMs: number;
}

export interface ClockAdvanceReport {
  readonly previousTick: number;
  readonly tick: number;
  /** Ticks aplicados en esta llamada (acotado por `maxAdvanceTicks`). */
  readonly advanced: number;
  /** Tick que corresponde al tiempo real según el llamador. */
  readonly targetTick: number;
}

export async function applySchema(client: SqlClient, schemaSql: string): Promise<void> {
  if (client.exec === undefined) {
    throw new PersistenceError('el cliente SQL no ofrece exec(); aplica el esquema con psql');
  }
  await client.exec(schemaSql);
}

function asNumber(value: unknown, label: string): number {
  if (typeof value === 'number' && Number.isSafeInteger(value)) {
    return value;
  }
  if (typeof value === 'string' && /^-?\d+$/.test(value)) {
    return Number.parseInt(value, 10);
  }
  throw new PersistenceError(`${label} no es un número entero: ${String(value)}`);
}

/**
 * Validaciones compartidas por las operaciones con lease. Un parámetro
 * inválido debe fallar antes de llegar a SQL: nunca debe producir fechas
 * negativas, vencimientos desbordados ni comparaciones ambiguas.
 */
function requireSafeInt(value: number, label: string, min: number): number {
  if (!Number.isSafeInteger(value) || value < min) {
    throw new PersistenceError(
      `${label} inválido: ${String(value)} (se esperaba un entero seguro >= ${min})`,
    );
  }
  return value;
}

function requireLeaseMs(value: number): number {
  return requireSafeInt(value, 'duración de lease', 1);
}

/** Vencimiento `nowMs + leaseMs`, rechazando el desbordamiento del entero. */
function leaseDeadline(nowMs: number, leaseMs: number): number {
  const until = nowMs + leaseMs;
  if (!Number.isSafeInteger(until)) {
    throw new PersistenceError(
      `el vencimiento del lease desborda el entero seguro: ${nowMs} + ${leaseMs}`,
    );
  }
  return until;
}

interface WorldDbRow {
  version: unknown;
  state: unknown;
  state_hash: unknown;
}

export class PostgresRuntimeStore {
  readonly #client: SqlClient;

  constructor(client: SqlClient) {
    this.#client = client;
  }

  /**
   * Ejecuta `fn` dentro de una transacción real. El cliente debe ser una
   * conexión dedicada (no un pool compartido entre llamadas concurrentes).
   */
  async transaction<T>(fn: () => Promise<T>): Promise<T> {
    await this.#client.query('BEGIN');
    try {
      const result = await fn();
      await this.#client.query('COMMIT');
      return result;
    } catch (error) {
      await this.#client.query('ROLLBACK');
      throw error;
    }
  }

  async loadWorld(worldId: string): Promise<WorldRow | null> {
    const result = await this.#client.query(
      'SELECT version, state, state_hash FROM runtime_world WHERE id = $1',
      [worldId],
    );
    const row = result.rows[0] as WorldDbRow | undefined;
    if (row === undefined) {
      return null;
    }

    return {
      version: asNumber(row.version, 'version'),
      state: row.state as PersistedRuntimeState,
      stateHash: String(row.state_hash),
    };
  }

  /** Como `loadWorld`, pero bloquea la fila (`FOR UPDATE`) para serializar
   *  operaciones del mismo mundo entre workers concurrentes. */
  async loadWorldForUpdate(worldId: string): Promise<WorldRow | null> {
    const result = await this.#client.query(
      'SELECT version, state, state_hash FROM runtime_world WHERE id = $1 FOR UPDATE',
      [worldId],
    );
    const row = result.rows[0] as WorldDbRow | undefined;
    if (row === undefined) {
      return null;
    }
    return {
      version: asNumber(row.version, 'version'),
      state: row.state as PersistedRuntimeState,
      stateHash: String(row.state_hash),
    };
  }

  /** Inserta o actualiza con control optimista; devuelve la versión nueva. */
  async saveWorld(
    worldId: string,
    state: PersistedRuntimeState,
    stateHash: string,
    expectedVersion: number,
  ): Promise<number> {
    const payload = JSON.stringify(state);

    if (expectedVersion === 0) {
      const inserted = await this.#client.query(
        `INSERT INTO runtime_world (id, version, tick, epoch_ms, tick_ms, seed, state_hash, state)
         VALUES ($1, 1, $2, $3, $4, $5, $6, $7::jsonb)
         ON CONFLICT (id) DO NOTHING
         RETURNING version`,
        [
          worldId,
          state.clock.tick,
          state.clock.epochMs,
          state.clock.tickMs,
          state.seed,
          stateHash,
          payload,
        ],
      );
      const row = inserted.rows[0] as { version: unknown } | undefined;
      if (row === undefined) {
        throw new OptimisticConcurrencyError(`el mundo ${worldId} ya existe`);
      }
      return asNumber(row.version, 'version');
    }

    const updated = await this.#client.query(
      `UPDATE runtime_world
          SET version = version + 1,
              tick = $2,
              epoch_ms = $3,
              tick_ms = $4,
              seed = $5,
              state_hash = $6,
              state = $7::jsonb,
              updated_at = now()
        WHERE id = $1 AND version = $8
        RETURNING version`,
      [
        worldId,
        state.clock.tick,
        state.clock.epochMs,
        state.clock.tickMs,
        state.seed,
        stateHash,
        payload,
        expectedVersion,
      ],
    );
    const row = updated.rows[0] as { version: unknown } | undefined;
    if (row === undefined) {
      throw new OptimisticConcurrencyError(
        `conflicto de versión en ${worldId}: se esperaba ${expectedVersion}`,
      );
    }
    return asNumber(row.version, 'version');
  }

  /** Reloj persistido, sin cargar el estado completo (para decidir el avance). */
  async loadClock(worldId: string): Promise<WorldClockRow | null> {
    const result = await this.#client.query(
      'SELECT version, tick, epoch_ms, tick_ms FROM runtime_world WHERE id = $1',
      [worldId],
    );
    const row = result.rows[0] as Record<string, unknown> | undefined;
    if (row === undefined) {
      return null;
    }
    return {
      version: asNumber(row['version'], 'version'),
      tick: asNumber(row['tick'], 'tick'),
      epochMs: asNumber(row['epoch_ms'], 'epoch_ms'),
      tickMs: asNumber(row['tick_ms'], 'tick_ms'),
    };
  }

  /**
   * Avanza el reloj del mundo hasta `targetTick` como mucho `maxAdvanceTicks`,
   * de forma atómica y serializada por fila.
   *
   * - `targetTick` se calcula fuera a partir del tiempo real transcurrido; el
   *   store **no** lee el reloj del sistema, para que el cálculo sea inyectable.
   * - `SELECT … FOR UPDATE` serializa dos workers del mismo mundo: el segundo
   *   ve el tick ya avanzado y no vuelve a aplicarlo.
   * - El estado JSONB y el hash se actualizan en la misma sentencia que el tick
   *   y la versión: nunca queda un reloj avanzado sin checkpoint coherente.
   * - `advanced` puede ser menor que `targetTick - anterior` (límite de
   *   recuperación por llamada); el llamador repite sin dormir hasta alcanzar
   *   el objetivo, de modo que el retraso no genera deriva.
   */
  async advanceWorldClock(
    worldId: string,
    targetTick: number,
    maxAdvanceTicks: number,
    jobForTick?: (tick: number) => ScheduledJob,
    periodicJobs?: (previous: number, tick: number) => Iterable<ScheduledJob>,
  ): Promise<ClockAdvanceReport> {
    requireSafeInt(targetTick, 'targetTick', 0);
    requireSafeInt(maxAdvanceTicks, 'maxAdvanceTicks', 0);

    return this.transaction(async () => {
      const result = await this.#client.query(
        'SELECT version, state, state_hash FROM runtime_world WHERE id = $1 FOR UPDATE',
        [worldId],
      );
      const row = result.rows[0] as WorldDbRow | undefined;
      if (row === undefined) {
        throw new PersistenceError(`el mundo ${worldId} no existe`);
      }
      const state = row.state as PersistedRuntimeState;
      const previousTick = asNumber(state.clock.tick, 'tick');
      if (targetTick <= previousTick) {
        return {
          previousTick,
          tick: previousTick,
          advanced: 0,
          targetTick,
        };
      }

      const advanced = Math.min(targetTick - previousTick, maxAdvanceTicks);
      const tick = previousTick + advanced;
      const nextState: PersistedRuntimeState = {
        ...state,
        clock: { ...state.clock, tick },
      };
      const stateHash = hashJson(nextState as unknown as JsonValue);

      await this.#client.query(
        `UPDATE runtime_world
            SET version = version + 1,
                tick = $2,
                state = $3::jsonb,
                state_hash = $4,
                updated_at = now()
          WHERE id = $1`,
        [worldId, tick, JSON.stringify(nextState), stateHash],
      );

      // La publicación del cursor y su trabajo son una sola decisión durable.
      // Una clave ya ocupada para un tick futuro exige conciliación, no replay.
      if (
        advanced > 0 &&
        jobForTick &&
        !(await this.insertJobIfAbsent(worldId, jobForTick(tick)))
      ) {
        throw new TickConflictError(`conflicto al programar world.tick ${worldId}/${tick}`);
      }
      if (advanced > 0 && jobForTick) await this.verifyTickKeys(worldId, tick);
      // La ventana siguiente puede estar reservada desde el arranque.
      // Nunca sustituir una identidad ajena ni revivir un trabajo terminal.
      for (const job of periodicJobs?.(previousTick, tick) ?? []) {
        // El scheduler anterior no materializaba todas las ventanas vencidas.
        if (previousTick > 0 && job.runAtTick <= previousTick) continue;
        if (await this.insertJobIfAbsent(worldId, job)) continue;
        await this.requirePeriodicJob(worldId, job);
      }
      return { previousTick, tick, advanced, targetTick };
    });
  }

  /** Un escritor anterior podía emitir la clave de B mientras procesaba A.
   * Un tick vivo nunca debe tener eventos ni mensajes ya confirmados. */
  async verifyTickKeys(worldId: string, tick?: number): Promise<void> {
    const occupied = await this.#client.query(
      `SELECT j.id FROM runtime_jobs j
       WHERE j.world_id=$1 AND j.handler='world.tick' AND j.status IN ('pending','leased')
         AND ($2::text IS NULL OR j.id=$2)
         AND (EXISTS (SELECT 1 FROM runtime_events e WHERE e.world_id=j.world_id
                      AND e.idempotency_key='world-tick:'||(j.payload->>'tick'))
           OR EXISTS (SELECT 1 FROM runtime_outbox o WHERE o.world_id=j.world_id
                      AND o.dedupe_key='world-tick:'||(j.payload->>'tick')))
       LIMIT 1`,
      [worldId, tick === undefined ? null : `world-tick-${tick}`],
    );
    if (occupied.rows.length)
      throw new TickConflictError('Conciliar la clave de world.tick antes del relevo');
  }

  /** Un hueco anterior al cursor no autoriza recrear efectos históricos. */
  async requirePeriodicJob(worldId: string, job: ScheduledJob): Promise<void> {
    const existing = await this.loadJob(worldId, job.id);
    if (
      !existing ||
      // Una fila dead conserva su clave; no revive ni paraliza otros ciclos.
      existing.handler !== job.handler ||
      existing.subsystem !== job.subsystem ||
      existing.dedupeKey !== job.dedupeKey ||
      existing.runAtTick < job.runAtTick ||
      (existing.attempts === 0 && existing.runAtTick !== job.runAtTick) ||
      canonicalJson(existing.payload) !== canonicalJson(job.payload)
    ) {
      throw new TickConflictError(`conflicto de ciclo ${worldId}/${job.id}`);
    }
  }

  /** Inserta eventos con la secuencia del mundo; las claves ya vistas se ignoran. */
  async appendEvents(worldId: string, records: readonly EventRecord[]): Promise<number> {
    let inserted = 0;

    for (const record of records) {
      const result = await this.#client.query(
        `INSERT INTO runtime_events
           (world_id, sequence, id, type, version, producer, subject, tick, payload,
            idempotency_key, previous_hash, hash)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12)
         ON CONFLICT (world_id, idempotency_key) DO NOTHING
         RETURNING sequence`,
        [
          worldId,
          record.sequence,
          record.id,
          record.type,
          record.version,
          record.producer,
          record.subject ?? null,
          record.tick,
          JSON.stringify(record.payload),
          record.idempotencyKey,
          record.previousHash,
          record.hash,
        ],
      );
      inserted += result.rows.length;
      if (result.rows.length === 0) {
        // La clave ya existía. Solo es un reintento legítimo si la operación
        // es la misma; reutilizarla para otro contenido oculta un error.
        const existing = await this.#client.query(
          `SELECT id, type, version, producer, subject, tick, payload, previous_hash, hash
             FROM runtime_events
            WHERE world_id = $1 AND idempotency_key = $2`,
          [worldId, record.idempotencyKey],
        );
        const row = existing.rows[0] as Record<string, unknown> | undefined;
        if (row !== undefined) {
          const same =
            String(row['id']) === record.id &&
            String(row['type']) === record.type &&
            asNumber(row['version'], 'version') === record.version &&
            String(row['producer']) === record.producer &&
            (row['subject'] ?? undefined) === record.subject &&
            asNumber(row['tick'], 'tick') === record.tick &&
            canonicalJson(row['payload'] as JsonValue) === canonicalJson(record.payload) &&
            String(row['previous_hash']) === record.previousHash &&
            String(row['hash']) === record.hash;
          if (!same) {
            throw new PersistenceError(
              `la clave de idempotencia ${record.idempotencyKey} de ${worldId} ya identifica otro evento`,
            );
          }
        }
      }
    }

    return inserted;
  }

  async loadJob(worldId: string, jobId: string): Promise<ScheduledJob | null> {
    const result = await this.#client.query(
      'SELECT * FROM runtime_jobs WHERE world_id = $1 AND id = $2',
      [worldId, jobId],
    );
    const row = result.rows[0] as Record<string, unknown> | undefined;
    return row === undefined ? null : jobFromRow(row);
  }

  async loadEvents(worldId: string): Promise<EventRecord[]> {
    const result = await this.#client.query(
      `SELECT sequence, id, type, version, producer, subject, tick, payload,
              idempotency_key, previous_hash, hash
         FROM runtime_events
        WHERE world_id = $1
        ORDER BY sequence ASC`,
      [worldId],
    );

    return result.rows.map((raw) => {
      const row = raw as Record<string, unknown>;
      const record: EventRecord = {
        sequence: asNumber(row['sequence'], 'sequence'),
        id: String(row['id']),
        type: String(row['type']),
        version: asNumber(row['version'], 'version'),
        producer: String(row['producer']),
        tick: asNumber(row['tick'], 'tick'),
        payload: row['payload'] as EventRecord['payload'],
        idempotencyKey: String(row['idempotency_key']),
        previousHash: String(row['previous_hash']),
        hash: String(row['hash']),
        ...(row['subject'] === null || row['subject'] === undefined
          ? {}
          : { subject: String(row['subject']) }),
      };
      return record;
    });
  }

  async upsertJob(worldId: string, job: ScheduledJob): Promise<void> {
    const result = await this.#client.query(
      `INSERT INTO runtime_jobs
         (world_id, id, subsystem, handler, run_at_tick, priority, payload, dedupe_key,
          status, attempts, max_attempts, lease_owner, lease_until_ms, last_error)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11, $12, $13, $14)
       ON CONFLICT (world_id, id) DO UPDATE
         SET status = EXCLUDED.status,
             attempts = EXCLUDED.attempts,
             run_at_tick = EXCLUDED.run_at_tick,
             lease_owner = EXCLUDED.lease_owner,
             lease_until_ms = EXCLUDED.lease_until_ms,
             last_error = EXCLUDED.last_error,
             updated_at = now()
         WHERE runtime_jobs.subsystem = EXCLUDED.subsystem
           AND runtime_jobs.handler = EXCLUDED.handler
           AND runtime_jobs.dedupe_key = EXCLUDED.dedupe_key
       RETURNING id`,
      [
        worldId,
        job.id,
        job.subsystem,
        job.handler,
        job.runAtTick,
        job.priority,
        JSON.stringify(job.payload),
        job.dedupeKey,
        job.status,
        job.attempts,
        job.maxAttempts,
        job.leaseOwner ?? null,
        job.leaseUntilMs ?? null,
        job.lastError ?? null,
      ],
    );
    if (result.rows.length === 0) {
      // Conflicto sobre (world_id, id) con campos inmutables distintos.
      const existing = await this.#client.query(
        'SELECT subsystem, handler, dedupe_key FROM runtime_jobs WHERE world_id = $1 AND id = $2',
        [worldId, job.id],
      );
      const row = existing.rows[0] as Record<string, unknown> | undefined;
      if (row !== undefined) {
        throw new PersistenceError(
          `el trabajo ${job.id} de ${worldId} ya describe otra operación (campos inmutables distintos)`,
        );
      }
    }
  }

  /**
   * Inserta un trabajo solo si su id no existe todavía. A diferencia de
   * `upsertJob`, nunca resucita un trabajo `done`/`dead`: es la operación
   * correcta para programar trabajo idempotente (p. ej. `world.tick`).
   */
  async insertJobIfAbsent(worldId: string, job: ScheduledJob): Promise<boolean> {
    const result = await this.#client.query(
      `INSERT INTO runtime_jobs
         (world_id, id, subsystem, handler, run_at_tick, priority, payload, dedupe_key,
          status, attempts, max_attempts, lease_owner, lease_until_ms, last_error)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11, $12, $13, $14)
       ON CONFLICT DO NOTHING
       RETURNING id`,
      [
        worldId,
        job.id,
        job.subsystem,
        job.handler,
        job.runAtTick,
        job.priority,
        JSON.stringify(job.payload),
        job.dedupeKey,
        job.status,
        job.attempts,
        job.maxAttempts,
        job.leaseOwner ?? null,
        job.leaseUntilMs ?? null,
        job.lastError ?? null,
      ],
    );
    return result.rows.length > 0;
  }

  /**
   * Reclama el siguiente trabajo ejecutable de **este mundo**.
   *
   * - Incrementa `attempts` en el mismo acto de reclamar: un worker que muere
   *   consume un intento, igual que una ejecución fallida.
   * - Los trabajos con `attempts >= max_attempts` no se reclaman: pasan a
   *   `dead` para inspección.
   * - Dos workers concurrentes nunca reciben la misma fila (`SKIP LOCKED`).
   */
  async claimNextJob(
    worldId: string,
    tick: number,
    owner: string,
    nowMs: number,
    leaseUntilMs: number,
  ): Promise<ScheduledJob | null> {
    await this.#client.query(
      `UPDATE runtime_jobs
          SET status = 'dead',
              lease_owner = NULL,
              lease_until_ms = NULL,
              last_error = COALESCE(last_error, 'intentos agotados'),
              updated_at = now()
        WHERE world_id = $1
          AND (
                (status = 'pending' AND attempts >= max_attempts)
             OR (status = 'leased' AND lease_until_ms IS NOT NULL
                 AND lease_until_ms <= $2 AND attempts >= max_attempts)
          )`,
      [worldId, nowMs],
    );

    const result = await this.#client.query(
      `UPDATE runtime_jobs AS job
          SET status = 'leased',
              attempts = job.attempts + 1,
              lease_owner = $3,
              lease_until_ms = $5,
              updated_at = now()
        WHERE job.world_id = $1
          AND job.id = (
            SELECT candidate.id
              FROM runtime_jobs AS candidate
             WHERE candidate.world_id = $1
               AND candidate.attempts < candidate.max_attempts
               AND (
                     (candidate.status = 'pending' AND candidate.run_at_tick <= $2)
                  OR (candidate.status = 'leased' AND candidate.lease_until_ms <= $4)
               )
             ORDER BY candidate.run_at_tick ASC, candidate.priority DESC, candidate.id ASC
             LIMIT 1
             FOR UPDATE SKIP LOCKED
          )
        RETURNING job.*`,
      [worldId, tick, owner, nowMs, leaseUntilMs],
    );

    const row = result.rows[0] as Record<string, unknown> | undefined;
    return row === undefined ? null : jobFromRow(row);
  }

  /** Cierra un trabajo reclamado: `done` o `dead`. Requiere ser el dueño del lease. */
  async finishJob(
    worldId: string,
    jobId: string,
    status: 'done' | 'dead',
    owner: string,
    lastError?: string,
  ): Promise<void> {
    const result = await this.#client.query(
      `UPDATE runtime_jobs
          SET status = $4,
              lease_owner = NULL,
              lease_until_ms = NULL,
              last_error = $5,
              updated_at = now()
        WHERE world_id = $1 AND id = $2 AND status = 'leased' AND lease_owner = $3
        RETURNING id`,
      [worldId, jobId, owner, status, lastError ?? null],
    );
    if (result.rows.length === 0) {
      throw new PersistenceError(
        `el trabajo ${jobId} de ${worldId} no estaba arrendado por ${owner}`,
      );
    }
  }

  /** Devuelve un trabajo reclamado a `pending` para un reintento determinista. */
  async deferJob(
    worldId: string,
    jobId: string,
    owner: string,
    runAtTick: number,
    lastError: string,
  ): Promise<void> {
    const result = await this.#client.query(
      `UPDATE runtime_jobs
          SET status = 'pending',
              run_at_tick = $4,
              lease_owner = NULL,
              lease_until_ms = NULL,
              last_error = $5,
              updated_at = now()
        WHERE world_id = $1 AND id = $2 AND status = 'leased' AND lease_owner = $3
        RETURNING id`,
      [worldId, jobId, owner, runAtTick, lastError],
    );
    if (result.rows.length === 0) {
      throw new PersistenceError(`el trabajo ${jobId} de ${worldId} no estaba arrendado`);
    }
  }

  async appendOutbox(worldId: string, messages: readonly OutboxMessage[]): Promise<number> {
    let inserted = 0;
    for (const message of messages) {
      const result = await this.#client.query(
        `INSERT INTO runtime_outbox
           (world_id, id, topic, payload, dedupe_key, created_at_ms, attempts, published_at_ms)
         VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8)
         ON CONFLICT (world_id, dedupe_key) DO NOTHING
         RETURNING id`,
        [
          worldId,
          message.id,
          message.topic,
          JSON.stringify(message.payload),
          message.dedupeKey,
          message.createdAtMs,
          message.attempts,
          message.publishedAtMs ?? null,
        ],
      );
      inserted += result.rows.length;
      if (result.rows.length === 0) {
        const existing = await this.#client.query(
          `SELECT topic, payload FROM runtime_outbox WHERE world_id = $1 AND dedupe_key = $2`,
          [worldId, message.dedupeKey],
        );
        const row = existing.rows[0] as Record<string, unknown> | undefined;
        if (row !== undefined) {
          const same =
            String(row['topic']) === message.topic &&
            canonicalJson(row['payload'] as JsonValue) === canonicalJson(message.payload);
          if (!same) {
            throw new PersistenceError(
              `la clave de outbox ${message.dedupeKey} de ${worldId} ya identifica otro mensaje`,
            );
          }
        }
      }
    }
    return inserted;
  }

  async loadOutbox(worldId: string): Promise<OutboxMessage[]> {
    const result = await this.#client.query(
      `SELECT id, topic, payload, dedupe_key, created_at_ms, attempts, published_at_ms
         FROM runtime_outbox
        WHERE world_id = $1
        ORDER BY created_at_ms ASC, id ASC`,
      [worldId],
    );

    return result.rows.map((raw) => {
      const row = raw as Record<string, unknown>;
      return {
        id: String(row['id']),
        topic: String(row['topic']),
        payload: row['payload'] as OutboxMessage['payload'],
        createdAtMs: asNumber(row['created_at_ms'], 'created_at_ms'),
        dedupeKey: String(row['dedupe_key']),
        attempts: asNumber(row['attempts'], 'attempts'),
        ...(row['published_at_ms'] === null || row['published_at_ms'] === undefined
          ? {}
          : { publishedAtMs: asNumber(row['published_at_ms'], 'published_at_ms') }),
      } satisfies OutboxMessage;
    });
  }

  async markOutboxPublished(
    worldId: string,
    messageId: string,
    publishedAtMs: number,
  ): Promise<void> {
    const result = await this.#client.query(
      `UPDATE runtime_outbox
          SET published_at_ms = $3
        WHERE world_id = $1 AND id = $2 AND published_at_ms IS NULL
        RETURNING id`,
      [worldId, messageId, publishedAtMs],
    );
    if (result.rows.length === 0) {
      throw new PersistenceError(`mensaje de outbox ${messageId} desconocido o ya publicado`);
    }
  }

  async failOutbox(worldId: string, messageId: string): Promise<void> {
    const result = await this.#client.query(
      `UPDATE runtime_outbox
          SET attempts = attempts + 1
        WHERE world_id = $1 AND id = $2
        RETURNING id`,
      [worldId, messageId],
    );
    if (result.rows.length === 0) {
      throw new PersistenceError(`mensaje de outbox ${messageId} desconocido en ${worldId}`);
    }
  }

  /**
   * Reclama un mensaje pendiente con concesión temporal (lease durable).
   *
   * - `FOR UPDATE SKIP LOCKED`: dos publicadores concurrentes nunca reciben la
   *   misma fila mientras la concesión esté vigente.
   * - `attempts` se incrementa **al reclamar**, igual que en los trabajos: una
   *   caída del publicador consume un intento.
   * - El `token` debe ser nuevo en cada reclamación; es el fencing que impide
   *   que un publicador obsoleto confirme o libere una reclamación ajena.
   * - Antes de reclamar, los mensajes con intentos agotados pasan a dead-letter
   *   (inspeccionables, nunca borrados).
   */
  async claimOutboxMessage(input: {
    worldId: string;
    owner: string;
    token: string;
    nowMs: number;
    leaseMs?: number;
  }): Promise<OutboxLease | null> {
    const { worldId, owner, token, nowMs } = input;
    if (worldId.trim().length === 0) {
      throw new PersistenceError('el mundo del outbox no puede estar vacío');
    }
    if (owner.trim().length === 0) {
      throw new PersistenceError('el publicador debe tener un owner no vacío');
    }
    if (token.trim().length === 0) {
      throw new PersistenceError('la concesión del outbox requiere un token');
    }
    requireSafeInt(nowMs, 'instante de reclamo', 0);
    const leaseMs = requireLeaseMs(input.leaseMs ?? 30_000);
    const leaseUntilMs = leaseDeadline(nowMs, leaseMs);

    await this.#client.query(
      `UPDATE runtime_outbox
          SET lease_owner = NULL,
              lease_token = NULL,
              lease_until_ms = NULL,
              dead_lettered_at_ms = $2,
              last_error = COALESCE(last_error, 'intentos agotados')
        WHERE world_id = $1
          AND published_at_ms IS NULL
          AND dead_lettered_at_ms IS NULL
          AND attempts >= max_attempts
          AND (lease_until_ms IS NULL OR lease_until_ms <= $2)`,
      [worldId, nowMs],
    );

    const result = await this.#client.query(
      `UPDATE runtime_outbox AS m
          SET lease_owner = $3,
              lease_token = $4,
              lease_until_ms = $5,
              attempts = m.attempts + 1
        WHERE m.world_id = $1
          AND m.id = (
            SELECT c.id
              FROM runtime_outbox AS c
             WHERE c.world_id = $1
               AND c.published_at_ms IS NULL
               AND c.dead_lettered_at_ms IS NULL
               AND c.attempts < c.max_attempts
               AND c.next_attempt_ms <= $2
               AND (c.lease_until_ms IS NULL OR c.lease_until_ms <= $2)
             ORDER BY c.next_attempt_ms ASC, c.created_at_ms ASC, c.id ASC
             LIMIT 1
             FOR UPDATE SKIP LOCKED
          )
        RETURNING m.id, m.topic, m.payload, m.dedupe_key, m.created_at_ms,
                  m.attempts, m.lease_owner, m.lease_token, m.lease_until_ms`,
      [worldId, nowMs, owner, token, leaseUntilMs],
    );

    const row = result.rows[0] as Record<string, unknown> | undefined;
    if (row === undefined) {
      return null;
    }
    return {
      message: {
        id: String(row['id']),
        topic: String(row['topic']),
        payload: row['payload'] as OutboxMessage['payload'],
        dedupeKey: String(row['dedupe_key']),
        createdAtMs: asNumber(row['created_at_ms'], 'created_at_ms'),
        attempts: asNumber(row['attempts'], 'attempts'),
      },
      owner: String(row['lease_owner']),
      token: String(row['lease_token']),
      leaseUntilMs: asNumber(row['lease_until_ms'], 'lease_until_ms'),
    };
  }

  /**
   * Renueva una concesión vigente.
   *
   * Frontera única compartida con el reclamo: la concesión está **activa** si
   * `lease_until_ms > nowMs` y **vencida** si `lease_until_ms <= nowMs`. Por
   * tanto un lease vencido no se puede renovar aunque el token siga siendo el
   * mismo y nadie lo haya reclamado todavía.
   *
   * Devuelve `false` si el token ya no es el dueño actual o si la concesión
   * venció: un publicador obsoleto no puede prolongar su lease.
   */
  async renewOutboxLease(input: {
    worldId: string;
    messageId: string;
    owner: string;
    token: string;
    nowMs: number;
    leaseMs?: number;
  }): Promise<boolean> {
    requireSafeInt(input.nowMs, 'instante de renovación', 0);
    const leaseMs = requireLeaseMs(input.leaseMs ?? 30_000);
    const leaseUntilMs = leaseDeadline(input.nowMs, leaseMs);
    const result = await this.#client.query(
      `UPDATE runtime_outbox
          SET lease_until_ms = $6
        WHERE world_id = $1
          AND id = $2
          AND published_at_ms IS NULL
          AND dead_lettered_at_ms IS NULL
          AND lease_owner = $3
          AND lease_token = $4
          AND lease_until_ms > $5
        RETURNING id`,
      [input.worldId, input.messageId, input.owner, input.token, input.nowMs, leaseUntilMs],
    );
    return result.rows.length === 1;
  }

  /**
   * Confirma la entrega exigiendo el token de la reclamación **y un lease
   * todavía vigente en el instante de confirmación**.
   *
   * `nowMs` es la hora actual de quien confirma; se persiste como
   * `published_at_ms`, de modo que no se puede escribir una hora antigua. Si
   * `lease_until_ms <= nowMs` la operación no modifica la fila y devuelve
   * `false`: el mensaje sigue pendiente y será reentregado (at-least-once).
   */
  async markOutboxDelivered(input: {
    worldId: string;
    messageId: string;
    owner: string;
    token: string;
    nowMs: number;
  }): Promise<boolean> {
    requireSafeInt(input.nowMs, 'instante de confirmación', 0);
    const result = await this.#client.query(
      `UPDATE runtime_outbox
          SET published_at_ms = $5,
              lease_owner = NULL,
              lease_token = NULL,
              lease_until_ms = NULL
        WHERE world_id = $1
          AND id = $2
          AND published_at_ms IS NULL
          AND dead_lettered_at_ms IS NULL
          AND lease_owner = $3
          AND lease_token = $4
          AND lease_until_ms > $5
        RETURNING id`,
      [input.worldId, input.messageId, input.owner, input.token, input.nowMs],
    );
    return result.rows.length === 1;
  }

  /**
   * Libera una concesión tras un fallo de transporte aplicando backoff
   * determinista (calculado por el llamador). Si el mensaje agotó sus intentos
   * pasa a dead-letter en la misma operación.
   *
   * Exige la misma frontera que el resto: `lease_until_ms > nowMs`. Un lease
   * vencido no se puede liberar (ni marcar como fallido) con el token viejo.
   *
   * `lost` significa que el token ya no era el vigente o que la concesión
   * venció: otro publicador puede reclamarlo. En ese caso esta llamada no
   * modifica nada.
   */
  async releaseFailedOutboxLease(input: {
    worldId: string;
    messageId: string;
    owner: string;
    token: string;
    nowMs: number;
    nextAttemptMs: number;
    lastError: string;
  }): Promise<OutboxFailureOutcome> {
    requireSafeInt(input.nowMs, 'instante de liberación', 0);
    requireSafeInt(input.nextAttemptMs, 'próximo intento', 0);
    const result = await this.#client.query(
      `UPDATE runtime_outbox
          SET lease_owner = NULL,
              lease_token = NULL,
              lease_until_ms = NULL,
              last_error = $6,
              dead_lettered_at_ms = CASE
                WHEN attempts >= max_attempts THEN $5
                ELSE dead_lettered_at_ms
              END,
              next_attempt_ms = CASE
                WHEN attempts >= max_attempts THEN next_attempt_ms
                ELSE $7
              END
        WHERE world_id = $1
          AND id = $2
          AND published_at_ms IS NULL
          AND dead_lettered_at_ms IS NULL
          AND lease_owner = $3
          AND lease_token = $4
          AND lease_until_ms > $5
        RETURNING (dead_lettered_at_ms IS NOT NULL) AS dead`,
      [
        input.worldId,
        input.messageId,
        input.owner,
        input.token,
        input.nowMs,
        input.lastError,
        input.nextAttemptMs,
      ],
    );
    const row = result.rows[0] as { dead: unknown } | undefined;
    if (row === undefined) {
      return 'lost';
    }
    return row.dead === true ? 'dead' : 'retry';
  }

  /** Estado de concesión del outbox (inspección y pruebas). */
  async loadOutboxLeaseState(worldId: string): Promise<OutboxLeaseState[]> {
    const result = await this.#client.query(
      `SELECT id, attempts, max_attempts, published_at_ms, lease_owner, lease_token,
              lease_until_ms, next_attempt_ms, last_error, dead_lettered_at_ms
         FROM runtime_outbox
        WHERE world_id = $1
        ORDER BY created_at_ms ASC, id ASC`,
      [worldId],
    );
    return result.rows.map((raw) => {
      const row = raw as Record<string, unknown>;
      return {
        id: String(row['id']),
        attempts: asNumber(row['attempts'], 'attempts'),
        maxAttempts: asNumber(row['max_attempts'], 'max_attempts'),
        nextAttemptMs: asNumber(row['next_attempt_ms'], 'next_attempt_ms'),
        ...(row['published_at_ms'] === null || row['published_at_ms'] === undefined
          ? {}
          : { publishedAtMs: asNumber(row['published_at_ms'], 'published_at_ms') }),
        ...(row['lease_owner'] === null || row['lease_owner'] === undefined
          ? {}
          : { leaseOwner: String(row['lease_owner']) }),
        ...(row['lease_token'] === null || row['lease_token'] === undefined
          ? {}
          : { leaseToken: String(row['lease_token']) }),
        ...(row['lease_until_ms'] === null || row['lease_until_ms'] === undefined
          ? {}
          : { leaseUntilMs: asNumber(row['lease_until_ms'], 'lease_until_ms') }),
        ...(row['last_error'] === null || row['last_error'] === undefined
          ? {}
          : { lastError: String(row['last_error']) }),
        ...(row['dead_lettered_at_ms'] === null || row['dead_lettered_at_ms'] === undefined
          ? {}
          : { deadLetteredAtMs: asNumber(row['dead_lettered_at_ms'], 'dead_lettered_at_ms') }),
      };
    });
  }

  /**
   * Registra la entrega en el inbox. Devuelve `true` solo la primera vez, de
   * modo que una entrega repetida no vuelve a aplicar el efecto.
   */
  async recordInbox(worldId: string, messageId: string): Promise<boolean> {
    const result = await this.#client.query(
      `INSERT INTO runtime_inbox (world_id, message_id)
       VALUES ($1, $2)
       ON CONFLICT (world_id, message_id) DO NOTHING
       RETURNING message_id`,
      [worldId, messageId],
    );
    return result.rows.length === 1;
  }

  async hasInbox(worldId: string, messageId: string): Promise<boolean> {
    const result = await this.#client.query(
      'SELECT 1 AS present FROM runtime_inbox WHERE world_id = $1 AND message_id = $2',
      [worldId, messageId],
    );
    return result.rows.length === 1;
  }
}

function jobFromRow(row: Record<string, unknown>): ScheduledJob {
  return {
    id: String(row['id']),
    subsystem: String(row['subsystem']),
    handler: String(row['handler']),
    runAtTick: asNumber(row['run_at_tick'], 'run_at_tick'),
    priority: asNumber(row['priority'], 'priority'),
    payload: row['payload'] as ScheduledJob['payload'],
    dedupeKey: String(row['dedupe_key']),
    status: String(row['status']) as JobStatus,
    attempts: asNumber(row['attempts'], 'attempts'),
    maxAttempts: asNumber(row['max_attempts'], 'max_attempts'),
    ...(row['lease_owner'] === null || row['lease_owner'] === undefined
      ? {}
      : { leaseOwner: String(row['lease_owner']) }),
    ...(row['lease_until_ms'] === null || row['lease_until_ms'] === undefined
      ? {}
      : { leaseUntilMs: asNumber(row['lease_until_ms'], 'lease_until_ms') }),
    ...(row['last_error'] === null || row['last_error'] === undefined
      ? {}
      : { lastError: String(row['last_error']) }),
  };
}
