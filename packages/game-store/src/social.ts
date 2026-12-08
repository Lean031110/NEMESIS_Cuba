import type { Pool } from 'pg';

export type RelationshipKind = 'friend' | 'neighbor' | 'blocked';

export interface RelationshipView {
  readonly worldId: string;
  readonly ownerId: string;
  readonly targetId: string;
  readonly kind: RelationshipKind;
  readonly version: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

interface RelationshipRow {
  world_id: string;
  owner_id: string;
  target_id: string;
  kind: RelationshipKind;
  version: string;
  created_at: Date;
  updated_at: Date;
}

const KINDS: readonly RelationshipKind[] = ['friend', 'neighbor', 'blocked'];
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_RELATIONSHIPS_PER_OWNER = 500;

function toView(row: RelationshipRow): RelationshipView {
  return {
    worldId: row.world_id,
    ownerId: row.owner_id,
    targetId: row.target_id,
    kind: row.kind,
    version: Number(row.version),
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export class SocialError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'SocialError';
    this.code = code;
  }
}

export class SocialStore {
  readonly #pool: Pool;

  constructor(options: { pool: Pool }) {
    this.#pool = options.pool;
  }

  async upsert(
    worldId: string,
    ownerId: string,
    targetId: string,
    kind: RelationshipKind,
  ): Promise<RelationshipView> {
    if (ownerId === targetId) {
      throw new SocialError('relationship_self', 'no se puede relacionar consigo mismo');
    }
    if (!KINDS.includes(kind)) {
      throw new SocialError('invalid_relationship_kind', 'tipo de relación inválido');
    }
    if (!UUID_PATTERN.test(targetId)) {
      throw new SocialError('relationship_target_not_found', 'el destinatario no existe');
    }
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))', [
        worldId,
        `${ownerId}:${targetId}`,
      ]);
      const target = await client.query(
        `SELECT 1 FROM character WHERE character_id = $1::uuid AND world_id = $2`,
        [targetId, worldId],
      );
      if (target.rowCount === 0) {
        throw new SocialError('relationship_target_not_found', 'el destinatario no existe');
      }
      const count = await client.query<{ n: string }>(
        `SELECT count(*)::text AS n FROM game_relationship
          WHERE world_id = $1 AND owner_id = $2 AND NOT (target_id = $3 AND kind = $4)`,
        [worldId, ownerId, targetId, kind],
      );
      if (Number(count.rows[0]?.n ?? 0) >= MAX_RELATIONSHIPS_PER_OWNER) {
        throw new SocialError('relationship_limit', 'demasiadas relaciones');
      }
      if (kind !== 'blocked') {
        const blocked = await client.query(
          `SELECT 1 FROM game_relationship
            WHERE world_id = $1 AND kind = 'blocked'
              AND ((owner_id = $2 AND target_id = $3) OR (owner_id = $3 AND target_id = $2))`,
          [worldId, ownerId, targetId],
        );
        if (blocked.rowCount !== 0) {
          throw new SocialError('relationship_blocked', 'hay un bloqueo entre ambos');
        }
      } else {
        await client.query(
          `DELETE FROM game_relationship
            WHERE world_id = $1 AND kind IN ('friend', 'neighbor')
              AND ((owner_id = $2 AND target_id = $3) OR (owner_id = $3 AND target_id = $2))`,
          [worldId, ownerId, targetId],
        );
      }
      const result = await client.query<RelationshipRow>(
        `INSERT INTO game_relationship (world_id, owner_id, target_id, kind)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (world_id, owner_id, target_id, kind) DO UPDATE
           SET version = game_relationship.version + 1, updated_at = now()
         RETURNING world_id, owner_id, target_id, kind, version, created_at, updated_at`,
        [worldId, ownerId, targetId, kind],
      );
      await client.query('COMMIT');
      const row = result.rows[0];
      if (row === undefined) throw new SocialError('relationship_not_saved', 'no se guardó');
      return toView(row);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async list(worldId: string, ownerId: string): Promise<RelationshipView[]> {
    const result = await this.#pool.query<RelationshipRow>(
      `SELECT world_id, owner_id, target_id, kind, version, created_at, updated_at
         FROM game_relationship
        WHERE world_id = $1 AND owner_id = $2
        ORDER BY kind, target_id`,
      [worldId, ownerId],
    );
    return result.rows.map(toView);
  }

  async remove(
    worldId: string,
    ownerId: string,
    targetId: string,
    kind: RelationshipKind,
  ): Promise<boolean> {
    const result = await this.#pool.query(
      `DELETE FROM game_relationship
        WHERE world_id = $1 AND owner_id = $2 AND target_id = $3 AND kind = $4`,
      [worldId, ownerId, targetId, kind],
    );
    return (result.rowCount ?? 0) > 0;
  }
}
