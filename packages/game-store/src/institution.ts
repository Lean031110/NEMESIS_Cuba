import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import {
  InstitutionRuleError,
  MAX_INSTITUTIONS_PER_CHARACTER,
  MAX_MEMBERS_PER_INSTITUTION,
  canAssignInstitutionRole,
  canInviteWithInstitutionRole,
  canManageInstitutionMember,
  institutionRole,
  invitationExpiresAt,
  isInstitutionKind,
  isInvitationExpired,
  institutionDirectoryQuery,
  normalizeInstitutionDescription,
  normalizeInstitutionName,
  requireInstitutionRole,
  roleHasPermission,
  slugifyInstitutionName,
  topInstitutionRole,
  type InstitutionKind,
  type InstitutionPermission,
  type InstitutionRoleDefinition,
} from '@nemesis/domain';
import { insertAudit } from './audit.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const WORLD_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;
const IDEMPOTENCY_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;
const MAX_PAGE_SIZE = 100;
const DEFAULT_PAGE_SIZE = 50;

export type PlayerInstitutionStatus = 'active' | 'archived';
export type PlayerMembershipStatus = 'active' | 'removed';
export type PlayerInvitationStatus = 'pending' | 'accepted' | 'declined' | 'expired' | 'revoked';

export interface PlayerInstitutionRoleView {
  readonly key: string;
  readonly displayName: string;
  readonly rank: number;
  readonly permissions: readonly InstitutionPermission[];
}

export interface PlayerInstitutionView {
  readonly institutionId: string;
  readonly worldId: string;
  readonly kind: InstitutionKind;
  readonly name: string;
  readonly slug: string;
  readonly description: string | null;
  readonly status: PlayerInstitutionStatus;
  readonly ownerCharacterId: string;
  readonly memberCount: number;
  readonly myMembershipVersion?: number | null;
  readonly myRole: PlayerInstitutionRoleView | null;
  readonly version: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface PlayerInstitutionMemberView {
  readonly version: number;
  readonly characterId: string;
  readonly name: string;
  readonly roleKey: string;
  readonly roleDisplayName: string;
  readonly rank: number;
  readonly status: PlayerMembershipStatus;
  readonly joinedAt: string;
  readonly updatedAt: string;
}

export interface PlayerInstitutionInvitationView {
  readonly invitationId: string;
  readonly worldId: string;
  readonly institutionId: string;
  readonly institutionName: string;
  readonly institutionKind: InstitutionKind;
  readonly inviteeCharacterId: string;
  readonly invitedByCharacterId: string;
  readonly invitedByName: string;
  readonly roleKey: string;
  readonly roleDisplayName: string;
  readonly status: PlayerInvitationStatus;
  readonly expiresAt: string;
  readonly createdAt: string;
  readonly expired: boolean;
}

export interface PlayerInstitutionCreateInput {
  readonly kind: InstitutionKind;
  readonly name: string;
  readonly description?: string | null;
}

export interface PlayerInstitutionUpdateInput {
  readonly name?: string;
  readonly description?: string | null;
}

export interface PlayerInstitutionInviteInput {
  readonly inviteeCharacterId: string;
  readonly roleKey: string;
}

export interface PlayerInstitutionListOptions {
  readonly kind?: InstitutionKind;
  readonly query?: string;
  readonly limit?: number;
  readonly offset?: number;
}

export interface PlayerInstitutionRespondResult {
  readonly invitation: PlayerInstitutionInvitationView;
  readonly membership: PlayerInstitutionMemberView | null;
  readonly replayed: boolean;
}

export class PlayerInstitutionError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.name = 'PlayerInstitutionError';
    this.code = code;
    this.status = status;
  }
}

interface InstitutionRow {
  institution_id: string;
  world_id: string;
  kind: InstitutionKind;
  name: string;
  slug: string;
  description: string | null;
  status: PlayerInstitutionStatus;
  owner_character_id: string;
  version: string;
  created_at: Date;
  updated_at: Date;
  member_count: number;
  my_membership_version: string | null;
  my_role_key: string | null;
}

interface InstitutionLockRow {
  institution_id: string;
  world_id: string;
  kind: InstitutionKind;
  name: string;
  slug: string;
  description: string | null;
  status: PlayerInstitutionStatus;
  owner_character_id: string;
  version: string;
}

interface MembershipRow {
  version: string;
  role_key: string;
  status: PlayerMembershipStatus;
}

interface MemberRow {
  version: string;
  character_id: string;
  name: string;
  kind: InstitutionKind;
  role_key: string;
  status: PlayerMembershipStatus;
  joined_at: Date;
  updated_at: Date;
}

interface InvitationRow {
  invitation_id: string;
  world_id: string;
  institution_id: string;
  institution_name: string;
  institution_kind: InstitutionKind;
  invitee_character_id: string;
  invited_by_character_id: string;
  invited_by_name: string;
  role_key: string;
  status: PlayerInvitationStatus;
  expires_at: Date;
  created_at: Date;
}

interface InvitationLockRow extends InvitationRow {
  institution_status: PlayerInstitutionStatus;
}

type Queryable = Pick<Pool, 'query'> | Pick<PoolClient, 'query'>;

const SELECT_INSTITUTION = `
  SELECT i.institution_id, i.world_id, i.kind, i.name, i.slug, i.description,
         i.status, i.owner_character_id, i.version, i.created_at, i.updated_at,
         (SELECT count(*)::int
            FROM player_institution_membership m
           WHERE m.world_id = i.world_id
             AND m.institution_id = i.institution_id
             AND m.status = 'active') AS member_count,
         my.version AS my_membership_version, my.role_key AS my_role_key
    FROM player_institution i
    LEFT JOIN player_institution_membership my
      ON my.world_id = i.world_id
     AND my.institution_id = i.institution_id
     AND my.character_id = $2::uuid
     AND my.status = 'active'
   WHERE i.world_id = $1`;

const SELECT_INVITATION = `
  SELECT inv.invitation_id, inv.world_id, inv.institution_id,
         i.name AS institution_name, i.kind AS institution_kind,
         inv.invitee_character_id, COALESCE(inv.renewed_by,inv.invited_by_character_id) AS invited_by_character_id,
         c.name AS invited_by_name, inv.role_key, inv.status,
         inv.expires_at, inv.created_at
    FROM player_institution_invitation inv
    JOIN player_institution i
      ON i.world_id = inv.world_id AND i.institution_id = inv.institution_id
    JOIN character c
      ON c.character_id = COALESCE(inv.renewed_by,inv.invited_by_character_id)
   WHERE inv.world_id = $1`;

function roleView(kind: InstitutionKind, key: string): PlayerInstitutionRoleView | null {
  const role = institutionRole(kind, key);
  if (role === null) return null;
  return {
    key: role.key,
    displayName: role.displayName,
    rank: role.rank,
    permissions: [...role.permissions],
  };
}

function toInstitution(row: InstitutionRow): PlayerInstitutionView {
  return {
    institutionId: row.institution_id,
    worldId: row.world_id,
    kind: row.kind,
    name: row.name,
    slug: row.slug,
    description: row.description,
    status: row.status,
    ownerCharacterId: row.owner_character_id,
    memberCount: Number(row.member_count),
    myMembershipVersion:
      row.my_membership_version === null ? null : Number(row.my_membership_version),
    myRole: row.my_role_key === null ? null : roleView(row.kind, row.my_role_key),
    version: Number(row.version),
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

function toMember(row: MemberRow): PlayerInstitutionMemberView {
  const role = institutionRole(row.kind, row.role_key);
  return {
    version: Number(row.version),
    characterId: row.character_id,
    name: row.name,
    roleKey: row.role_key,
    roleDisplayName: role?.displayName ?? row.role_key,
    rank: role?.rank ?? 0,
    status: row.status,
    joinedAt: row.joined_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

function toInvitation(row: InvitationRow, nowMs: number): PlayerInstitutionInvitationView {
  const role = institutionRole(row.institution_kind, row.role_key);
  return {
    invitationId: row.invitation_id,
    worldId: row.world_id,
    institutionId: row.institution_id,
    institutionName: row.institution_name,
    institutionKind: row.institution_kind,
    inviteeCharacterId: row.invitee_character_id,
    invitedByCharacterId: row.invited_by_character_id,
    invitedByName: row.invited_by_name,
    roleKey: row.role_key,
    roleDisplayName: role?.displayName ?? row.role_key,
    status: row.status,
    expiresAt: row.expires_at.toISOString(),
    createdAt: row.created_at.toISOString(),
    expired: row.status === 'pending' && isInvitationExpired(row.expires_at.getTime(), nowMs),
  };
}

/** Parent row is locked by each invitation writer. For pre-watermark runtimes only
 * an audit in the indexed future window can raise the bound. No ordinary history scan. */
function renewalFloor(parent: string): string {
  return `(SELECT GREATEST(p.updated_at + interval '1 microsecond', statement_timestamp(),
    (SELECT a.created_at + interval '1 microsecond' FROM game_audit_log a
     WHERE a.world_id=p.world_id AND a.created_at >= statement_timestamp() AND a.created_at >= p.updated_at
       AND lower(a.subject)=p.institution_id::text AND a.action='player_institution.invite.update'
     ORDER BY a.created_at DESC LIMIT 1))
    FROM player_institution p WHERE p.world_id=$1 AND p.institution_id=${parent})`;
}

function assertWorld(worldId: string): void {
  if (!WORLD_PATTERN.test(worldId)) {
    throw new PlayerInstitutionError('invalid_world', 'mundo inválido', 400);
  }
}

function assertUuid(value: string, label: string): void {
  if (!UUID_PATTERN.test(value)) {
    throw new PlayerInstitutionError(`${label}_not_found`, `${label} inválido`, 404);
  }
}

function assertIdempotencyKey(value: string): void {
  if (!IDEMPOTENCY_PATTERN.test(value)) {
    throw new PlayerInstitutionError(
      'invalid_idempotency_key',
      'clave de idempotencia inválida',
      400,
    );
  }
}

function clampLimit(value: number | undefined): number {
  if (value === undefined) return DEFAULT_PAGE_SIZE;
  if (!Number.isInteger(value) || value < 1 || value > MAX_PAGE_SIZE) {
    throw new PlayerInstitutionError('invalid_page', 'límite de página inválido', 400);
  }
  return value;
}

function clampOffset(value: number | undefined): number {
  if (value === undefined) return 0;
  if (!Number.isInteger(value) || value < 0 || value > 10_000) {
    throw new PlayerInstitutionError('invalid_page', 'desplazamiento inválido', 400);
  }
  return value;
}

function uniqueViolationConstraint(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) return null;
  const candidate = error as { code?: unknown; constraint?: unknown };
  if (candidate.code !== '23505') return null;
  return typeof candidate.constraint === 'string' ? candidate.constraint : '';
}

function isInstitutionRuleError(error: unknown): error is InstitutionRuleError {
  return error instanceof InstitutionRuleError;
}

// The key is owned by the authenticated actor and operation across all institutions.
// A competing INSERT waits for commit/rollback; both the result and effects commit together.
async function claim<T>(
  client: PoolClient,
  world: string,
  actor: string,
  operation: string,
  key: string,
  payload: readonly unknown[],
) {
  assertIdempotencyKey(key);
  const args = [world, actor, operation, key];
  // Only the leading identifier fields are UUIDs. Names and descriptions are case-sensitive.
  const idCount =
    operation === 'create'
      ? 0
      : ['invite', 'changeRole', 'removeMember'].includes(operation)
        ? 2
        : 1;
  const canonical = payload.map((value, index) =>
    index < idCount && typeof value === 'string' ? value.toLowerCase() : value,
  );
  const digest = (values: readonly unknown[]) =>
    createHash('sha256').update(JSON.stringify(values)).digest('hex');
  const hash = digest(canonical);
  const inserted = await client.query(
    `INSERT INTO player_institution_receipt(world_id,actor_id,operation,idempotency_key,request_hash)
     VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
    [...args, hash],
  );
  let prior: T | undefined;
  if (!inserted.rowCount) {
    const { rows } = await client.query<{ request_hash: string; result: T | null }>(
      `SELECT request_hash,result FROM player_institution_receipt
       WHERE (world_id,actor_id,operation,idempotency_key)=($1,$2,$3,$4)`,
      args,
    );
    // A pre-canonical receipt must still recognize the original exact request.
    if (!rows[0] || (rows[0].request_hash !== hash && rows[0].request_hash !== digest(payload)))
      throw new PlayerInstitutionError(
        'idempotency_conflict',
        'la misma clave se usó con otro contenido',
        409,
      );
    if (rows[0].result === null)
      throw new Error('inconsistent institution receipt: missing result');
    prior = rows[0].result;
  }
  return {
    prior,
    async save(value: T) {
      await client.query(
        `UPDATE player_institution_receipt SET result=$5::jsonb
      WHERE (world_id,actor_id,operation,idempotency_key)=($1,$2,$3,$4)`,
        [...args, JSON.stringify(value)],
      );
    },
  };
}

export class PlayerInstitutionStore {
  readonly #pool: Pool;

  constructor(options: { pool: Pool }) {
    this.#pool = options.pool;
  }

  async create(
    worldId: string,
    actorId: string,
    input: PlayerInstitutionCreateInput,
    idempotencyKey: string,
  ): Promise<PlayerInstitutionView> {
    assertWorld(worldId);
    assertUuid(actorId, 'character');
    assertIdempotencyKey(idempotencyKey);
    if (!isInstitutionKind(input.kind)) {
      throw new PlayerInstitutionError('invalid_kind', 'tipo de institución inválido', 400);
    }
    const kind = input.kind;
    const name = this.#normalize(() => normalizeInstitutionName(input.name));
    const description = this.#normalize(() => normalizeInstitutionDescription(input.description));
    const top = topInstitutionRole(kind);
    const institutionId = randomUUID();

    const client = await this.#pool.connect();
    let committed = false;
    let discard = false;
    try {
      await client.query('BEGIN');
      // El bloqueo del personaje serializa dos creaciones del mismo jugador y
      // permite reutilizar la clave sin chocar contra la restricción única.
      const character = await client.query(
        `SELECT 1 FROM character
          WHERE character_id = $1::uuid AND world_id = $2
          FOR UPDATE`,
        [actorId, worldId],
      );
      if (character.rows.length === 0) {
        throw new PlayerInstitutionError('character_not_found', 'el personaje no existe', 404);
      }

      const receipt = await claim<PlayerInstitutionView>(
        client,
        worldId,
        actorId,
        'create',
        idempotencyKey,
        [kind, name, description],
      );
      if (receipt.prior !== undefined) {
        await client.query('COMMIT');
        committed = true;
        return receipt.prior;
      }

      const count = await client.query<{ n: number }>(
        `SELECT count(*)::int AS n
           FROM player_institution_membership
          WHERE world_id = $1 AND character_id = $2::uuid AND status = 'active'`,
        [worldId, actorId],
      );
      if (Number(count.rows[0]?.n ?? 0) >= MAX_INSTITUTIONS_PER_CHARACTER) {
        throw new PlayerInstitutionError(
          'membership_limit',
          `no puedes pertenecer a más de ${MAX_INSTITUTIONS_PER_CHARACTER} instituciones`,
          409,
        );
      }

      const baseSlug = this.#normalize(() => slugifyInstitutionName(name, institutionId));
      let slug = await this.#availableSlug(client, worldId, baseSlug, institutionId);
      await client.query('SAVEPOINT institution_insert');
      try {
        await client.query(
          `INSERT INTO player_institution
             (institution_id, world_id, kind, name, slug, description, status,
              owner_character_id, idempotency_key)
           VALUES ($1, $2, $3, $4, $5, $6, 'active', $7::uuid, $8)`,
          [institutionId, worldId, kind, name, slug, description, actorId, idempotencyKey],
        );
        await client.query('RELEASE SAVEPOINT institution_insert');
      } catch (error) {
        const constraint = uniqueViolationConstraint(error);
        if (constraint !== 'player_institution_world_slug_key') throw error;
        await client.query('ROLLBACK TO SAVEPOINT institution_insert');
        slug = `${baseSlug.slice(0, 51)}-${institutionId.slice(0, 8)}`;
        await client.query(
          `INSERT INTO player_institution
             (institution_id, world_id, kind, name, slug, description, status,
              owner_character_id, idempotency_key)
           VALUES ($1, $2, $3, $4, $5, $6, 'active', $7::uuid, $8)`,
          [institutionId, worldId, kind, name, slug, description, actorId, idempotencyKey],
        );
        await client.query('RELEASE SAVEPOINT institution_insert');
      }

      await client.query(
        `INSERT INTO player_institution_membership
           (world_id, institution_id, character_id, role_key, status)
         VALUES ($1, $2, $3::uuid, $4, 'active')`,
        [worldId, institutionId, actorId, top.key],
      );

      await insertAudit(client, {
        worldId,
        actorId,
        actorKind: 'player',
        action: 'player_institution.create',
        subject: institutionId,
        details: { kind, name, slug, roleKey: top.key },
        correlationId: idempotencyKey,
      });

      const created = await this.#selectInstitution(client, worldId, actorId, institutionId);
      await receipt.save(created);
      await client.query('COMMIT');
      committed = true;
      return created;
    } catch (error) {
      if (!committed)
        await client.query('ROLLBACK').catch(() => {
          discard = true;
        });
      throw this.#mapRuleError(error);
    } finally {
      client.release(discard);
    }
  }

  async list(
    worldId: string,
    viewerId: string,
    options: PlayerInstitutionListOptions = {},
  ): Promise<{ items: PlayerInstitutionView[]; total: number }> {
    assertWorld(worldId);
    assertUuid(viewerId, 'character');
    const limit = clampLimit(options.limit);
    const offset = clampOffset(options.offset);
    const kind = options.kind;
    if (kind !== undefined && !isInstitutionKind(kind)) {
      throw new PlayerInstitutionError('invalid_kind', 'tipo de institución inválido', 400);
    }
    const query = institutionDirectoryQuery(options.query);
    if (query === null)
      throw new PlayerInstitutionError('invalid_query', 'búsqueda no válida', 400);
    const buildFilters = (startIndex: number): { sql: string; params: unknown[] } => {
      const parts: string[] = ["i.status = 'active'"];
      const values: unknown[] = [];
      let index = startIndex;
      if (kind !== undefined) {
        values.push(kind);
        parts.push(`i.kind = $${index}`);
        index += 1;
      }
      if (query !== '') {
        values.push(`%${query.replace(/[!%_]/g, '!$&')}%`);
        parts.push(`(i.name ILIKE $${index} ESCAPE '!' OR i.slug ILIKE $${index} ESCAPE '!')`);
        index += 1;
      }
      return { sql: parts.join(' AND '), params: values };
    };
    const listFilters = buildFilters(3);
    const rows = await this.#pool.query<InstitutionRow & { total: string }>(
      `WITH page AS (${SELECT_INSTITUTION} AND ${listFilters.sql}
           ORDER BY i.name, i.institution_id
           LIMIT $${3 + listFilters.params.length} OFFSET $${4 + listFilters.params.length}),
         tally AS (SELECT count(*)::text AS total FROM player_institution i WHERE i.world_id=$1 AND ${listFilters.sql})
       SELECT page.*, tally.total FROM tally LEFT JOIN page ON true ORDER BY page.name, page.institution_id`,
      [worldId, viewerId, ...listFilters.params, limit, offset],
    );
    return {
      items: rows.rows.filter((r) => r.institution_id !== null).map(toInstitution),
      total: Number(rows.rows[0]?.total ?? 0),
    };
  }

  async listMine(
    worldId: string,
    characterId: string,
  ): Promise<{ items: PlayerInstitutionView[] }> {
    assertWorld(worldId);
    assertUuid(characterId, 'character');
    const rows = await this.#pool.query<InstitutionRow>(
      `${SELECT_INSTITUTION}
         AND i.status = 'active'
         AND EXISTS (
           SELECT 1 FROM player_institution_membership m
            WHERE m.world_id = i.world_id
              AND m.institution_id = i.institution_id
              AND m.character_id = $2::uuid
              AND m.status = 'active'
         )
        ORDER BY i.name, i.institution_id`,
      [worldId, characterId],
    );
    return { items: rows.rows.map(toInstitution) };
  }

  async get(
    worldId: string,
    viewerId: string,
    institutionId: string,
  ): Promise<PlayerInstitutionView> {
    assertWorld(worldId);
    assertUuid(viewerId, 'character');
    assertUuid(institutionId, 'player_institution');
    return this.#selectInstitution(this.#pool, worldId, viewerId, institutionId);
  }

  async listMembers(
    worldId: string,
    viewerId: string,
    institutionId: string,
  ): Promise<{ items: PlayerInstitutionMemberView[] }> {
    assertWorld(worldId);
    assertUuid(viewerId, 'character');
    assertUuid(institutionId, 'player_institution');
    const client = await this.#pool.connect();
    let discard = false;
    try {
      await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
      const institution = await this.#institutionOrThrow(client, worldId, institutionId);
      const viewer = await client.query<{ role_key: string }>(
        `SELECT role_key FROM player_institution_membership WHERE world_id=$1 AND institution_id=$2 AND character_id=$3 AND status='active' FOR SHARE`,
        [worldId, institutionId, viewerId],
      );
      if (!viewer.rows[0])
        throw new PlayerInstitutionError('not_member', 'no perteneces a la institución', 403);
      this.#requireRole(institution.kind, viewer.rows[0].role_key);
      // READ COMMITTED takes a new snapshot after the viewer's row lock is acquired.
      const rows = await client.query<MemberRow>(
        `SELECT m.character_id,c.name,i.kind,m.role_key,m.status,m.version,m.joined_at,m.updated_at
        FROM player_institution_membership m JOIN character c ON c.character_id=m.character_id AND c.world_id=m.world_id
        JOIN player_institution i ON i.world_id=m.world_id AND i.institution_id=m.institution_id
        WHERE m.world_id=$1 AND m.institution_id=$2 AND m.status='active'`,
        [worldId, institutionId],
      );
      const items = rows.rows
        .map(toMember)
        .sort((a, b) => b.rank - a.rank || a.name.localeCompare(b.name));
      await client.query('COMMIT');
      return { items };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {
        discard = true;
      });
      throw error;
    } finally {
      client.release(discard);
    }
  }

  async invite(
    worldId: string,
    actorId: string,
    institutionId: string,
    input: PlayerInstitutionInviteInput,
    idempotencyKey: string,
    clock: number | (() => number),
  ): Promise<PlayerInstitutionInvitationView> {
    assertWorld(worldId);
    assertUuid(actorId, 'character');
    assertUuid(institutionId, 'player_institution');
    assertUuid(input.inviteeCharacterId, 'character');
    assertIdempotencyKey(idempotencyKey);
    if (input.inviteeCharacterId.toLowerCase() === actorId.toLowerCase()) {
      throw new PlayerInstitutionError('cannot_invite_self', 'no puedes invitarte a ti mismo', 409);
    }

    const client = await this.#pool.connect();
    let committed = false;
    let discard = false;
    try {
      await client.query('BEGIN');
      const player_institution = await this.#lockInstitution(client, worldId, institutionId);
      if (player_institution.status !== 'active') {
        throw new PlayerInstitutionError(
          'institution_archived',
          'la institución está archivada',
          409,
        );
      }
      const actorRole = await this.#requireMembership(
        client,
        worldId,
        institutionId,
        actorId,
        player_institution.kind,
      );
      const targetRole = this.#requireRole(player_institution.kind, input.roleKey);
      if (!canInviteWithInstitutionRole(actorRole, targetRole)) {
        throw new PlayerInstitutionError('forbidden', 'tu rol no permite invitar con ese rol', 403);
      }
      await this.#assertCharacter(client, worldId, input.inviteeCharacterId);

      const receipt = await claim<PlayerInstitutionInvitationView>(
        client,
        worldId,
        actorId,
        'invite',
        idempotencyKey,
        [institutionId, input.inviteeCharacterId, input.roleKey],
      );
      if (receipt.prior !== undefined) {
        await client.query('COMMIT');
        committed = true;
        return receipt.prior;
      }

      const pending = await client.query<InvitationRow>(
        `${SELECT_INVITATION}
           AND inv.institution_id = $2
           AND inv.invitee_character_id = $3::uuid
           AND inv.status = 'pending'
           FOR UPDATE OF inv`,
        [worldId, institutionId, input.inviteeCharacterId],
      );
      const nowMs = typeof clock === 'function' ? clock() : clock;
      const current = pending.rows[0];
      const transitionAt = (
        await client.query<{ at: string }>(
          `SELECT GREATEST(clock_timestamp(),$4::timestamptz, ${renewalFloor('$3::uuid')}, (SELECT max(responded_at) + interval '1 microsecond' FROM player_institution_invitation WHERE world_id=$1 AND institution_id=$3 AND invitee_character_id=$5::uuid), (SELECT created_at + interval '1 microsecond' FROM player_institution_invitation WHERE world_id=$1 AND invitation_id=$2))::text AS at`,
          [
            worldId,
            current?.invitation_id ?? null,
            player_institution.institution_id,
            new Date(nowMs),
            input.inviteeCharacterId,
          ],
        )
      ).rows[0]!.at;
      let replacedInvitationId: string | undefined;
      const expiresAt = new Date(invitationExpiresAt(nowMs));
      if (current !== undefined) {
        if (isInvitationExpired(current.expires_at.getTime(), nowMs)) {
          await client.query(
            `UPDATE player_institution_invitation
                SET status = 'expired', responded_at = $3
              WHERE world_id = $1 AND invitation_id = $2`,
            [worldId, current.invitation_id, transitionAt],
          );
        } else if (current.role_key !== input.roleKey) {
          if (
            !canInviteWithInstitutionRole(
              actorRole,
              this.#requireRole(player_institution.kind, current.role_key),
            )
          ) {
            throw new PlayerInstitutionError(
              'forbidden',
              'no puedes reemplazar una oferta de ese rango',
              403,
            );
          }
          replacedInvitationId = current.invitation_id;
          // Consent is bound to the role shown for this invitation ID.
          await client.query(
            `UPDATE player_institution_invitation SET status = 'revoked', responded_at = $3
              WHERE world_id = $1 AND invitation_id = $2`,
            [worldId, current.invitation_id, transitionAt],
          );
        } else {
          await client.query(
            `UPDATE player_institution_invitation
                SET expires_at = GREATEST(expires_at, $3), renewed_by=$4
              WHERE world_id = $1 AND invitation_id = $2`,
            [worldId, current.invitation_id, expiresAt, actorId],
          );
          const updated = await this.#selectInvitation(
            client,
            worldId,
            current.invitation_id,
            nowMs,
          );
          await client.query(
            'UPDATE player_institution SET updated_at=$3, version=version+1 WHERE world_id=$1 AND institution_id=$2',
            [worldId, player_institution.institution_id, transitionAt],
          );
          await receipt.save(updated);
          await insertAudit(
            client,
            {
              worldId,
              actorId,
              actorKind: 'player',
              action: 'player_institution.invite.update',
              subject: player_institution.institution_id,
              details: { invitationId: current.invitation_id, roleKey: input.roleKey },
              correlationId: idempotencyKey,
            },
            transitionAt,
          );
          await client.query('COMMIT');
          committed = true;
          return updated;
        }
      }

      if (Date.parse(transitionAt) >= expiresAt.getTime())
        throw new PlayerInstitutionError(
          'invitation_clock_skew',
          'la emisión no precede al vencimiento',
          503,
        );
      await client.query(
        'UPDATE player_institution SET updated_at=$3,version=version+1 WHERE world_id=$1 AND institution_id=$2',
        [worldId, player_institution.institution_id, transitionAt],
      );
      const invitationId = randomUUID();
      await client.query(
        `INSERT INTO player_institution_invitation
           (invitation_id, world_id, institution_id, invitee_character_id,
            invited_by_character_id, role_key, status, idempotency_key, expires_at, created_at)
         VALUES ($1, $2, $3, $4::uuid, $5::uuid, $6, 'pending', $7, $8, $9)`,
        [
          invitationId,
          worldId,
          institutionId,
          input.inviteeCharacterId,
          actorId,
          input.roleKey,
          idempotencyKey,
          expiresAt,
          transitionAt,
        ],
      );
      await insertAudit(
        client,
        {
          worldId,
          actorId,
          actorKind: 'player',
          action: 'player_institution.invite',
          subject: institutionId,
          details: {
            invitationId,
            inviteeCharacterId: input.inviteeCharacterId,
            roleKey: input.roleKey,
            ...(replacedInvitationId === undefined ? {} : { replacedInvitationId }),
          },
          correlationId: idempotencyKey,
        },
        transitionAt,
      );
      const created = await this.#selectInvitation(client, worldId, invitationId, nowMs);
      await receipt.save(created);
      await client.query('COMMIT');
      committed = true;
      return created;
    } catch (error) {
      if (!committed)
        await client.query('ROLLBACK').catch(() => {
          discard = true;
        });
      throw this.#mapRuleError(error);
    } finally {
      client.release(discard);
    }
  }

  async listInvitations(
    worldId: string,
    characterId: string,
    nowMs: number,
  ): Promise<{ items: PlayerInstitutionInvitationView[] }> {
    assertWorld(worldId);
    assertUuid(characterId, 'character');
    const rows = await this.#pool.query<InvitationRow>(
      `${SELECT_INVITATION}
         AND inv.invitee_character_id = $2::uuid
         AND inv.status = 'pending'
        ORDER BY inv.created_at DESC, inv.invitation_id`,
      [worldId, characterId],
    );
    return { items: rows.rows.map((row) => toInvitation(row, nowMs)) };
  }

  async respondInvitation(
    worldId: string,
    characterId: string,
    invitationId: string,
    action: 'accept' | 'decline',
    clock: number | (() => number),
    idempotencyKey: string,
  ): Promise<PlayerInstitutionRespondResult> {
    assertWorld(worldId);
    assertUuid(characterId, 'character');
    assertUuid(invitationId, 'invitation');

    const client = await this.#pool.connect();
    let committed = false;
    let discard = false;
    try {
      await client.query('BEGIN');
      const parent = await client.query<{ institution_id: string }>(
        `SELECT institution_id FROM player_institution_invitation WHERE world_id=$1 AND invitation_id=$2 AND invitee_character_id=$3`,
        [worldId, invitationId, characterId],
      );
      if (!parent.rows[0])
        throw new PlayerInstitutionError('invitation_not_found', 'la invitación no existe', 404);
      await this.#lockInstitution(client, worldId, parent.rows[0].institution_id);
      await client.query(
        'SELECT 1 FROM character WHERE world_id=$1 AND character_id=$2 FOR NO KEY UPDATE',
        [worldId, characterId],
      );
      const locked = await client.query<InvitationLockRow>(
        `SELECT inv.invitation_id, inv.world_id, inv.institution_id,
                i.name AS institution_name, i.kind AS institution_kind,
                i.status AS institution_status,
                inv.invitee_character_id, inv.invited_by_character_id,
                c.name AS invited_by_name, inv.role_key, inv.status,
                inv.expires_at, inv.created_at
           FROM player_institution_invitation inv
           JOIN player_institution i
             ON i.world_id = inv.world_id AND i.institution_id = inv.institution_id
           JOIN character c
             ON c.character_id = inv.invited_by_character_id
          WHERE inv.world_id = $1 AND inv.invitation_id = $2
            AND inv.invitee_character_id = $3::uuid
          FOR UPDATE OF inv`,
        [worldId, invitationId, characterId],
      );
      const invitation = locked.rows[0];
      if (invitation === undefined) {
        throw new PlayerInstitutionError('invitation_not_found', 'la invitación no existe', 404);
      }

      const receipt = await claim<PlayerInstitutionRespondResult | { error: 'invitation_expired' }>(
        client,
        worldId,
        characterId,
        action,
        idempotencyKey,
        [invitationId],
      );
      if (receipt.prior !== undefined) {
        if ('error' in receipt.prior)
          throw new PlayerInstitutionError('invitation_expired', 'la invitación venció', 410);
        if (action === 'accept')
          await this.#requireMembership(
            client,
            worldId,
            invitation.institution_id,
            characterId,
            invitation.institution_kind,
          );
        await client.query('COMMIT');
        committed = true;
        return { ...receipt.prior, replayed: true };
      }

      if (invitation.status === 'expired')
        throw new PlayerInstitutionError('invitation_expired', 'la invitación venció', 410);
      if (invitation.status !== 'pending') {
        throw new PlayerInstitutionError(
          'invitation_not_pending',
          'la invitación ya no está pendiente',
          409,
        );
      }
      const nowMs = typeof clock === 'function' ? clock() : clock;
      const expired = isInvitationExpired(invitation.expires_at.getTime(), nowMs);
      const transitionAt =
        expired || action === 'decline'
          ? (
              await client.query<{ at: string }>(
                `SELECT GREATEST(clock_timestamp(),$3::timestamptz, created_at + interval '1 microsecond',${renewalFloor('player_institution_invitation.institution_id')})::text AS at FROM player_institution_invitation WHERE world_id=$1 AND invitation_id=$2`,
                [worldId, invitationId, new Date(nowMs)],
              )
            ).rows[0]!.at
          : undefined;
      if (expired) {
        await client.query(
          `UPDATE player_institution_invitation
              SET status = 'expired', responded_at = $3
            WHERE world_id = $1 AND invitation_id = $2`,
          [worldId, invitationId, transitionAt],
        );
        await insertAudit(
          client,
          {
            worldId,
            actorId: characterId,
            actorKind: 'player',
            action: 'player_institution.invitation.expire',
            subject: invitation.institution_id,
            details: { invitationId },
          },
          transitionAt,
        );
        await receipt.save({ error: 'invitation_expired' });
        await client.query('COMMIT');
        committed = true;
        throw new PlayerInstitutionError('invitation_expired', 'la invitación venció', 410);
      }

      if (action === 'decline') {
        await client.query(
          `UPDATE player_institution_invitation
              SET status = 'declined', responded_at = $3
            WHERE world_id = $1 AND invitation_id = $2`,
          [worldId, invitationId, transitionAt],
        );
        await insertAudit(
          client,
          {
            worldId,
            actorId: characterId,
            actorKind: 'player',
            action: 'player_institution.invitation.decline',
            subject: invitation.institution_id,
            details: { invitationId },
          },
          transitionAt,
        );
        const declined = await this.#selectInvitation(client, worldId, invitationId, nowMs);
        await receipt.save({ invitation: declined, membership: null, replayed: false });
        await client.query('COMMIT');
        committed = true;
        return { invitation: declined, membership: null, replayed: false };
      }

      if (invitation.institution_status !== 'active') {
        throw new PlayerInstitutionError(
          'institution_archived',
          'la institución está archivada',
          409,
        );
      }
      const role = this.#requireRole(invitation.institution_kind, invitation.role_key);
      const existingMembership = await this.#memberOrNull(
        client,
        worldId,
        invitation.institution_id,
        characterId,
      );
      if (existingMembership && existingMembership.roleKey !== role.key) {
        throw new PlayerInstitutionError(
          'membership_role_conflict',
          'La oferta no coincide con el rol activo',
          409,
        );
      }
      const acceptedTime = await client.query<{ at: string }>(
        `SELECT GREATEST(clock_timestamp(),$3::timestamptz, i.created_at + interval '1 microsecond', m.updated_at + interval '1 microsecond', ${renewalFloor('i.institution_id')})::text AS at
           FROM player_institution_invitation i LEFT JOIN player_institution_membership m
             ON (m.world_id,m.institution_id,m.character_id)=(i.world_id,i.institution_id,i.invitee_character_id)
          WHERE i.world_id=$1 AND i.invitation_id=$2`,
        [worldId, invitationId, new Date(nowMs)],
      );
      const acceptedAt = acceptedTime.rows[0]!.at;
      if (existingMembership === null) {
        const memberships = await client.query<{ n: number }>(
          `SELECT count(*)::int AS n
             FROM player_institution_membership
            WHERE world_id = $1 AND character_id = $2::uuid AND status = 'active'`,
          [worldId, characterId],
        );
        if (Number(memberships.rows[0]?.n ?? 0) >= MAX_INSTITUTIONS_PER_CHARACTER) {
          throw new PlayerInstitutionError(
            'membership_limit',
            `no puedes pertenecer a más de ${MAX_INSTITUTIONS_PER_CHARACTER} instituciones`,
            409,
          );
        }
        const members = await client.query<{ n: number }>(
          `SELECT count(*)::int AS n
             FROM player_institution_membership
            WHERE world_id = $1 AND institution_id = $2 AND status = 'active'`,
          [worldId, invitation.institution_id],
        );
        if (Number(members.rows[0]?.n ?? 0) >= MAX_MEMBERS_PER_INSTITUTION) {
          throw new PlayerInstitutionError(
            'member_limit',
            `la institución alcanzó ${MAX_MEMBERS_PER_INSTITUTION} miembros`,
            409,
          );
        }
        await client.query(
          `INSERT INTO player_institution_membership
             (world_id, institution_id, character_id, role_key, status, joined_at, updated_at)
           VALUES ($1, $2, $3::uuid, $4, 'active', $5, $5)
           ON CONFLICT (world_id, institution_id, character_id) DO UPDATE
             SET role_key = EXCLUDED.role_key,
                 status = 'active',
                 joined_at = EXCLUDED.joined_at,
                 updated_at = EXCLUDED.updated_at,
                 version = player_institution_membership.version + 1`,
          [worldId, invitation.institution_id, characterId, role.key, acceptedAt],
        );
      }
      await client.query(
        `UPDATE player_institution_invitation
            SET status = 'accepted', responded_at = $3
          WHERE world_id = $1 AND invitation_id = $2`,
        [worldId, invitationId, acceptedAt],
      );
      await insertAudit(
        client,
        {
          worldId,
          actorId: characterId,
          actorKind: 'player',
          action: 'player_institution.invitation.accept',
          subject: invitation.institution_id,
          details: { invitationId, roleKey: role.key },
        },
        acceptedAt,
      );
      const membership = await this.#memberOrNull(
        client,
        worldId,
        invitation.institution_id,
        characterId,
      );
      const accepted = await this.#selectInvitation(client, worldId, invitationId, nowMs);
      await receipt.save({ invitation: accepted, membership, replayed: false });
      await client.query('COMMIT');
      committed = true;
      return { invitation: accepted, membership, replayed: false };
    } catch (error) {
      if (!committed)
        await client.query('ROLLBACK').catch(() => {
          discard = true;
        });
      throw this.#mapRuleError(error);
    } finally {
      client.release(discard);
    }
  }

  async changeRole(
    worldId: string,
    actorId: string,
    institutionId: string,
    targetId: string,
    roleKey: string,
    idempotencyKey: string,
    expectedVersion?: number,
  ): Promise<PlayerInstitutionMemberView> {
    assertWorld(worldId);
    assertUuid(actorId, 'character');
    assertUuid(institutionId, 'player_institution');
    assertUuid(targetId, 'character');

    const client = await this.#pool.connect();
    let committed = false;
    let discard = false;
    try {
      await client.query('BEGIN');
      const player_institution = await this.#lockInstitution(client, worldId, institutionId);
      if (player_institution.status !== 'active') {
        throw new PlayerInstitutionError(
          'institution_archived',
          'la institución está archivada',
          409,
        );
      }
      const actorRole = await this.#requireMembership(
        client,
        worldId,
        institutionId,
        actorId,
        player_institution.kind,
      );
      if (targetId.toLowerCase() === player_institution.owner_character_id) {
        throw new PlayerInstitutionError(
          'owner_immutable',
          'el rol del fundador no se puede cambiar',
          409,
        );
      }
      const target = await this.#membershipRow(client, worldId, institutionId, targetId);
      if (target === null) {
        throw new PlayerInstitutionError('member_not_found', 'el miembro no existe', 404);
      }
      const targetRole = this.#requireRole(player_institution.kind, target.role_key);
      if (!canManageInstitutionMember(actorRole, targetRole)) {
        throw new PlayerInstitutionError('forbidden', 'no puedes gestionar ese miembro', 403);
      }
      const nextRole = this.#requireRole(player_institution.kind, roleKey);
      if (!canAssignInstitutionRole(actorRole, nextRole)) {
        throw new PlayerInstitutionError('forbidden', 'no puedes asignar ese rol', 403);
      }
      const receipt = await claim<PlayerInstitutionMemberView>(
        client,
        worldId,
        actorId,
        'changeRole',
        idempotencyKey,
        expectedVersion === undefined
          ? [institutionId, targetId, roleKey]
          : [institutionId, targetId, roleKey, expectedVersion],
      );
      if (receipt.prior !== undefined) {
        await client.query('COMMIT');
        committed = true;
        return receipt.prior;
      }

      if (target.status !== 'active') {
        throw new PlayerInstitutionError('member_not_found', 'el miembro no existe', 404);
      }
      if (expectedVersion !== undefined && Number(target.version) !== expectedVersion)
        throw new PlayerInstitutionError(
          'membership_changed',
          'La membresía cambió, actualiza el padrón',
          409,
        );
      const transition = await client.query<{ at: string }>(
        `UPDATE player_institution_membership
            SET role_key = $4, updated_at = GREATEST(updated_at + interval '1 microsecond',clock_timestamp(),${renewalFloor('$2::uuid')}), version = version + 1
          WHERE world_id = $1 AND institution_id = $2 AND character_id = $3::uuid RETURNING updated_at::text AS at`,
        [worldId, institutionId, targetId, nextRole.key],
      );
      await insertAudit(
        client,
        {
          worldId,
          actorId,
          actorKind: 'player',
          action: 'player_institution.member.role',
          subject: institutionId,
          details: { targetId, fromRole: target.role_key, toRole: nextRole.key },
        },
        transition.rows[0]!.at,
      );
      const member = await this.#memberOrThrow(client, worldId, institutionId, targetId);
      await receipt.save(member);
      await client.query('COMMIT');
      committed = true;
      return member;
    } catch (error) {
      if (!committed)
        await client.query('ROLLBACK').catch(() => {
          discard = true;
        });
      throw this.#mapRuleError(error);
    } finally {
      client.release(discard);
    }
  }

  async removeMember(
    worldId: string,
    actorId: string,
    institutionId: string,
    targetId: string,
    idempotencyKey: string,
    clock: number | (() => number) = Date.now,
    expectedVersion?: number,
  ): Promise<{ removed: boolean }> {
    assertWorld(worldId);
    assertUuid(actorId, 'character');
    assertUuid(institutionId, 'player_institution');
    assertUuid(targetId, 'character');

    const client = await this.#pool.connect();
    let committed = false;
    let discard = false;
    try {
      await client.query('BEGIN');
      const player_institution = await this.#lockInstitution(client, worldId, institutionId);
      const actorRole = await this.#requireMembership(
        client,
        worldId,
        institutionId,
        actorId,
        player_institution.kind,
      );
      if (targetId.toLowerCase() === player_institution.owner_character_id) {
        throw new PlayerInstitutionError('owner_immutable', 'no se puede remover al fundador', 409);
      }
      const target = await this.#membershipRow(client, worldId, institutionId, targetId);
      if (target === null) {
        throw new PlayerInstitutionError('member_not_found', 'el miembro no existe', 404);
      }
      const targetRole = this.#requireRole(player_institution.kind, target.role_key);
      if (!canManageInstitutionMember(actorRole, targetRole)) {
        throw new PlayerInstitutionError('forbidden', 'no puedes remover ese miembro', 403);
      }
      const receipt = await claim<{ removed: boolean }>(
        client,
        worldId,
        actorId,
        'removeMember',
        idempotencyKey,
        expectedVersion === undefined
          ? [institutionId, targetId]
          : [institutionId, targetId, expectedVersion],
      );
      if (receipt.prior !== undefined) {
        await client.query('COMMIT');
        committed = true;
        return receipt.prior;
      }

      if (expectedVersion !== undefined && Number(target.version) !== expectedVersion)
        throw new PlayerInstitutionError(
          'membership_changed',
          'La membresía cambió, actualiza el padrón',
          409,
        );
      if (target.status !== 'active')
        throw new PlayerInstitutionError('member_not_found', 'el miembro no existe', 404);
      // The institution lock also serializes invitation issuance/replacement.
      const offers = await client.query<Pick<InvitationRow, 'role_key' | 'expires_at'>>(
        `SELECT role_key, expires_at FROM player_institution_invitation
           WHERE world_id=$1 AND institution_id=$2 AND invitee_character_id=$3::uuid
             AND status='pending' FOR UPDATE`,
        [worldId, institutionId, targetId],
      );
      const nowMs = typeof clock === 'function' ? clock() : clock;
      for (const offer of offers.rows) {
        if (
          !isInvitationExpired(offer.expires_at.getTime(), nowMs) &&
          !canInviteWithInstitutionRole(
            actorRole,
            this.#requireRole(player_institution.kind, offer.role_key),
          )
        ) {
          throw new PlayerInstitutionError(
            'forbidden',
            'no puedes revocar una oferta de ese rango',
            403,
          );
        }
      }
      const transition = await client.query<{ at: string }>(
        `UPDATE player_institution_membership
            SET status = 'removed', updated_at = GREATEST(updated_at + interval '1 microsecond',clock_timestamp(),$4::timestamptz,
              ${renewalFloor('$2::uuid')}, (SELECT max(created_at) + interval '1 microsecond' FROM player_institution_invitation WHERE world_id=$1 AND institution_id=$2 AND invitee_character_id=$3 AND status='pending')), version = version + 1
          WHERE world_id = $1 AND institution_id = $2 AND character_id = $3::uuid RETURNING updated_at::text AS at`,
        [worldId, institutionId, targetId, new Date(nowMs)],
      );
      // Under the same institution lock, invalidate offers made before removal.
      const invalidated = await client.query<{ invitation_id: string; status: string }>(
        `UPDATE player_institution_invitation SET status = CASE WHEN expires_at <= $4 THEN 'expired' ELSE 'revoked' END, responded_at = $5
          WHERE world_id = $1 AND institution_id = $2 AND invitee_character_id = $3::uuid
            AND status = 'pending' RETURNING invitation_id, status`,
        [worldId, institutionId, targetId, new Date(nowMs), transition.rows[0]!.at],
      );
      await insertAudit(
        client,
        {
          worldId,
          actorId,
          actorKind: 'player',
          action: 'player_institution.member.remove',
          subject: institutionId,
          details: {
            targetId,
            roleKey: target.role_key,
            revokedInvitations: invalidated.rows
              .filter((row) => row.status === 'revoked')
              .map((row) => row.invitation_id),
            expiredInvitations: invalidated.rows
              .filter((row) => row.status === 'expired')
              .map((row) => row.invitation_id),
          },
        },
        transition.rows[0]!.at,
      );
      await receipt.save({ removed: true });
      await client.query('COMMIT');
      committed = true;
      return { removed: true };
    } catch (error) {
      if (!committed)
        await client.query('ROLLBACK').catch(() => {
          discard = true;
        });
      throw this.#mapRuleError(error);
    } finally {
      client.release(discard);
    }
  }

  async leave(
    worldId: string,
    characterId: string,
    institutionId: string,
    idempotencyKey: string,
    expectedVersion?: number,
  ): Promise<{ left: boolean }> {
    assertWorld(worldId);
    assertUuid(characterId, 'character');
    assertUuid(institutionId, 'player_institution');

    const client = await this.#pool.connect();
    let committed = false;
    let discard = false;
    try {
      await client.query('BEGIN');
      const player_institution = await this.#lockInstitution(client, worldId, institutionId);
      const membership = await this.#membershipRow(client, worldId, institutionId, characterId);
      if (membership === null) {
        throw new PlayerInstitutionError('not_member', 'no perteneces a la institución', 403);
      }
      if (characterId.toLowerCase() === player_institution.owner_character_id) {
        throw new PlayerInstitutionError(
          'owner_cannot_leave',
          'el fundador no puede salir; puede archivar la institución',
          409,
        );
      }
      const receipt = await claim<{ left: boolean }>(
        client,
        worldId,
        characterId,
        'leave',
        idempotencyKey,
        expectedVersion === undefined ? [institutionId] : [institutionId, expectedVersion],
      );
      if (receipt.prior !== undefined) {
        await client.query('COMMIT');
        committed = true;
        return receipt.prior;
      }

      if (membership.status !== 'active')
        throw new PlayerInstitutionError('not_member', 'no perteneces a la institución', 403);
      if (expectedVersion !== undefined && Number(membership.version) !== expectedVersion)
        throw new PlayerInstitutionError(
          'membership_changed',
          'La membresía cambió, actualiza el padrón',
          409,
        );
      const transition = await client.query<{ at: string }>(
        `UPDATE player_institution_membership
            SET status = 'removed', updated_at = GREATEST(updated_at + interval '1 microsecond',clock_timestamp(),${renewalFloor('$2::uuid')}), version = version + 1
          WHERE world_id = $1 AND institution_id = $2 AND character_id = $3::uuid RETURNING updated_at::text AS at`,
        [worldId, institutionId, characterId],
      );
      await insertAudit(
        client,
        {
          worldId,
          actorId: characterId,
          actorKind: 'player',
          action: 'player_institution.leave',
          subject: institutionId,
          details: { roleKey: membership.role_key },
        },
        transition.rows[0]!.at,
      );
      await receipt.save({ left: true });
      await client.query('COMMIT');
      committed = true;
      return { left: true };
    } catch (error) {
      if (!committed)
        await client.query('ROLLBACK').catch(() => {
          discard = true;
        });
      throw this.#mapRuleError(error);
    } finally {
      client.release(discard);
    }
  }

  async archive(
    worldId: string,
    actorId: string,
    institutionId: string,
    idempotencyKey: string,
    clock: number | (() => number) = Date.now,
  ): Promise<PlayerInstitutionView> {
    assertWorld(worldId);
    assertUuid(actorId, 'character');
    assertUuid(institutionId, 'player_institution');

    const client = await this.#pool.connect();
    let committed = false;
    let discard = false;
    try {
      await client.query('BEGIN');
      const player_institution = await this.#lockInstitution(client, worldId, institutionId);
      const actorRole =
        player_institution.status === 'archived' &&
        player_institution.owner_character_id === actorId.toLowerCase()
          ? topInstitutionRole(player_institution.kind)
          : await this.#requireMembership(
              client,
              worldId,
              institutionId,
              actorId,
              player_institution.kind,
            );
      if (!roleHasPermission(actorRole, 'archive_institution')) {
        throw new PlayerInstitutionError('forbidden', 'solo el fundador puede archivar', 403);
      }
      const receipt = await claim<PlayerInstitutionView>(
        client,
        worldId,
        actorId,
        'archive',
        idempotencyKey,
        [institutionId],
      );
      if (receipt.prior !== undefined) {
        await client.query('COMMIT');
        committed = true;
        return receipt.prior;
      }

      if (player_institution.status === 'archived')
        throw new PlayerInstitutionError('institution_archived', 'institución archivada', 409);
      const sampledAt = new Date(typeof clock === 'function' ? clock() : clock);
      const transition = await client.query<{ at: string }>(
        `UPDATE player_institution
            SET status = 'archived', updated_at = GREATEST(updated_at,$3::timestamptz,
              (SELECT max(responded_at) + interval '1 microsecond' FROM player_institution_invitation WHERE world_id=$1 AND institution_id=$2),
              (SELECT max(updated_at) + interval '1 microsecond' FROM player_institution_membership WHERE world_id=$1 AND institution_id=$2 AND status='active'),
              ${renewalFloor('$2::uuid')}, (SELECT max(created_at) + interval '1 microsecond' FROM player_institution_invitation WHERE world_id=$1 AND institution_id=$2 AND status='pending')), version = version + 1
          WHERE world_id = $1 AND institution_id = $2 RETURNING updated_at::text AS at`,
        [worldId, institutionId, sampledAt],
      );
      await client.query(
        `UPDATE player_institution_membership
            SET status = 'removed', updated_at = $3, version = version + 1
          WHERE world_id = $1 AND institution_id = $2 AND status = 'active'`,
        [worldId, institutionId, transition.rows[0]!.at],
      );
      await client.query(
        `UPDATE player_institution_invitation
            SET status = CASE WHEN expires_at <= $4 THEN 'expired' ELSE 'revoked' END, responded_at = $3
          WHERE world_id = $1 AND institution_id = $2 AND status = 'pending'`,
        [worldId, institutionId, transition.rows[0]!.at, sampledAt],
      );
      await insertAudit(
        client,
        {
          worldId,
          actorId,
          actorKind: 'player',
          action: 'player_institution.archive',
          subject: institutionId,
          details: { name: player_institution.name, kind: player_institution.kind },
        },
        transition.rows[0]!.at,
      );
      const archived = await this.#selectInstitution(client, worldId, actorId, institutionId);
      await receipt.save(archived);
      await client.query('COMMIT');
      committed = true;
      return archived;
    } catch (error) {
      if (!committed)
        await client.query('ROLLBACK').catch(() => {
          discard = true;
        });
      throw this.#mapRuleError(error);
    } finally {
      client.release(discard);
    }
  }

  async update(
    worldId: string,
    actorId: string,
    institutionId: string,
    input: PlayerInstitutionUpdateInput,
    idempotencyKey: string,
  ): Promise<PlayerInstitutionView> {
    assertWorld(worldId);
    assertUuid(actorId, 'character');
    assertUuid(institutionId, 'player_institution');
    if (input.name === undefined && input.description === undefined) {
      throw new PlayerInstitutionError('invalid_request', 'no hay cambios que aplicar', 400);
    }

    const client = await this.#pool.connect();
    let committed = false;
    let discard = false;
    try {
      await client.query('BEGIN');
      const player_institution = await this.#lockInstitution(client, worldId, institutionId);
      if (player_institution.status !== 'active') {
        throw new PlayerInstitutionError(
          'institution_archived',
          'la institución está archivada',
          409,
        );
      }
      const actorRole = await this.#requireMembership(
        client,
        worldId,
        institutionId,
        actorId,
        player_institution.kind,
      );
      if (!roleHasPermission(actorRole, 'manage_institution')) {
        throw new PlayerInstitutionError(
          'forbidden',
          'tu rol no permite editar la institución',
          403,
        );
      }
      const receipt = await claim<PlayerInstitutionView>(
        client,
        worldId,
        actorId,
        'update',
        idempotencyKey,
        [
          institutionId,
          input.name ?? null,
          input.description !== undefined,
          input.description ?? null,
        ],
      );
      if (receipt.prior !== undefined) {
        await client.query('COMMIT');
        committed = true;
        return receipt.prior;
      }

      const name =
        input.name === undefined
          ? player_institution.name
          : this.#normalize(() => normalizeInstitutionName(input.name as string));
      const description =
        input.description === undefined
          ? player_institution.description
          : this.#normalize(() => normalizeInstitutionDescription(input.description));
      const change = await client.query<{ occurred_at: string }>(
        `UPDATE player_institution
            SET name = $3, description = $4, updated_at = GREATEST(updated_at + interval '1 microsecond',clock_timestamp()), version = version + 1
          WHERE world_id = $1 AND institution_id = $2 RETURNING updated_at::text AS occurred_at`,
        [worldId, institutionId, name, description],
      );
      await insertAudit(
        client,
        {
          worldId,
          actorId,
          actorKind: 'player',
          action: 'player_institution.update',
          subject: institutionId,
          details: {
            nameChanged: name !== player_institution.name,
            descriptionChanged: description !== player_institution.description,
          },
        },
        change.rows[0]!.occurred_at,
      );
      const updated = await this.#selectInstitution(client, worldId, actorId, institutionId);
      await receipt.save(updated);
      await client.query('COMMIT');
      committed = true;
      return updated;
    } catch (error) {
      if (!committed)
        await client.query('ROLLBACK').catch(() => {
          discard = true;
        });
      throw this.#mapRuleError(error);
    } finally {
      client.release(discard);
    }
  }

  #normalize<T>(fn: () => T): T {
    try {
      return fn();
    } catch (error) {
      if (isInstitutionRuleError(error)) {
        throw new PlayerInstitutionError(error.code, error.message, 400);
      }
      throw error;
    }
  }

  #requireRole(kind: InstitutionKind, key: string): InstitutionRoleDefinition {
    try {
      return requireInstitutionRole(kind, key);
    } catch (error) {
      if (isInstitutionRuleError(error)) {
        throw new PlayerInstitutionError(error.code, error.message, 400);
      }
      throw error;
    }
  }

  #mapRuleError(error: unknown): unknown {
    if (isInstitutionRuleError(error)) {
      return new PlayerInstitutionError(error.code, error.message, 400);
    }
    return error;
  }

  async #selectInstitution(
    db: Queryable,
    worldId: string,
    viewerId: string,
    institutionId: string,
  ): Promise<PlayerInstitutionView> {
    const result = await db.query<InstitutionRow>(
      `${SELECT_INSTITUTION} AND i.institution_id = $3`,
      [worldId, viewerId, institutionId],
    );
    const row = result.rows[0];
    if (row === undefined) {
      throw new PlayerInstitutionError('institution_not_found', 'la institución no existe', 404);
    }
    return toInstitution(row);
  }

  async #institutionOrThrow(
    db: Queryable,
    worldId: string,
    institutionId: string,
  ): Promise<InstitutionLockRow> {
    const result = await db.query<InstitutionLockRow>(
      `SELECT institution_id, world_id, kind, name, slug, description, status,
              owner_character_id, version
         FROM player_institution
        WHERE world_id = $1 AND institution_id = $2`,
      [worldId, institutionId],
    );
    const row = result.rows[0];
    if (row === undefined) {
      throw new PlayerInstitutionError('institution_not_found', 'la institución no existe', 404);
    }
    return row;
  }

  async #lockInstitution(
    client: PoolClient,
    worldId: string,
    institutionId: string,
  ): Promise<InstitutionLockRow> {
    const result = await client.query<InstitutionLockRow>(
      `SELECT institution_id, world_id, kind, name, slug, description, status,
              owner_character_id, version
         FROM player_institution
        WHERE world_id = $1 AND institution_id = $2
        FOR UPDATE`,
      [worldId, institutionId],
    );
    const row = result.rows[0];
    if (row === undefined) {
      throw new PlayerInstitutionError('institution_not_found', 'la institución no existe', 404);
    }
    return row;
  }

  async #assertCharacter(db: Queryable, worldId: string, characterId: string): Promise<void> {
    const result = await db.query(
      `SELECT 1 FROM character WHERE character_id = $1::uuid AND world_id = $2 FOR KEY SHARE`,
      [characterId, worldId],
    );
    if (result.rows.length === 0) {
      throw new PlayerInstitutionError('character_not_found', 'el personaje no existe', 404);
    }
  }

  async #membershipRow(
    db: Queryable,
    worldId: string,
    institutionId: string,
    characterId: string,
  ): Promise<MembershipRow | null> {
    const result = await db.query<MembershipRow>(
      `SELECT role_key, status, version
         FROM player_institution_membership
        WHERE world_id = $1 AND institution_id = $2 AND character_id = $3::uuid`,
      [worldId, institutionId, characterId],
    );
    return result.rows[0] ?? null;
  }

  async #requireMembership(
    db: Queryable,
    worldId: string,
    institutionId: string,
    characterId: string,
    kind: InstitutionKind,
  ): Promise<InstitutionRoleDefinition> {
    const row = await this.#membershipRow(db, worldId, institutionId, characterId);
    if (row === null || row.status !== 'active') {
      throw new PlayerInstitutionError('not_member', 'no perteneces a la institución', 403);
    }
    return this.#requireRole(kind, row.role_key);
  }

  async #memberOrNull(
    db: Queryable,
    worldId: string,
    institutionId: string,
    characterId: string,
  ): Promise<PlayerInstitutionMemberView | null> {
    const result = await db.query<MemberRow>(
      `SELECT m.character_id, c.name, i.kind, m.role_key, m.status, m.version,
              m.joined_at, m.updated_at
         FROM player_institution_membership m
         JOIN character c ON c.character_id = m.character_id
         JOIN player_institution i
           ON i.world_id = m.world_id AND i.institution_id = m.institution_id
        WHERE m.world_id = $1 AND m.institution_id = $2 AND m.character_id = $3::uuid
          AND m.status = 'active'`,
      [worldId, institutionId, characterId],
    );
    const row = result.rows[0];
    return row === undefined ? null : toMember(row);
  }

  async #memberOrThrow(
    db: Queryable,
    worldId: string,
    institutionId: string,
    characterId: string,
  ): Promise<PlayerInstitutionMemberView> {
    const member = await this.#memberOrNull(db, worldId, institutionId, characterId);
    if (member === null) {
      throw new PlayerInstitutionError('member_not_found', 'el miembro no existe', 404);
    }
    return member;
  }

  async #selectInvitation(
    db: Queryable,
    worldId: string,
    invitationId: string,
    nowMs: number,
  ): Promise<PlayerInstitutionInvitationView> {
    const result = await db.query<InvitationRow>(
      `${SELECT_INVITATION} AND inv.invitation_id = $2`,
      [worldId, invitationId],
    );
    const row = result.rows[0];
    if (row === undefined) {
      throw new PlayerInstitutionError('invitation_not_found', 'la invitación no existe', 404);
    }
    return toInvitation(row, nowMs);
  }

  async #availableSlug(
    client: PoolClient,
    worldId: string,
    base: string,
    institutionId: string,
  ): Promise<string> {
    const candidates = Array.from({ length: 50 }, (_, i) => {
      if (!i) return base;
      const suffix = '-' + (i + 1);
      return base.slice(0, 60 - suffix.length) + suffix;
    });
    const available = await client.query<{ slug: string }>(
      `SELECT c.slug FROM unnest($2::text[]) WITH ORDINALITY c(slug,rank)
        WHERE NOT EXISTS (SELECT 1 FROM player_institution i WHERE i.world_id=$1 AND i.slug=c.slug)
        ORDER BY c.rank LIMIT 1`,
      [worldId, candidates],
    );
    if (available.rows[0]) return available.rows[0].slug;
    return `${base.slice(0, 27)}-${institutionId.replaceAll('-', '')}`;
  }
}
