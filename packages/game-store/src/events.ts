import type { Pool } from 'pg';

export interface WorldEventView {
  readonly sequence: number;
  readonly id: string;
  readonly type: string;
  readonly version: number;
  readonly producer: string;
  readonly subject: string | null;
  readonly tick: number;
  readonly payload: unknown;
  readonly hash: string;
  readonly recordedAt: string;
}

interface EventRow {
  sequence: string;
  id: string;
  type: string;
  version: number;
  producer: string;
  subject: string | null;
  tick: string;
  payload: unknown;
  hash: string;
  recorded_at: Date;
}

/** Lectura del log durable y encadenado que produce `@nemesis/runtime`. */
export class EventStore {
  readonly #pool: Pool;

  constructor(options: { pool: Pool }) {
    this.#pool = options.pool;
  }

  async list(worldId: string, limit = 50): Promise<WorldEventView[]> {
    const result = await this.#pool.query<EventRow>(
      `SELECT sequence, id, type, version, producer, subject, tick, payload, hash, recorded_at
         FROM runtime_events
        WHERE world_id = $1
        ORDER BY sequence DESC
        LIMIT $2`,
      [worldId, limit],
    );
    return result.rows.map((row) => ({
      sequence: Number(row.sequence),
      id: row.id,
      type: row.type,
      version: row.version,
      producer: row.producer,
      subject: row.subject,
      tick: Number(row.tick),
      payload: row.payload,
      hash: row.hash,
      recordedAt: row.recorded_at.toISOString(),
    }));
  }
}
