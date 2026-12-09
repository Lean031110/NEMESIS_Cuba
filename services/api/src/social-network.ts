import type { FastifyInstance, FastifyRequest } from 'fastify';
import type {
  FriendRequestDirection,
  FriendRequestView,
  PlayerSearchResult,
  ProfileUpdateInput,
  ProfileView,
  PublicProfileView,
  RelationshipKind,
  RelationshipView,
  SocialAdminOverview,
  SocialAuditInput,
  SocialSummary,
  VisitResult,
} from '@nemesis/game-store';
import type { AdminResolver } from './admin.js';
import { GAME_WORLD_ID_PATTERN } from './game.js';
import type { PlayerPrincipalResolver } from './identity.js';
import type { SocialAuditPort } from './social.js';

export interface SocialNetworkService {
  getProfile(worldId: string, characterId: string): Promise<ProfileView>;
  updateProfile(
    worldId: string,
    characterId: string,
    input: ProfileUpdateInput,
    audit?: SocialAuditInput,
  ): Promise<ProfileView>;
  publicProfile(worldId: string, viewerId: string, targetId: string): Promise<PublicProfileView>;
  listFriends(worldId: string, characterId: string): Promise<RelationshipView[]>;
  searchPlayers(
    worldId: string,
    viewerId: string,
    query: string,
    limit?: number,
  ): Promise<PlayerSearchResult[]>;
  sendFriendRequest(
    worldId: string,
    fromId: string,
    toId: string,
    message?: string | null,
    audit?: SocialAuditInput,
  ): Promise<FriendRequestView>;
  listFriendRequests(
    worldId: string,
    characterId: string,
    direction: FriendRequestDirection,
  ): Promise<FriendRequestView[]>;
  respondFriendRequest(
    worldId: string,
    actorId: string,
    requestId: string,
    action: 'accept' | 'reject',
    audit?: SocialAuditInput,
  ): Promise<FriendRequestView>;
  cancelFriendRequest(
    worldId: string,
    actorId: string,
    requestId: string,
    audit?: SocialAuditInput,
  ): Promise<FriendRequestView>;
  visitProfile(
    worldId: string,
    visitorId: string,
    hostId: string,
    nowMs: number,
  ): Promise<VisitResult>;
  socialSummary(worldId: string, characterId: string, nowMs: number): Promise<SocialSummary>;
  socialAdminOverview(worldId: string, nowMs: number): Promise<SocialAdminOverview>;
  removeRelationship(
    worldId: string,
    ownerId: string,
    targetId: string,
    kind: RelationshipKind,
    audit?: SocialAuditInput,
  ): Promise<boolean>;
}

export interface SocialNetworkRouteOptions {
  readonly service: SocialNetworkService;
  readonly principals: PlayerPrincipalResolver;
  readonly admins?: AdminResolver;
  readonly audit?: SocialAuditPort;
  readonly now?: () => number;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const KINDS: readonly RelationshipKind[] = ['friend', 'neighbor', 'blocked'];

type AuthOk = { ok: true; playerId: string };
type AuthFail = { ok: false; status: 401 | 403 };

async function authorize(
  request: FastifyRequest,
  principals: PlayerPrincipalResolver,
  worldId: string,
): Promise<AuthOk | AuthFail> {
  const principal = await principals.resolve(request);
  if (principal === null) return { ok: false, status: 401 };
  if (principal.worldIds !== undefined && !principal.worldIds.includes(worldId)) {
    return { ok: false, status: 403 };
  }
  return { ok: true, playerId: principal.playerId };
}

function authFailure(
  reply: { code: (status: number) => { send: (body: unknown) => unknown } },
  status: 401 | 403,
) {
  return reply.code(status).send({ error: status === 401 ? 'unauthenticated' : 'forbidden' });
}

function errorStatus(code: string): number {
  if (code === 'profile_not_found' || code === 'request_not_found') return 404;
  if (code === 'request_forbidden' || code === 'profile_unavailable') return 403;
  if (
    code === 'already_friends' ||
    code === 'request_reverse_pending' ||
    code === 'request_not_pending' ||
    code === 'relationship_blocked' ||
    code === 'request_limit' ||
    code === 'profile_version_conflict'
  ) {
    return 409;
  }
  return 400;
}

function errorCode(error: unknown): string {
  return error instanceof Error && 'code' in error ? String(error.code) : 'invalid';
}

function parseOptionalText(value: unknown, max: number): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  return trimmed.length <= max ? trimmed : undefined;
}

function parseProfile(body: unknown): ProfileUpdateInput | null {
  if (typeof body !== 'object' || body === null) return null;
  const source = body as Record<string, unknown>;
  const output: Record<string, unknown> = {};
  for (const [field, max] of [
    ['bio', 280],
    ['city', 80],
    ['province', 80],
    ['occupation', 80],
    ['avatarKey', 64],
  ] as const) {
    if (source[field] !== undefined) {
      const value = parseOptionalText(source[field], max);
      if (value === undefined) return null;
      output[field] = value;
    }
  }
  for (const field of [
    'showBio',
    'showCity',
    'showProvince',
    'showOccupation',
    'showAvatar',
  ] as const) {
    if (source[field] !== undefined) {
      if (typeof source[field] !== 'boolean') return null;
      output[field] = source[field];
    }
  }
  if (source['expectedVersion'] !== undefined) {
    if (
      typeof source['expectedVersion'] !== 'number' ||
      !Number.isSafeInteger(source['expectedVersion']) ||
      source['expectedVersion'] < 0
    ) {
      return null;
    }
    output['expectedVersion'] = source['expectedVersion'];
  }
  return output as ProfileUpdateInput;
}

export function registerSocialNetworkRoutes(
  app: FastifyInstance,
  options: SocialNetworkRouteOptions,
): void {
  const now = options.now ?? (() => Date.now());
  const admins = options.admins;
  const searchWindows = new Map<string, number[]>();
  const searchAllowed = (playerId: string): boolean => {
    const at = now();
    const recent = (searchWindows.get(playerId) ?? []).filter((stamp) => at - stamp < 60_000);
    if (recent.length >= 30) {
      searchWindows.set(playerId, recent);
      return false;
    }
    recent.push(at);
    searchWindows.set(playerId, recent);
    if (searchWindows.size > 5_000) {
      for (const [key, stamps] of searchWindows) {
        if (stamps.every((stamp) => at - stamp >= 60_000)) searchWindows.delete(key);
      }
    }
    return true;
  };

  app.get<{ Params: { worldId: string } }>(
    '/worlds/:worldId/players/me/profile',
    async (request, reply) => {
      const { worldId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const auth = await authorize(request, options.principals, worldId);
      if (!auth.ok) return authFailure(reply, auth.status);
      return options.service.getProfile(worldId, auth.playerId);
    },
  );

  app.put<{ Params: { worldId: string }; Body: unknown }>(
    '/worlds/:worldId/players/me/profile',
    async (request, reply) => {
      const { worldId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const auth = await authorize(request, options.principals, worldId);
      if (!auth.ok) return authFailure(reply, auth.status);
      const input = parseProfile(request.body);
      if (input === null) return reply.code(400).send({ error: 'invalid_request' });
      try {
        return await options.service.updateProfile(worldId, auth.playerId, input, {
          actorId: auth.playerId,
          actorKind: 'player',
          action: 'social.profile.update',
          subject: auth.playerId,
          details: { version: (input.expectedVersion ?? 0) + 1 },
        });
      } catch (error) {
        return reply.code(errorStatus(errorCode(error))).send({ error: errorCode(error) });
      }
    },
  );

  app.get<{
    Params: { worldId: string };
    Querystring: { q?: string; limit?: string };
  }>('/worlds/:worldId/players/search', async (request, reply) => {
    const { worldId } = request.params;
    if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
      return reply.code(404).send({ error: 'world_not_found' });
    }
    const auth = await authorize(request, options.principals, worldId);
    if (!auth.ok) return authFailure(reply, auth.status);
    if (!searchAllowed(auth.playerId)) {
      return reply.code(429).send({ error: 'rate_limited' });
    }
    const query = request.query.q?.trim() ?? '';
    if (query.length < 2 || query.length > 40) {
      return reply.code(400).send({ error: 'invalid_request' });
    }
    const limit = request.query.limit === undefined ? 20 : Number(request.query.limit);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 20) {
      return reply.code(400).send({ error: 'invalid_request' });
    }
    try {
      return {
        items: await options.service.searchPlayers(worldId, auth.playerId, query, limit),
      };
    } catch (error) {
      return reply.code(errorStatus(errorCode(error))).send({ error: errorCode(error) });
    }
  });

  app.get<{ Params: { worldId: string; targetId: string } }>(
    '/worlds/:worldId/players/:targetId/profile',
    async (request, reply) => {
      const { worldId, targetId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId) || !UUID_PATTERN.test(targetId)) {
        return reply.code(404).send({ error: 'profile_not_found' });
      }
      const auth = await authorize(request, options.principals, worldId);
      if (!auth.ok) return authFailure(reply, auth.status);
      try {
        return await options.service.publicProfile(worldId, auth.playerId, targetId);
      } catch (error) {
        return reply.code(errorStatus(errorCode(error))).send({ error: errorCode(error) });
      }
    },
  );

  app.get<{ Params: { worldId: string } }>(
    '/worlds/:worldId/players/me/friends',
    async (request, reply) => {
      const { worldId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const auth = await authorize(request, options.principals, worldId);
      if (!auth.ok) return authFailure(reply, auth.status);
      return { items: await options.service.listFriends(worldId, auth.playerId) };
    },
  );

  app.post<{ Params: { worldId: string }; Body: unknown }>(
    '/worlds/:worldId/players/me/friend-requests',
    async (request, reply) => {
      const { worldId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const auth = await authorize(request, options.principals, worldId);
      if (!auth.ok) return authFailure(reply, auth.status);
      const body = request.body as Record<string, unknown> | null;
      const targetId = body?.['targetId'];
      const rawMessage = body?.['message'];
      const message = parseOptionalText(rawMessage, 280);
      if (
        typeof targetId !== 'string' ||
        !UUID_PATTERN.test(targetId) ||
        (rawMessage !== undefined && message === undefined)
      ) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      try {
        const requestView = await options.service.sendFriendRequest(
          worldId,
          auth.playerId,
          targetId,
          message,
          {
            actorId: auth.playerId,
            actorKind: 'player',
            action: 'social.friend_request.send',
            subject: targetId,
          },
        );
        return reply.code(201).send(requestView);
      } catch (error) {
        return reply.code(errorStatus(errorCode(error))).send({ error: errorCode(error) });
      }
    },
  );

  app.get<{ Params: { worldId: string }; Querystring: { direction?: string } }>(
    '/worlds/:worldId/players/me/friend-requests',
    async (request, reply) => {
      const { worldId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const auth = await authorize(request, options.principals, worldId);
      if (!auth.ok) return authFailure(reply, auth.status);
      const direction = request.query.direction ?? 'incoming';
      if (direction !== 'incoming' && direction !== 'outgoing') {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      return { items: await options.service.listFriendRequests(worldId, auth.playerId, direction) };
    },
  );

  for (const action of ['accept', 'reject'] as const) {
    app.post<{ Params: { worldId: string; requestId: string } }>(
      `/worlds/:worldId/players/me/friend-requests/:requestId/${action}`,
      async (request, reply) => {
        const { worldId, requestId } = request.params;
        if (!GAME_WORLD_ID_PATTERN.test(worldId) || !UUID_PATTERN.test(requestId)) {
          return reply.code(404).send({ error: 'request_not_found' });
        }
        const auth = await authorize(request, options.principals, worldId);
        if (!auth.ok) return authFailure(reply, auth.status);
        try {
          return await options.service.respondFriendRequest(
            worldId,
            auth.playerId,
            requestId,
            action,
            {
              actorId: auth.playerId,
              actorKind: 'player',
              action: `social.friend_request.${action}`,
              subject: requestId,
            },
          );
        } catch (error) {
          return reply.code(errorStatus(errorCode(error))).send({ error: errorCode(error) });
        }
      },
    );
  }

  app.post<{ Params: { worldId: string; requestId: string } }>(
    '/worlds/:worldId/players/me/friend-requests/:requestId/cancel',
    async (request, reply) => {
      const { worldId, requestId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId) || !UUID_PATTERN.test(requestId)) {
        return reply.code(404).send({ error: 'request_not_found' });
      }
      const auth = await authorize(request, options.principals, worldId);
      if (!auth.ok) return authFailure(reply, auth.status);
      try {
        return await options.service.cancelFriendRequest(worldId, auth.playerId, requestId, {
          actorId: auth.playerId,
          actorKind: 'player',
          action: 'social.friend_request.cancel',
          subject: requestId,
        });
      } catch (error) {
        return reply.code(errorStatus(errorCode(error))).send({ error: errorCode(error) });
      }
    },
  );

  app.post<{ Params: { worldId: string; targetId: string } }>(
    '/worlds/:worldId/players/:targetId/visit',
    async (request, reply) => {
      const { worldId, targetId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId) || !UUID_PATTERN.test(targetId)) {
        return reply.code(404).send({ error: 'profile_not_found' });
      }
      const auth = await authorize(request, options.principals, worldId);
      if (!auth.ok) return authFailure(reply, auth.status);
      try {
        return await options.service.visitProfile(worldId, auth.playerId, targetId, now());
      } catch (error) {
        return reply.code(errorStatus(errorCode(error))).send({ error: errorCode(error) });
      }
    },
  );

  app.get<{ Params: { worldId: string } }>(
    '/worlds/:worldId/players/me/social-summary',
    async (request, reply) => {
      const { worldId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const auth = await authorize(request, options.principals, worldId);
      if (!auth.ok) return authFailure(reply, auth.status);
      return options.service.socialSummary(worldId, auth.playerId, now());
    },
  );

  app.get<{ Params: { worldId: string } }>(
    '/worlds/:worldId/admin/social/overview',
    async (request, reply) => {
      const { worldId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const admin = await admins?.resolve(request);
      if (admin === null || admin === undefined)
        return reply.code(403).send({ error: 'forbidden' });
      return options.service.socialAdminOverview(worldId, now());
    },
  );

  app.get<{ Params: { worldId: string; targetId: string } }>(
    '/worlds/:worldId/admin/players/:targetId/social',
    async (request, reply) => {
      const { worldId, targetId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId) || !UUID_PATTERN.test(targetId)) {
        return reply.code(404).send({ error: 'profile_not_found' });
      }
      const admin = await admins?.resolve(request);
      if (admin === null || admin === undefined)
        return reply.code(403).send({ error: 'forbidden' });
      try {
        const [profile, relationships, incoming, outgoing, summary] = await Promise.all([
          options.service.getProfile(worldId, targetId),
          options.service.listFriends(worldId, targetId),
          options.service.listFriendRequests(worldId, targetId, 'incoming'),
          options.service.listFriendRequests(worldId, targetId, 'outgoing'),
          options.service.socialSummary(worldId, targetId, now()),
        ]);
        return { profile, friends: relationships, incoming, outgoing, summary };
      } catch (error) {
        return reply.code(errorStatus(errorCode(error))).send({ error: errorCode(error) });
      }
    },
  );

  app.delete<{
    Params: { worldId: string; ownerId: string; targetId: string; kind: string };
  }>(
    '/worlds/:worldId/admin/social/relationships/:ownerId/:targetId/:kind',
    async (request, reply) => {
      const { worldId, ownerId, targetId, kind } = request.params;
      if (
        !GAME_WORLD_ID_PATTERN.test(worldId) ||
        !UUID_PATTERN.test(ownerId) ||
        !UUID_PATTERN.test(targetId) ||
        !KINDS.includes(kind as RelationshipKind)
      ) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      const admin = await admins?.resolve(request);
      if (admin === null || admin === undefined)
        return reply.code(403).send({ error: 'forbidden' });
      const removed = await options.service.removeRelationship(
        worldId,
        ownerId,
        targetId,
        kind as RelationshipKind,
        {
          actorId: admin,
          actorKind: 'admin',
          action: 'social.relationship.admin_remove',
          subject: ownerId,
          details: { targetId, kind },
        },
      );
      return { removed };
    },
  );
}
