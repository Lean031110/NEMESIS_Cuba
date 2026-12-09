import type { Pool, PoolClient } from 'pg';
import type { NotificationEventPort } from '@nemesis/notifications';
import { insertAudit, type AppendAuditInput } from './audit.js';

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

export type FriendRequestStatus = 'pending' | 'accepted' | 'rejected' | 'cancelled';
export type FriendRequestDirection = 'incoming' | 'outgoing';

export type SocialAuditInput = Omit<AppendAuditInput, 'worldId'>;

export interface ProfileView {
  readonly worldId: string;
  readonly characterId: string;
  readonly name: string;
  readonly bio: string | null;
  readonly city: string | null;
  readonly province: string | null;
  readonly occupation: string | null;
  readonly avatarKey: string | null;
  readonly visibility: {
    readonly bio: boolean;
    readonly city: boolean;
    readonly province: boolean;
    readonly occupation: boolean;
    readonly avatar: boolean;
  };
  readonly version: number;
  readonly updatedAt: string | null;
}

export interface PublicProfileView {
  readonly worldId: string;
  readonly characterId: string;
  readonly name: string;
  readonly bio?: string;
  readonly city?: string;
  readonly province?: string;
  readonly occupation?: string;
  readonly avatarKey?: string;
  readonly relationship: RelationshipKind | null;
}

export interface PlayerSearchResult {
  readonly characterId: string;
  readonly name: string;
  readonly username: string;
  readonly bio?: string;
  readonly city?: string;
  /** `friend`/`blocked` si ya existe una relación del observador. */
  readonly relationship: RelationshipKind | null;
  /** Hay una solicitud de amistad pendiente en cualquier sentido. */
  readonly requestPending: boolean;
}

export interface ProfileUpdateInput {
  readonly bio?: string | null;
  readonly city?: string | null;
  readonly province?: string | null;
  readonly occupation?: string | null;
  readonly avatarKey?: string | null;
  readonly showBio?: boolean;
  readonly showCity?: boolean;
  readonly showProvince?: boolean;
  readonly showOccupation?: boolean;
  /** Control optimista: si no coincide, la actualización no se aplica. */
  readonly expectedVersion?: number;
  readonly showAvatar?: boolean;
}

export interface FriendRequestView {
  readonly requestId: string;
  readonly worldId: string;
  readonly fromId: string;
  readonly toId: string;
  readonly status: FriendRequestStatus;
  readonly message: string | null;
  readonly version: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly respondedAt: string | null;
}

export interface SocialSummary {
  readonly characterId: string;
  readonly friendCount: number;
  readonly pendingIncoming: number;
  readonly pendingOutgoing: number;
  readonly visitsReceived30d: number;
  readonly distinctVisitors30d: number;
  readonly blockedCount: number;
}

export interface VisitResult {
  readonly visited: boolean;
  readonly visitsReceived: number;
  readonly distinctVisitors: number;
}

export interface SocialAdminOverview {
  readonly worldId: string;
  readonly profiles: number;
  /** Filas direccionales de amistad (ida + vuelta). */
  readonly friends: number;
  /** Parejas únicas de amistad (no cuenta dos veces la misma relación). */
  readonly friendPairs: number;
  readonly neighbors: number;
  readonly blocked: number;
  readonly pendingRequests: number;
  readonly visitsLast24h: number;
}

interface ProfileRow {
  world_id: string;
  character_id: string;
  name: string;
  bio: string | null;
  city: string | null;
  province: string | null;
  occupation: string | null;
  avatar_key: string | null;
  show_bio: boolean;
  show_city: boolean;
  show_province: boolean;
  show_occupation: boolean;
  show_avatar: boolean;
  version: string | null;
  updated_at: Date | null;
}

interface FriendRequestRow {
  request_id: string;
  world_id: string;
  from_id: string;
  to_id: string;
  status: FriendRequestStatus;
  message: string | null;
  version: string;
  created_at: Date;
  updated_at: Date;
  responded_at: Date | null;
}

const KINDS: readonly RelationshipKind[] = ['friend', 'neighbor', 'blocked'];
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_RELATIONSHIPS_PER_OWNER = 500;
const MAX_PENDING_OUTGOING = 50;

function toProfileView(row: ProfileRow): ProfileView {
  return {
    worldId: row.world_id,
    characterId: row.character_id,
    name: row.name,
    bio: row.bio,
    city: row.city,
    province: row.province,
    occupation: row.occupation,
    avatarKey: row.avatar_key,
    visibility: {
      bio: row.show_bio,
      city: row.show_city,
      province: row.show_province,
      occupation: row.show_occupation,
      avatar: row.show_avatar,
    },
    version: row.version === null ? 0 : Number(row.version),
    updatedAt: row.updated_at === null ? null : row.updated_at.toISOString(),
  };
}

function toFriendRequestView(row: FriendRequestRow): FriendRequestView {
  return {
    requestId: row.request_id,
    worldId: row.world_id,
    fromId: row.from_id,
    toId: row.to_id,
    status: row.status,
    message: row.message,
    version: Number(row.version),
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    respondedAt: row.responded_at === null ? null : row.responded_at.toISOString(),
  };
}

function cleanText(
  value: string | null | undefined,
  max: number,
  field: string,
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.length > max) throw new SocialError('invalid_profile', `${field} demasiado largo`);
  return trimmed;
}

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

export interface SocialStoreOptions {
  readonly pool: Pool;
  /** Puerto durable de notificaciones; ausente en pruebas unitarias. */
  readonly notifications?: NotificationEventPort;
}

export class SocialStore {
  readonly #pool: Pool;
  readonly #notifications: NotificationEventPort | undefined;

  constructor(options: SocialStoreOptions) {
    this.#pool = options.pool;
    this.#notifications = options.notifications;
  }

  async #publishNotification(
    client: PoolClient,
    worldId: string,
    draft: {
      eventType: string;
      actorId: string;
      aggregateId: string;
      dedupeKey: string;
      payload: Record<string, unknown>;
    },
  ): Promise<void> {
    if (this.#notifications === undefined) return;
    await this.#notifications.publish(client, { worldId, ...draft });
  }

  async #audit(
    client: PoolClient,
    worldId: string,
    audit: SocialAuditInput | undefined,
  ): Promise<void> {
    if (audit !== undefined) await insertAudit(client, { ...audit, worldId });
  }

  async upsert(
    worldId: string,
    ownerId: string,
    targetId: string,
    kind: RelationshipKind,
    audit?: SocialAuditInput,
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
        `owner:${ownerId}`,
      ]);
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
        await client.query(
          `UPDATE game_friend_request
              SET status = 'cancelled', responded_at = now(), updated_at = now(),
                  version = version + 1
            WHERE world_id = $1 AND status = 'pending'
              AND ((from_id = $2::uuid AND to_id = $3::uuid)
                OR (from_id = $3::uuid AND to_id = $2::uuid))`,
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
      await this.#audit(client, worldId, audit);
      const row = result.rows[0];
      if (row === undefined) throw new SocialError('relationship_not_saved', 'no se guardó');
      await client.query('COMMIT');
      return toView(row);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async getProfile(worldId: string, characterId: string): Promise<ProfileView> {
    if (!UUID_PATTERN.test(characterId)) {
      throw new SocialError('profile_not_found', 'el personaje no existe');
    }
    const result = await this.#pool.query<ProfileRow>(
      `SELECT c.world_id, c.character_id, c.name,
              p.bio, p.city, p.province, p.occupation, p.avatar_key,
              COALESCE(p.show_bio, true) AS show_bio,
              COALESCE(p.show_city, true) AS show_city,
              COALESCE(p.show_province, true) AS show_province,
              COALESCE(p.show_occupation, true) AS show_occupation,
              COALESCE(p.show_avatar, true) AS show_avatar,
              p.version, p.updated_at
         FROM character c
         LEFT JOIN game_profile p
           ON p.world_id = c.world_id AND p.character_id = c.character_id
        WHERE c.character_id = $1::uuid AND c.world_id = $2`,
      [characterId, worldId],
    );
    const row = result.rows[0];
    if (row === undefined) throw new SocialError('profile_not_found', 'el personaje no existe');
    return toProfileView(row);
  }

  async updateProfile(
    worldId: string,
    characterId: string,
    input: ProfileUpdateInput,
    audit?: SocialAuditInput,
  ): Promise<ProfileView> {
    if (!UUID_PATTERN.test(characterId)) {
      throw new SocialError('profile_not_found', 'el personaje no existe');
    }
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const character = await client.query<{ name: string }>(
        `SELECT name FROM character
          WHERE character_id = $1::uuid AND world_id = $2
          FOR UPDATE`,
        [characterId, worldId],
      );
      const characterRow = character.rows[0];
      if (characterRow === undefined) {
        throw new SocialError('profile_not_found', 'el personaje no existe');
      }
      const existing = await client.query<ProfileRow>(
        `SELECT world_id, character_id, $3::text AS name,
                bio, city, province, occupation, avatar_key,
                show_bio, show_city, show_province, show_occupation, show_avatar,
                version, updated_at
           FROM game_profile
          WHERE world_id = $1 AND character_id = $2::uuid`,
        [worldId, characterId, characterRow.name],
      );
      const current =
        existing.rows[0] === undefined
          ? {
              worldId,
              characterId,
              name: characterRow.name,
              bio: null,
              city: null,
              province: null,
              occupation: null,
              avatarKey: null,
              visibility: {
                bio: true,
                city: true,
                province: true,
                occupation: true,
                avatar: true,
              },
              version: 0,
              updatedAt: null,
            }
          : toProfileView(existing.rows[0]);
      if (input.expectedVersion !== undefined && input.expectedVersion !== current.version) {
        throw new SocialError(
          'profile_version_conflict',
          `la versión esperada ${input.expectedVersion} no coincide con ${current.version}`,
        );
      }
      const bio = input.bio === undefined ? current.bio : cleanText(input.bio, 280, 'biografía');
      const city = input.city === undefined ? current.city : cleanText(input.city, 80, 'ciudad');
      const province =
        input.province === undefined
          ? current.province
          : cleanText(input.province, 80, 'provincia');
      const occupation =
        input.occupation === undefined
          ? current.occupation
          : cleanText(input.occupation, 80, 'ocupación');
      const avatarKey =
        input.avatarKey === undefined
          ? current.avatarKey
          : cleanText(input.avatarKey, 64, 'avatar');
      if (
        avatarKey !== null &&
        avatarKey !== undefined &&
        !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(avatarKey)
      ) {
        throw new SocialError('invalid_profile', 'avatar inválido');
      }
      const result = await client.query<ProfileRow>(
        `INSERT INTO game_profile
           (world_id, character_id, bio, city, province, occupation, avatar_key,
            show_bio, show_city, show_province, show_occupation, show_avatar)
         VALUES ($1, $2::uuid, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         ON CONFLICT (world_id, character_id) DO UPDATE
           SET bio = EXCLUDED.bio,
               city = EXCLUDED.city,
               province = EXCLUDED.province,
               occupation = EXCLUDED.occupation,
               avatar_key = EXCLUDED.avatar_key,
               show_bio = EXCLUDED.show_bio,
               show_city = EXCLUDED.show_city,
               show_province = EXCLUDED.show_province,
               show_occupation = EXCLUDED.show_occupation,
               show_avatar = EXCLUDED.show_avatar,
               version = game_profile.version + 1,
               updated_at = now()
         RETURNING world_id, character_id, $13::text AS name,
                   bio, city, province, occupation, avatar_key,
                   show_bio, show_city, show_province, show_occupation, show_avatar,
                   version, updated_at`,
        [
          worldId,
          characterId,
          bio,
          city,
          province,
          occupation,
          avatarKey,
          input.showBio ?? current.visibility.bio,
          input.showCity ?? current.visibility.city,
          input.showProvince ?? current.visibility.province,
          input.showOccupation ?? current.visibility.occupation,
          input.showAvatar ?? current.visibility.avatar,
          characterRow.name,
        ],
      );
      const row = result.rows[0];
      if (row === undefined) throw new SocialError('profile_not_saved', 'no se guardó el perfil');
      await this.#audit(client, worldId, audit);
      await client.query('COMMIT');
      return toProfileView(row);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async publicProfile(
    worldId: string,
    viewerId: string,
    targetId: string,
  ): Promise<PublicProfileView> {
    if (!UUID_PATTERN.test(targetId)) {
      throw new SocialError('profile_not_found', 'el personaje no existe');
    }
    const blocked = await this.#pool.query(
      `SELECT 1 FROM game_relationship
        WHERE world_id = $1 AND kind = 'blocked'
          AND ((owner_id = $2 AND target_id = $3) OR (owner_id = $3 AND target_id = $2))`,
      [worldId, viewerId, targetId],
    );
    if (blocked.rowCount !== 0) {
      throw new SocialError('profile_unavailable', 'el perfil no está disponible');
    }
    const profile = await this.getProfile(worldId, targetId);
    const relationship = await this.#pool.query<{ kind: RelationshipKind }>(
      `SELECT kind FROM game_relationship
        WHERE world_id = $1 AND owner_id = $2 AND target_id = $3
        ORDER BY kind LIMIT 1`,
      [worldId, viewerId, targetId],
    );
    return {
      worldId,
      characterId: profile.characterId,
      name: profile.name,
      ...(profile.bio !== null && profile.visibility.bio ? { bio: profile.bio } : {}),
      ...(profile.city !== null && profile.visibility.city ? { city: profile.city } : {}),
      ...(profile.province !== null && profile.visibility.province
        ? { province: profile.province }
        : {}),
      ...(profile.occupation !== null && profile.visibility.occupation
        ? { occupation: profile.occupation }
        : {}),
      ...(profile.avatarKey !== null && profile.visibility.avatar
        ? { avatarKey: profile.avatarKey }
        : {}),
      relationship: relationship.rows[0]?.kind ?? null,
    };
  }

  async sendFriendRequest(
    worldId: string,
    fromId: string,
    toId: string,
    message?: string | null,
    audit?: SocialAuditInput,
  ): Promise<FriendRequestView> {
    if (fromId === toId) throw new SocialError('relationship_self', 'no puedes añadirte');
    if (!UUID_PATTERN.test(toId)) {
      throw new SocialError('relationship_target_not_found', 'el destinatario no existe');
    }
    const cleanMessage = cleanText(message, 280, 'mensaje');
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const pair = [fromId, toId].sort().join(':');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))', [
        worldId,
        `requests:${fromId}`,
      ]);
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))', [
        worldId,
        `friend:${pair}`,
      ]);
      const target = await client.query(
        `SELECT 1 FROM character WHERE character_id = $1::uuid AND world_id = $2`,
        [toId, worldId],
      );
      if (target.rowCount === 0) {
        throw new SocialError('relationship_target_not_found', 'el destinatario no existe');
      }
      const blocked = await client.query(
        `SELECT 1 FROM game_relationship
          WHERE world_id = $1 AND kind = 'blocked'
            AND ((owner_id = $2 AND target_id = $3) OR (owner_id = $3 AND target_id = $2))`,
        [worldId, fromId, toId],
      );
      if (blocked.rowCount !== 0) {
        throw new SocialError('relationship_blocked', 'hay un bloqueo entre ambos');
      }
      const friends = await client.query(
        `SELECT 1 FROM game_relationship
          WHERE world_id = $1 AND kind = 'friend'
            AND ((owner_id = $2 AND target_id = $3) OR (owner_id = $3 AND target_id = $2))
          LIMIT 1`,
        [worldId, fromId, toId],
      );
      if (friends.rowCount !== 0) {
        throw new SocialError('already_friends', 'ya son amigos');
      }
      const existing = await client.query<FriendRequestRow>(
        `SELECT request_id, world_id, from_id, to_id, status, message, version,
                created_at, updated_at, responded_at
           FROM game_friend_request
          WHERE world_id = $1 AND status = 'pending'
            AND ((from_id = $2::uuid AND to_id = $3::uuid)
              OR (from_id = $3::uuid AND to_id = $2::uuid))
          FOR UPDATE`,
        [worldId, fromId, toId],
      );
      const pending = existing.rows[0];
      if (pending !== undefined) {
        if (pending.from_id === fromId) {
          await client.query('COMMIT');
          return toFriendRequestView(pending);
        }
        throw new SocialError(
          'request_reverse_pending',
          'el destinatario ya te envió una solicitud',
        );
      }
      const count = await client.query<{ n: string }>(
        `SELECT count(*)::text AS n FROM game_friend_request
          WHERE world_id = $1 AND from_id = $2::uuid AND status = 'pending'`,
        [worldId, fromId],
      );
      if (Number(count.rows[0]?.n ?? 0) >= MAX_PENDING_OUTGOING) {
        throw new SocialError('request_limit', 'demasiadas solicitudes pendientes');
      }
      const inserted = await client.query<FriendRequestRow>(
        `INSERT INTO game_friend_request (request_id, world_id, from_id, to_id, message)
         VALUES (gen_random_uuid(), $1, $2::uuid, $3::uuid, $4)
         RETURNING request_id, world_id, from_id, to_id, status, message, version,
                   created_at, updated_at, responded_at`,
        [worldId, fromId, toId, cleanMessage ?? null],
      );
      const row = inserted.rows[0];
      if (row === undefined) throw new SocialError('request_not_saved', 'no se guardó');
      await this.#publishNotification(client, worldId, {
        eventType: 'social.friend_request.created',
        actorId: fromId,
        aggregateId: row.request_id,
        dedupeKey: `friend-request:${row.request_id}`,
        payload: { requestId: row.request_id, fromId: row.from_id, toId: row.to_id },
      });
      await this.#audit(client, worldId, audit);
      await client.query('COMMIT');
      return toFriendRequestView(row);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async listFriendRequests(
    worldId: string,
    characterId: string,
    direction: FriendRequestDirection,
  ): Promise<FriendRequestView[]> {
    const column = direction === 'incoming' ? 'to_id' : 'from_id';
    const result = await this.#pool.query<FriendRequestRow>(
      `SELECT request_id, world_id, from_id, to_id, status, message, version,
              created_at, updated_at, responded_at
         FROM game_friend_request
        WHERE world_id = $1 AND ${column} = $2::uuid AND status = 'pending'
        ORDER BY created_at DESC LIMIT 100`,
      [worldId, characterId],
    );
    return result.rows.map(toFriendRequestView);
  }

  async respondFriendRequest(
    worldId: string,
    actorId: string,
    requestId: string,
    action: 'accept' | 'reject',
    audit?: SocialAuditInput,
  ): Promise<FriendRequestView> {
    if (!UUID_PATTERN.test(requestId)) {
      throw new SocialError('request_not_found', 'la solicitud no existe');
    }
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const found = await client.query<FriendRequestRow>(
        `SELECT request_id, world_id, from_id, to_id, status, message, version,
                created_at, updated_at, responded_at
           FROM game_friend_request
          WHERE world_id = $1 AND request_id = $2::uuid
          FOR UPDATE`,
        [worldId, requestId],
      );
      const request = found.rows[0];
      if (request === undefined) {
        throw new SocialError('request_not_found', 'la solicitud no existe');
      }
      if (request.to_id !== actorId) {
        throw new SocialError('request_forbidden', 'solo el destinatario puede responder');
      }
      if (request.status !== 'pending') {
        throw new SocialError('request_not_pending', 'la solicitud ya fue respondida');
      }
      const blocked = await client.query(
        `SELECT 1 FROM game_relationship
          WHERE world_id = $1 AND kind = 'blocked'
            AND ((owner_id = $2 AND target_id = $3) OR (owner_id = $3 AND target_id = $2))`,
        [worldId, request.from_id, request.to_id],
      );
      if (blocked.rowCount !== 0) {
        throw new SocialError('relationship_blocked', 'hay un bloqueo entre ambos');
      }
      const updated = await client.query<FriendRequestRow>(
        `UPDATE game_friend_request
            SET status = $3, responded_at = now(), updated_at = now(),
                version = version + 1
          WHERE world_id = $1 AND request_id = $2::uuid
          RETURNING request_id, world_id, from_id, to_id, status, message, version,
                    created_at, updated_at, responded_at`,
        [worldId, requestId, action === 'accept' ? 'accepted' : 'rejected'],
      );
      if (action === 'accept') {
        for (const [owner, target] of [
          [request.from_id, request.to_id],
          [request.to_id, request.from_id],
        ] as const) {
          await client.query(
            `INSERT INTO game_relationship (world_id, owner_id, target_id, kind)
             VALUES ($1, $2, $3, 'friend')
             ON CONFLICT (world_id, owner_id, target_id, kind) DO UPDATE
               SET version = game_relationship.version + 1, updated_at = now()`,
            [worldId, owner, target],
          );
        }
      }
      const row = updated.rows[0];
      if (row === undefined) throw new SocialError('request_not_saved', 'no se guardó');
      if (action === 'accept') {
        await this.#publishNotification(client, worldId, {
          eventType: 'social.friend_request.accepted',
          actorId,
          aggregateId: row.request_id,
          dedupeKey: `friend-accepted:${row.request_id}`,
          payload: { requestId: row.request_id, fromId: row.from_id, toId: row.to_id },
        });
      }
      await this.#audit(client, worldId, audit);
      await client.query('COMMIT');
      return toFriendRequestView(row);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async cancelFriendRequest(
    worldId: string,
    actorId: string,
    requestId: string,
    audit?: SocialAuditInput,
  ): Promise<FriendRequestView> {
    if (!UUID_PATTERN.test(requestId)) {
      throw new SocialError('request_not_found', 'la solicitud no existe');
    }
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query<FriendRequestRow>(
        `UPDATE game_friend_request
            SET status = 'cancelled', responded_at = now(), updated_at = now(),
                version = version + 1
          WHERE world_id = $1 AND request_id = $2::uuid AND from_id = $3::uuid
            AND status = 'pending'
          RETURNING request_id, world_id, from_id, to_id, status, message, version,
                    created_at, updated_at, responded_at`,
        [worldId, requestId, actorId],
      );
      const row = result.rows[0];
      if (row === undefined) {
        throw new SocialError('request_not_found', 'la solicitud no existe');
      }
      await this.#audit(client, worldId, audit);
      await client.query('COMMIT');
      return toFriendRequestView(row);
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

  async listFriends(worldId: string, characterId: string): Promise<RelationshipView[]> {
    const result = await this.#pool.query<RelationshipRow>(
      `SELECT r.world_id, r.owner_id, r.target_id, r.kind, r.version,
              r.created_at, r.updated_at
         FROM game_relationship r
         JOIN game_relationship b
           ON b.world_id = r.world_id AND b.owner_id = r.target_id
          AND b.target_id = r.owner_id AND b.kind = 'friend'
        WHERE r.world_id = $1 AND r.owner_id = $2 AND r.kind = 'friend'
        ORDER BY r.target_id`,
      [worldId, characterId],
    );
    return result.rows.map(toView);
  }

  async searchPlayers(
    worldId: string,
    viewerId: string,
    query: string,
    limit = 20,
  ): Promise<PlayerSearchResult[]> {
    const trimmed = query.trim();
    if (trimmed.length < 2 || trimmed.length > 40 || limit < 1 || limit > 20) {
      throw new SocialError('invalid_search', 'búsqueda inválida');
    }
    const escaped = trimmed.replace(/[\\%_]/g, '\\$&');
    const result = await this.#pool.query<{
      character_id: string;
      name: string;
      username: string;
      bio: string | null;
      city: string | null;
      show_bio: boolean | null;
      show_city: boolean | null;
      relationship: RelationshipKind | null;
      request_pending: boolean;
    }>(
      `SELECT c.character_id, c.name, a.username, p.bio, p.city,
              p.show_bio, p.show_city,
              (SELECT r.kind FROM game_relationship r
                WHERE r.world_id = c.world_id AND r.owner_id = $2
                  AND r.target_id = c.character_id::text
                  AND r.kind IN ('friend', 'blocked')
                ORDER BY CASE r.kind WHEN 'blocked' THEN 0 ELSE 1 END
                LIMIT 1) AS relationship,
              EXISTS (
                SELECT 1 FROM game_friend_request fr
                 WHERE fr.world_id = c.world_id AND fr.status = 'pending'
                   AND ((fr.from_id = $2::uuid AND fr.to_id = c.character_id)
                     OR (fr.to_id = $2::uuid AND fr.from_id = c.character_id))
              ) AS request_pending
         FROM character c
         JOIN account a ON a.account_id = c.account_id
         LEFT JOIN game_profile p
           ON p.world_id = c.world_id AND p.character_id = c.character_id
        WHERE c.world_id = $1 AND c.character_id <> $2::uuid
          AND (c.name ILIKE $3 ESCAPE '\\' OR a.username ILIKE $3 ESCAPE '\\')
          AND NOT EXISTS (
            SELECT 1 FROM game_relationship blocked_by_target
             WHERE blocked_by_target.world_id = c.world_id
               AND blocked_by_target.owner_id = c.character_id::text
               AND blocked_by_target.target_id = $2::text
               AND blocked_by_target.kind = 'blocked'
          )
        ORDER BY lower(c.name), c.character_id
        LIMIT $4`,
      [worldId, viewerId, `%${escaped}%`, limit],
    );
    return result.rows.map((row) => {
      const blocked = row.relationship === 'blocked';
      return {
        characterId: row.character_id,
        name: row.name,
        username: row.username,
        ...(row.bio !== null && row.show_bio === true && !blocked ? { bio: row.bio } : {}),
        ...(row.city !== null && row.show_city === true && !blocked ? { city: row.city } : {}),
        relationship: row.relationship,
        requestPending: row.request_pending,
      };
    });
  }

  async visitProfile(
    worldId: string,
    visitorId: string,
    hostId: string,
    nowMs: number,
  ): Promise<VisitResult> {
    if (visitorId === hostId) throw new SocialError('visit_self', 'no puedes visitarte');
    if (!UUID_PATTERN.test(hostId)) {
      throw new SocialError('profile_not_found', 'el personaje no existe');
    }
    const blocked = await this.#pool.query(
      `SELECT 1 FROM game_relationship
        WHERE world_id = $1 AND kind = 'blocked'
          AND ((owner_id = $2 AND target_id = $3) OR (owner_id = $3 AND target_id = $2))`,
      [worldId, visitorId, hostId],
    );
    if (blocked.rowCount !== 0) {
      throw new SocialError('profile_unavailable', 'el perfil no está disponible');
    }
    const target = await this.#pool.query(
      `SELECT 1 FROM character WHERE character_id = $1::uuid AND world_id = $2`,
      [hostId, worldId],
    );
    if (target.rowCount === 0) {
      throw new SocialError('profile_not_found', 'el personaje no existe');
    }
    const visitedOn = new Date(nowMs).toISOString().slice(0, 10);
    const inserted = await this.#pool.query(
      `INSERT INTO game_profile_visit
         (visit_id, world_id, visitor_id, host_id, visited_at, visited_on)
       VALUES (gen_random_uuid(), $1, $2::uuid, $3::uuid, to_timestamp($4 / 1000.0), $5::date)
       ON CONFLICT (world_id, visitor_id, host_id, visited_on) DO NOTHING
       RETURNING visit_id`,
      [worldId, visitorId, hostId, nowMs, visitedOn],
    );
    const stats = await this.#pool.query<{ visits: string; distinct: string }>(
      `SELECT count(*)::text AS visits, count(DISTINCT visitor_id)::text AS distinct
         FROM game_profile_visit
        WHERE world_id = $1 AND host_id = $2::uuid
          AND visited_at >= to_timestamp($3 / 1000.0) - interval '30 days'`,
      [worldId, hostId, nowMs],
    );
    return {
      visited: (inserted.rowCount ?? 0) > 0,
      visitsReceived: Number(stats.rows[0]?.visits ?? 0),
      distinctVisitors: Number(stats.rows[0]?.distinct ?? 0),
    };
  }

  async summary(worldId: string, characterId: string, nowMs: number): Promise<SocialSummary> {
    const result = await this.#pool.query<{
      friend_count: string;
      pending_incoming: string;
      pending_outgoing: string;
      visits: string;
      distinct: string;
      blocked: string;
    }>(
      `SELECT
         (SELECT count(*)::text FROM game_relationship r
           JOIN game_relationship b
             ON b.world_id = r.world_id AND b.owner_id = r.target_id
            AND b.target_id = r.owner_id AND b.kind = 'friend'
          WHERE r.world_id = $1 AND r.owner_id = $2 AND r.kind = 'friend') AS friend_count,
         (SELECT count(*)::text FROM game_friend_request
           WHERE world_id = $1 AND to_id = $2::uuid AND status = 'pending') AS pending_incoming,
         (SELECT count(*)::text FROM game_friend_request
           WHERE world_id = $1 AND from_id = $2::uuid AND status = 'pending') AS pending_outgoing,
         (SELECT count(*)::text FROM game_profile_visit
           WHERE world_id = $1 AND host_id = $2::uuid
             AND visited_at >= to_timestamp($3 / 1000.0) - interval '30 days') AS visits,
         (SELECT count(DISTINCT visitor_id)::text FROM game_profile_visit
           WHERE world_id = $1 AND host_id = $2::uuid
             AND visited_at >= to_timestamp($3 / 1000.0) - interval '30 days') AS distinct,
         (SELECT count(*)::text FROM game_relationship
           WHERE world_id = $1 AND owner_id = $2 AND kind = 'blocked') AS blocked`,
      [worldId, characterId, nowMs],
    );
    const row = result.rows[0];
    return {
      characterId,
      friendCount: Number(row?.friend_count ?? 0),
      pendingIncoming: Number(row?.pending_incoming ?? 0),
      pendingOutgoing: Number(row?.pending_outgoing ?? 0),
      visitsReceived30d: Number(row?.visits ?? 0),
      distinctVisitors30d: Number(row?.distinct ?? 0),
      blockedCount: Number(row?.blocked ?? 0),
    };
  }

  async adminOverview(worldId: string, nowMs: number): Promise<SocialAdminOverview> {
    const result = await this.#pool.query<{
      profiles: string;
      friends: string;
      friend_pairs: string;
      neighbors: string;
      blocked: string;
      pending: string;
      visits: string;
    }>(
      `SELECT
         (SELECT count(*)::text FROM game_profile WHERE world_id = $1) AS profiles,
         (SELECT count(*)::text FROM game_relationship
           WHERE world_id = $1 AND kind = 'friend') AS friends,
         (SELECT count(*)::text FROM (
            SELECT LEAST(owner_id, target_id) AS a, GREATEST(owner_id, target_id) AS b
              FROM game_relationship
             WHERE world_id = $1 AND kind = 'friend'
             GROUP BY 1, 2
          ) pairs) AS friend_pairs,
         (SELECT count(*)::text FROM game_relationship
           WHERE world_id = $1 AND kind = 'neighbor') AS neighbors,
         (SELECT count(*)::text FROM game_relationship
           WHERE world_id = $1 AND kind = 'blocked') AS blocked,
         (SELECT count(*)::text FROM game_friend_request
           WHERE world_id = $1 AND status = 'pending') AS pending,
         (SELECT count(*)::text FROM game_profile_visit
           WHERE world_id = $1
             AND visited_at >= to_timestamp($2 / 1000.0) - interval '24 hours') AS visits`,
      [worldId, nowMs],
    );
    const row = result.rows[0];
    return {
      worldId,
      profiles: Number(row?.profiles ?? 0),
      friends: Number(row?.friends ?? 0),
      friendPairs: Number(row?.friend_pairs ?? 0),
      neighbors: Number(row?.neighbors ?? 0),
      blocked: Number(row?.blocked ?? 0),
      pendingRequests: Number(row?.pending ?? 0),
      visitsLast24h: Number(row?.visits ?? 0),
    };
  }

  async remove(
    worldId: string,
    ownerId: string,
    targetId: string,
    kind: RelationshipKind,
    audit?: SocialAuditInput,
  ): Promise<boolean> {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(
        `DELETE FROM game_relationship
          WHERE world_id = $1 AND owner_id = $2 AND target_id = $3 AND kind = $4`,
        [worldId, ownerId, targetId, kind],
      );
      const removed = (result.rowCount ?? 0) > 0;
      if (removed) await this.#audit(client, worldId, audit);
      await client.query('COMMIT');
      return removed;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
}
