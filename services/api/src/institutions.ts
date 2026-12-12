import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { isInstitutionKind, type InstitutionKind } from '@nemesis/domain';
import {
  PlayerInstitutionError,
  type PlayerInstitutionCreateInput,
  type PlayerInstitutionInvitationView,
  type PlayerInstitutionListOptions,
  type PlayerInstitutionMemberView,
  type PlayerInstitutionRespondResult,
  type PlayerInstitutionUpdateInput,
  type PlayerInstitutionView,
} from '@nemesis/game-store';
import type { PlayerPrincipalResolver } from './identity.js';
import { WORLD_ID_PATTERN, authorizePlayer } from './authorize.js';
import { parseIdempotencyKey } from './idempotency.js';

export interface PlayerInstitutionService {
  create(
    worldId: string,
    actorId: string,
    input: PlayerInstitutionCreateInput,
    idempotencyKey: string,
  ): Promise<PlayerInstitutionView>;
  list(
    worldId: string,
    viewerId: string,
    options: PlayerInstitutionListOptions,
  ): Promise<{ items: PlayerInstitutionView[]; total: number }>;
  listMine(worldId: string, characterId: string): Promise<{ items: PlayerInstitutionView[] }>;
  get(worldId: string, viewerId: string, institutionId: string): Promise<PlayerInstitutionView>;
  listMembers(
    worldId: string,
    viewerId: string,
    institutionId: string,
  ): Promise<{ items: PlayerInstitutionMemberView[] }>;
  invite(
    worldId: string,
    actorId: string,
    institutionId: string,
    input: { inviteeCharacterId: string; roleKey: string },
    idempotencyKey: string,
    nowMs: number | (() => number),
  ): Promise<PlayerInstitutionInvitationView>;
  listInvitations(
    worldId: string,
    characterId: string,
    nowMs: number,
  ): Promise<{ items: PlayerInstitutionInvitationView[] }>;
  respondInvitation(
    worldId: string,
    characterId: string,
    invitationId: string,
    action: 'accept' | 'decline',
    clock: number | (() => number),
    idempotencyKey: string,
  ): Promise<PlayerInstitutionRespondResult>;
  changeRole(
    worldId: string,
    actorId: string,
    institutionId: string,
    targetId: string,
    roleKey: string,
    idempotencyKey: string,
    expectedVersion: number,
  ): Promise<PlayerInstitutionMemberView>;
  removeMember(
    worldId: string,
    actorId: string,
    institutionId: string,
    targetId: string,
    idempotencyKey: string,
    nowMs: number | (() => number),
    expectedVersion: number,
  ): Promise<{ removed: boolean }>;
  leave(
    worldId: string,
    characterId: string,
    institutionId: string,
    idempotencyKey: string,
    expectedVersion?: number,
  ): Promise<{ left: boolean }>;
  archive(
    worldId: string,
    actorId: string,
    institutionId: string,
    idempotencyKey: string,
  ): Promise<PlayerInstitutionView>;
  update(
    worldId: string,
    actorId: string,
    institutionId: string,
    input: PlayerInstitutionUpdateInput,
    idempotencyKey: string,
  ): Promise<PlayerInstitutionView>;
}

export interface PlayerInstitutionRouteOptions {
  readonly service: PlayerInstitutionService;
  readonly principals: PlayerPrincipalResolver;
  /** Reloj del servidor; nunca el del navegador. */
  readonly now?: () => number;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ROLE_PATTERN = /^[a-z][a-z_]{1,31}$/;
const MAX_NAME_INPUT = 80;
const MAX_DESCRIPTION_INPUT = 400;

export interface CreateInstitutionBody {
  readonly kind: InstitutionKind;
  readonly name: string;
  readonly description?: string | null;
}

export interface UpdateInstitutionBody {
  readonly name?: string;
  readonly description?: string | null;
}

export interface InviteInstitutionBody {
  readonly inviteeCharacterId: string;
  readonly roleKey: string;
}

export interface InstitutionListQuery {
  readonly kind?: InstitutionKind;
  readonly query?: string;
  readonly limit: number;
  readonly offset: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(record: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(record).every((key) => allowed.includes(key));
}

export function parseCreateInstitutionBody(body: unknown): CreateInstitutionBody | null {
  if (!isRecord(body) || !hasOnlyKeys(body, ['kind', 'name', 'description'])) return null;
  const kind = body['kind'];
  const name = body['name'];
  const description = body['description'];
  if (!isInstitutionKind(kind)) return null;
  if (typeof name !== 'string' || name.length === 0 || [...name].length > MAX_NAME_INPUT)
    return null;
  if (
    description !== undefined &&
    description !== null &&
    (typeof description !== 'string' || [...description].length > MAX_DESCRIPTION_INPUT)
  ) {
    return null;
  }
  return description === undefined
    ? { kind, name }
    : { kind, name, description: description as string | null };
}

export function parseUpdateInstitutionBody(body: unknown): UpdateInstitutionBody | null {
  if (!isRecord(body) || !hasOnlyKeys(body, ['name', 'description'])) return null;
  const name = body['name'];
  const description = body['description'];
  if (name === undefined && description === undefined) return null;
  if (name !== undefined && (typeof name !== 'string' || [...name].length > MAX_NAME_INPUT))
    return null;
  if (
    description !== undefined &&
    description !== null &&
    (typeof description !== 'string' || [...description].length > MAX_DESCRIPTION_INPUT)
  ) {
    return null;
  }
  const result: { name?: string; description?: string | null } = {};
  if (name !== undefined) result.name = name as string;
  if (description !== undefined) result.description = description as string | null;
  return result;
}

export function parseInviteInstitutionBody(body: unknown): InviteInstitutionBody | null {
  if (!isRecord(body) || !hasOnlyKeys(body, ['inviteeCharacterId', 'roleKey'])) return null;
  const inviteeCharacterId = body['inviteeCharacterId'];
  const roleKey = body['roleKey'];
  if (typeof inviteeCharacterId !== 'string' || !UUID_PATTERN.test(inviteeCharacterId)) return null;
  if (typeof roleKey !== 'string' || !ROLE_PATTERN.test(roleKey)) return null;
  return { inviteeCharacterId, roleKey };
}

export function parseRoleBody(body: unknown): { roleKey: string; expectedVersion: number } | null {
  if (!isRecord(body) || !hasOnlyKeys(body, ['roleKey', 'expectedVersion'])) return null;
  const roleKey = body['roleKey'];
  if (typeof roleKey !== 'string' || !ROLE_PATTERN.test(roleKey)) return null;
  const expectedVersion = body['expectedVersion'];
  if (
    typeof expectedVersion !== 'number' ||
    !Number.isSafeInteger(expectedVersion) ||
    expectedVersion < 1
  )
    return null;
  return { roleKey, expectedVersion };
}

function parseLimit(value: unknown): number | null {
  if (value === undefined) return 50;
  if (typeof value !== 'string' || !/^\d{1,3}$/.test(value)) return null;
  const parsed = Number(value);
  return parsed >= 1 && parsed <= 100 ? parsed : null;
}

function parseOffset(value: unknown): number | null {
  if (value === undefined) return 0;
  if (typeof value !== 'string' || !/^\d{1,5}$/.test(value)) return null;
  const parsed = Number(value);
  return parsed >= 0 && parsed <= 10_000 ? parsed : null;
}

export function parseInstitutionListQuery(query: unknown): InstitutionListQuery | null {
  if (!isRecord(query)) return { limit: 50, offset: 0 };
  const kind = query['kind'];
  const raw = query['q'];
  const text = typeof raw === 'string' ? raw.normalize('NFC').trim().replace(/\s+/g, ' ') : raw;
  const limit = parseLimit(query['limit']);
  const offset = parseOffset(query['offset']);
  if (limit === null || offset === null) return null;
  if (kind !== undefined && !isInstitutionKind(kind)) return null;
  if (text !== undefined && (typeof text !== 'string' || [...text].length > 60)) return null;
  const result: { kind?: InstitutionKind; query?: string; limit: number; offset: number } = {
    limit,
    offset,
  };
  if (kind !== undefined) result.kind = kind;
  if (typeof text === 'string' && text.includes('\0')) return null;
  if (typeof text === 'string' && text.trim() !== '') result.query = text.trim();
  return result;
}

function authFailure(reply: FastifyReply, status: 401 | 403): FastifyReply {
  return reply.code(status).send({ error: status === 401 ? 'unauthenticated' : 'forbidden' });
}

async function authenticate(
  request: FastifyRequest,
  reply: FastifyReply,
  principals: PlayerPrincipalResolver,
  worldId: string,
): Promise<string | null> {
  const auth = await authorizePlayer(request, principals, worldId);
  if (!auth.ok) {
    authFailure(reply, auth.status);
    return null;
  }
  return auth.playerId;
}

function mapError(reply: FastifyReply, error: unknown): FastifyReply {
  if (error instanceof PlayerInstitutionError) {
    return reply.code(error.status).send({ error: error.code });
  }
  throw error;
}

export function registerPlayerInstitutionRoutes(
  app: FastifyInstance,
  options: PlayerInstitutionRouteOptions,
): void {
  const now = options.now ?? (() => Date.now());

  app.get<{ Params: { worldId: string }; Querystring: Record<string, unknown> }>(
    '/worlds/:worldId/player-institutions',
    async (request, reply) => {
      const worldId = request.params.worldId;
      if (!WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const playerId = await authenticate(request, reply, options.principals, worldId);
      if (playerId === null) return reply;
      const query = parseInstitutionListQuery(request.query);
      if (query === null) return reply.code(400).send({ error: 'invalid_request' });
      try {
        return await options.service.list(worldId, playerId, query);
      } catch (error) {
        return mapError(reply, error);
      }
    },
  );

  app.get<{ Params: { worldId: string } }>(
    '/worlds/:worldId/player-institutions/me',
    async (request, reply) => {
      const worldId = request.params.worldId;
      if (!WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const playerId = await authenticate(request, reply, options.principals, worldId);
      if (playerId === null) return reply;
      try {
        return await options.service.listMine(worldId, playerId);
      } catch (error) {
        return mapError(reply, error);
      }
    },
  );

  app.get<{ Params: { worldId: string } }>(
    '/worlds/:worldId/player-institutions/me/invitations',
    async (request, reply) => {
      const worldId = request.params.worldId;
      if (!WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const playerId = await authenticate(request, reply, options.principals, worldId);
      if (playerId === null) return reply;
      try {
        return await options.service.listInvitations(worldId, playerId, now());
      } catch (error) {
        return mapError(reply, error);
      }
    },
  );

  app.post<{ Params: { worldId: string }; Body: unknown }>(
    '/worlds/:worldId/player-institutions',
    async (request, reply) => {
      const worldId = request.params.worldId;
      if (!WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const playerId = await authenticate(request, reply, options.principals, worldId);
      if (playerId === null) return reply;
      const idempotencyKey = parseIdempotencyKey(request.headers['idempotency-key']);
      if (idempotencyKey === null) {
        return reply.code(400).send({ error: 'invalid_idempotency_key' });
      }
      const body = parseCreateInstitutionBody(request.body);
      if (body === null) return reply.code(400).send({ error: 'invalid_request' });
      try {
        const created = await options.service.create(worldId, playerId, body, idempotencyKey);
        return reply.code(201).send(created);
      } catch (error) {
        return mapError(reply, error);
      }
    },
  );

  app.get<{ Params: { worldId: string; institutionId: string } }>(
    '/worlds/:worldId/player-institutions/:institutionId',
    async (request, reply) => {
      const worldId = request.params.worldId;
      if (!WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const playerId = await authenticate(request, reply, options.principals, worldId);
      if (playerId === null) return reply;
      try {
        return await options.service.get(worldId, playerId, request.params.institutionId);
      } catch (error) {
        return mapError(reply, error);
      }
    },
  );

  app.patch<{ Params: { worldId: string; institutionId: string }; Body: unknown }>(
    '/worlds/:worldId/player-institutions/:institutionId',
    async (request, reply) => {
      const worldId = request.params.worldId;
      if (!WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const playerId = await authenticate(request, reply, options.principals, worldId);
      if (playerId === null) return reply;
      const body = parseUpdateInstitutionBody(request.body);
      if (body === null) return reply.code(400).send({ error: 'invalid_request' });
      try {
        const key = parseIdempotencyKey(request.headers['idempotency-key']);
        if (key === null) return reply.code(400).send({ error: 'invalid_idempotency_key' });
        return await options.service.update(
          worldId,
          playerId,
          request.params.institutionId,
          body,
          key,
        );
      } catch (error) {
        return mapError(reply, error);
      }
    },
  );

  app.get<{ Params: { worldId: string; institutionId: string } }>(
    '/worlds/:worldId/player-institutions/:institutionId/members',
    async (request, reply) => {
      const worldId = request.params.worldId;
      if (!WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const playerId = await authenticate(request, reply, options.principals, worldId);
      if (playerId === null) return reply;
      try {
        return await options.service.listMembers(worldId, playerId, request.params.institutionId);
      } catch (error) {
        return mapError(reply, error);
      }
    },
  );

  app.post<{ Params: { worldId: string; institutionId: string }; Body: unknown }>(
    '/worlds/:worldId/player-institutions/:institutionId/invitations',
    async (request, reply) => {
      const worldId = request.params.worldId;
      if (!WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const playerId = await authenticate(request, reply, options.principals, worldId);
      if (playerId === null) return reply;
      const idempotencyKey = parseIdempotencyKey(request.headers['idempotency-key']);
      if (idempotencyKey === null) {
        return reply.code(400).send({ error: 'invalid_idempotency_key' });
      }
      const body = parseInviteInstitutionBody(request.body);
      if (body === null) return reply.code(400).send({ error: 'invalid_request' });
      try {
        const invitation = await options.service.invite(
          worldId,
          playerId,
          request.params.institutionId,
          body,
          idempotencyKey,
          now,
        );
        return reply.code(201).send(invitation);
      } catch (error) {
        return mapError(reply, error);
      }
    },
  );

  app.patch<{
    Params: { worldId: string; institutionId: string; characterId: string };
    Body: unknown;
  }>(
    '/worlds/:worldId/player-institutions/:institutionId/members/:characterId',
    async (request, reply) => {
      const worldId = request.params.worldId;
      if (!WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const playerId = await authenticate(request, reply, options.principals, worldId);
      if (playerId === null) return reply;
      const body = parseRoleBody(request.body);
      if (body === null) return reply.code(400).send({ error: 'invalid_request' });
      try {
        const key = parseIdempotencyKey(request.headers['idempotency-key']);
        if (key === null) return reply.code(400).send({ error: 'invalid_idempotency_key' });
        return await options.service.changeRole(
          worldId,
          playerId,
          request.params.institutionId,
          request.params.characterId,
          body.roleKey,
          key,
          body.expectedVersion,
        );
      } catch (error) {
        return mapError(reply, error);
      }
    },
  );

  app.delete<{ Params: { worldId: string; institutionId: string; characterId: string } }>(
    '/worlds/:worldId/player-institutions/:institutionId/members/:characterId',
    async (request, reply) => {
      const worldId = request.params.worldId;
      if (!WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const playerId = await authenticate(request, reply, options.principals, worldId);
      if (playerId === null) return reply;
      try {
        const key = parseIdempotencyKey(request.headers['idempotency-key']);
        if (key === null) return reply.code(400).send({ error: 'invalid_idempotency_key' });
        const version =
          isRecord(request.body) && hasOnlyKeys(request.body, ['expectedVersion'])
            ? request.body['expectedVersion']
            : undefined;
        if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 1)
          return reply.code(400).send({ error: 'invalid_membership_version' });
        return await options.service.removeMember(
          worldId,
          playerId,
          request.params.institutionId,
          request.params.characterId,
          key,
          now,
          version,
        );
      } catch (error) {
        return mapError(reply, error);
      }
    },
  );

  app.post<{ Params: { worldId: string; institutionId: string } }>(
    '/worlds/:worldId/player-institutions/:institutionId/leave',
    async (request, reply) => {
      const worldId = request.params.worldId;
      if (!WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const playerId = await authenticate(request, reply, options.principals, worldId);
      if (playerId === null) return reply;
      try {
        const key = parseIdempotencyKey(request.headers['idempotency-key']);
        if (key === null) return reply.code(400).send({ error: 'invalid_idempotency_key' });
        if (request.body === undefined)
          return await options.service.leave(worldId, playerId, request.params.institutionId, key);
        const version =
          isRecord(request.body) && hasOnlyKeys(request.body, ['expectedVersion'])
            ? request.body['expectedVersion']
            : undefined;
        if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 1)
          return reply.code(400).send({ error: 'invalid_membership_version' });
        return await options.service.leave(
          worldId,
          playerId,
          request.params.institutionId,
          key,
          version,
        );
      } catch (error) {
        return mapError(reply, error);
      }
    },
  );

  app.post<{ Params: { worldId: string; institutionId: string } }>(
    '/worlds/:worldId/player-institutions/:institutionId/archive',
    async (request, reply) => {
      const worldId = request.params.worldId;
      if (!WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const playerId = await authenticate(request, reply, options.principals, worldId);
      if (playerId === null) return reply;
      try {
        const key = parseIdempotencyKey(request.headers['idempotency-key']);
        if (key === null) return reply.code(400).send({ error: 'invalid_idempotency_key' });
        if (
          request.body !== undefined &&
          !(isRecord(request.body) && hasOnlyKeys(request.body, []))
        )
          return reply.code(400).send({ error: 'invalid_request' });
        return await options.service.archive(worldId, playerId, request.params.institutionId, key);
      } catch (error) {
        return mapError(reply, error);
      }
    },
  );

  app.post<{ Params: { worldId: string; invitationId: string } }>(
    '/worlds/:worldId/player-institutions/me/invitations/:invitationId/accept',
    async (request, reply) => {
      return respond(request, reply, 'accept');
    },
  );

  app.post<{ Params: { worldId: string; invitationId: string } }>(
    '/worlds/:worldId/player-institutions/me/invitations/:invitationId/decline',
    async (request, reply) => {
      return respond(request, reply, 'decline');
    },
  );

  async function respond(
    request: FastifyRequest<{ Params: { worldId: string; invitationId: string } }>,
    reply: FastifyReply,
    action: 'accept' | 'decline',
  ): Promise<unknown> {
    const worldId = request.params.worldId;
    if (!WORLD_ID_PATTERN.test(worldId)) {
      return reply.code(404).send({ error: 'world_not_found' });
    }
    const playerId = await authenticate(request, reply, options.principals, worldId);
    if (playerId === null) return reply;
    try {
      const key = parseIdempotencyKey(request.headers['idempotency-key']);
      if (key === null) return reply.code(400).send({ error: 'invalid_idempotency_key' });
      if (request.body !== undefined && !(isRecord(request.body) && hasOnlyKeys(request.body, [])))
        return reply.code(400).send({ error: 'invalid_request' });
      return await options.service.respondInvitation(
        worldId,
        playerId,
        request.params.invitationId,
        action,
        now,
        key,
      );
    } catch (error) {
      return mapError(reply, error);
    }
  }
}
