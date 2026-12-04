/**
 * Persistencia del núcleo de ejecución en PostgreSQL (doc 57 Fase 1).
 *
 * - El estado del mundo se guarda con versión optimista: dos workers no pueden
 *   pisarse el checkpoint sin detectarlo.
 * - Los eventos se insertan con `ON CONFLICT (idempotency_key) DO NOTHING`:
 *   un reintento nunca duplica el hecho.
 * - El reclamo de trabajos usa `FOR UPDATE SKIP LOCKED` y respeta leases
 *   vencidos, de modo que un worker caído no bloquea la cola.
 *
 * El módulo no importa `pg` en tiempo de carga: acepta cualquier cliente con
 * `query` (y `exec` para el esquema), incluido PGlite en pruebas.
 */
import type { EventRecord } from './events.js';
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

export class OptimisticConcurrencyError extends PersistenceError {
  override readonly name: string = 'OptimisticConcurrencyError';
}

export interface WorldRow {
  readonly version: number;
  readonly state: PersistedRuntimeState;
  readonly stateHash: string;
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
        [worldId, state.clock.tick, state.clock.epochMs, state.clock.tickMs, state.seed, stateHash, payload],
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

  /** Inserta eventos; las claves ya vistas se ignoran y no rompen el reintento. */
  async appendEvents(worldId: string, records: readonly EventRecord[]): Promise<number> {
    let inserted = 0;

    for (const record of records) {
      const result = await this.#client.query(
        `INSERT INTO runtime_events
           (id, world_id, type, version, producer, subject, tick, payload,
            idempotency_key, previous_hash, hash)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11)
         ON CONFLICT (idempotency_key) DO NOTHING
         RETURNING sequence`,
        [
          record.id,
          worldId,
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
    }

    return inserted;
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
    await this.#client.query(
      `INSERT INTO runtime_jobs
         (id, world_id, subsystem, handler, run_at_tick, priority, payload, dedupe_key,
          status, attempts, max_attempts, lease_owner, lease_until_ms, last_error)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11, $12, $13, $14)
       ON CONFLICT (id) DO UPDATE
         SET status = EXCLUDED.status,
             attempts = EXCLUDED.attempts,
             run_at_tick = EXCLUDED.run_at_tick,
             lease_owner = EXCLUDED.lease_owner,
             lease_until_ms = EXCLUDED.lease_until_ms,
             last_error = EXCLUDED.last_error,
             updated_at = now()`,
      [
        job.id,
        worldId,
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
  }

  /**
   * Reclama el siguiente trabajo ejecutable. Dos workers concurrentes nunca
   * reciben el mismo id; un lease vencido vuelve a estar disponible.
   */
  async claimNextJob(
    worldId: string,
    tick: number,
    owner: string,
    nowMs: number,
    leaseUntilMs: number,
  ): Promise<ScheduledJob | null> {
    const result = await this.#client.query(
      `UPDATE runtime_jobs AS job
          SET status = 'leased',
              lease_owner = $3,
              lease_until_ms = $5,
              updated_at = now()
        WHERE job.id = (
          SELECT candidate.id
            FROM runtime_jobs AS candidate
           WHERE candidate.world_id = $1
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
