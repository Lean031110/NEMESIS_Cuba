import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

export type AuditActorKind = 'player' | 'admin' | 'system' | 'npc';

export interface AuditEntry {
  readonly id: string;
  readonly worldId: string;
  readonly actorId: string;
  readonly actorKind: AuditActorKind;
  readonly action: string;
  readonly subject: string | null;
  readonly details: Record<string, unknown>;
  readonly correlationId: string | null;
  readonly createdAt: string;
}

export interface AppendAuditInput {
  readonly worldId: string;
  readonly actorId: string;
  readonly actorKind: AuditActorKind;
  readonly action: string;
  readonly subject?: string;
  readonly details?: Record<string, unknown>;
  readonly correlationId?: string;
}

type AuditQueryable = Pick<Pool, 'query'> | Pick<PoolClient, 'query'>;

interface AuditDbRow {
  id: string;
  world_id: string;
  actor_id: string;
  actor_kind: AuditActorKind;
  action: string;
  subject: string | null;
  details: Record<string, unknown>;
  correlation_id: string | null;
  created_at: Date;
}

function toEntry(row: AuditDbRow): AuditEntry {
  return {
    id: row.id,
    worldId: row.world_id,
    actorId: row.actor_id,
    actorKind: row.actor_kind,
    action: row.action,
    subject: row.subject,
    details: row.details,
    correlationId: row.correlation_id,
    createdAt: row.created_at.toISOString(),
  };
}

/** Inserta la auditoría en la conexión/transacción indicada. */
export async function insertAudit(
  db: AuditQueryable,
  input: AppendAuditInput,
  occurredAt?: string,
): Promise<AuditEntry> {
  const result = await db.query<AuditDbRow>(
    `INSERT INTO game_audit_log
       (id, world_id, actor_id, actor_kind, action, subject, details, correlation_id, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, COALESCE($9::timestamptz,now()))
     RETURNING id, world_id, actor_id, actor_kind, action, subject, details,
               correlation_id, created_at`,
    [
      randomUUID(),
      input.worldId,
      input.actorId,
      input.actorKind,
      input.action,
      input.subject ?? null,
      JSON.stringify(input.details ?? {}),
      input.correlationId ?? null,
      occurredAt ?? null,
    ],
  );
  const row = result.rows[0];
  if (row === undefined) throw new Error('no se pudo registrar la auditoría');
  return toEntry(row);
}

export class AuditStore {
  readonly #pool: Pool;

  constructor(options: { pool: Pool }) {
    this.#pool = options.pool;
  }

  async append(input: AppendAuditInput): Promise<AuditEntry> {
    return insertAudit(this.#pool, input);
  }

  async list(
    worldId: string,
    options: { limit?: number; offset?: number } = {},
  ): Promise<{ items: AuditEntry[]; total: number }> {
    const limit = options.limit ?? 50;
    const offset = options.offset ?? 0;
    const [rows, count] = await Promise.all([
      this.#pool.query<AuditDbRow>(
        `SELECT id, world_id, actor_id, actor_kind, action, subject, details,
                correlation_id, created_at
           FROM game_audit_log
          WHERE world_id = $1
          ORDER BY created_at DESC, id DESC
          LIMIT $2 OFFSET $3`,
        [worldId, limit, offset],
      ),
      this.#pool.query<{ total: string }>(
        `SELECT count(*)::text AS total FROM game_audit_log WHERE world_id = $1`,
        [worldId],
      ),
    ]);
    return {
      items: rows.rows.map(toEntry),
      total: Number(count.rows[0]?.total ?? '0'),
    };
  }
}
