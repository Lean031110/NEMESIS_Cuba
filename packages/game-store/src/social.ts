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
    const result = await this.#pool.query<RelationshipRow>(
      `INSERT INTO game_relationship (world_id, owner_id, target_id, kind)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (world_id, owner_id, target_id, kind) DO UPDATE
         SET version = game_relationship.version + 1, updated_at = now()
       RETURNING world_id, owner_id, target_id, kind, version, created_at, updated_at`,
      [worldId, ownerId, targetId, kind],
    );
    const row = result.rows[0];
    if (row === undefined) throw new SocialError('relationship_not_saved', 'no se guardó');
    return toView(row);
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
