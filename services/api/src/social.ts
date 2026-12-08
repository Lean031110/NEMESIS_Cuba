import type { FastifyInstance, FastifyRequest } from 'fastify';
import type {
  AppendAuditInput,
  RelationshipKind,
  RelationshipView,
  SocialAuditInput,
} from '@nemesis/game-store';
import type { PlayerPrincipalResolver } from './identity.js';
import { GAME_WORLD_ID_PATTERN } from './game.js';

export interface SocialService {
  listRelationships(worldId: string, ownerId: string): Promise<RelationshipView[]>;
  upsertRelationship(
    worldId: string,
    ownerId: string,
    targetId: string,
    kind: RelationshipKind,
    audit?: SocialAuditInput,
  ): Promise<RelationshipView>;
  removeRelationship(
    worldId: string,
    ownerId: string,
    targetId: string,
    kind: RelationshipKind,
    audit?: SocialAuditInput,
  ): Promise<boolean>;
}

export interface SocialAuditPort {
  appendAudit(input: AppendAuditInput): Promise<unknown>;
}

export interface SocialRouteOptions {
  readonly service: SocialService;
  readonly principals: PlayerPrincipalResolver;
  readonly audit?: SocialAuditPort;
  /** Cierra sockets del privado cuando se crea un bloqueo. */
  readonly onBlocked?: (worldId: string, ownerId: string, targetId: string) => void;
}

const TARGET_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const KINDS: readonly RelationshipKind[] = ['friend', 'neighbor', 'blocked'];

async function authorize(
  request: FastifyRequest,
  principals: PlayerPrincipalResolver,
  worldId: string,
): Promise<{ ok: true; playerId: string } | { ok: false; status: 401 | 403 }> {
  const principal = await principals.resolve(request);
  if (principal === null) return { ok: false, status: 401 };
  if (principal.worldIds !== undefined && !principal.worldIds.includes(worldId)) {
    return { ok: false, status: 403 };
  }
  return { ok: true, playerId: principal.playerId };
}

function parseKind(value: unknown): RelationshipKind | null {
  return typeof value === 'string' && KINDS.includes(value as RelationshipKind)
    ? (value as RelationshipKind)
    : null;
}

export function registerSocialRoutes(app: FastifyInstance, options: SocialRouteOptions): void {
  app.get<{ Params: { worldId: string } }>(
    '/worlds/:worldId/players/me/relationships',
    async (request, reply) => {
      const worldId = request.params.worldId;
      if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const auth = await authorize(request, options.principals, worldId);
      if (!auth.ok) {
        return reply
          .code(auth.status)
          .send({ error: auth.status === 401 ? 'unauthenticated' : 'forbidden' });
      }
      return { items: await options.service.listRelationships(worldId, auth.playerId) };
    },
  );

  app.put<{ Params: { worldId: string; targetId: string }; Body: unknown }>(
    '/worlds/:worldId/players/me/relationships/:targetId',
    async (request, reply) => {
      const { worldId, targetId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId) || !TARGET_PATTERN.test(targetId)) {
        return reply.code(404).send({ error: 'relationship_target_not_found' });
      }
      const auth = await authorize(request, options.principals, worldId);
      if (!auth.ok) {
        return reply
          .code(auth.status)
          .send({ error: auth.status === 401 ? 'unauthenticated' : 'forbidden' });
      }
      const body = request.body as Record<string, unknown> | null;
      const kind = parseKind(body?.['kind'] ?? 'friend');
      if (kind === null) return reply.code(400).send({ error: 'invalid_request' });
      try {
        const relationship = await options.service.upsertRelationship(
          worldId,
          auth.playerId,
          targetId,
          kind,
          {
            actorId: auth.playerId,
            actorKind: 'player',
            action: 'social.relationship.upsert',
            subject: targetId,
            details: { kind },
          },
        );
        if (kind === 'blocked') options.onBlocked?.(worldId, auth.playerId, targetId);
        return relationship;
      } catch (error) {
        const code = error instanceof Error && 'code' in error ? String(error.code) : 'invalid';
        return reply.code(code === 'relationship_self' ? 400 : 400).send({ error: code });
      }
    },
  );

  app.delete<{ Params: { worldId: string; targetId: string }; Querystring: { kind?: string } }>(
    '/worlds/:worldId/players/me/relationships/:targetId',
    async (request, reply) => {
      const { worldId, targetId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId) || !TARGET_PATTERN.test(targetId)) {
        return reply.code(404).send({ error: 'relationship_target_not_found' });
      }
      const auth = await authorize(request, options.principals, worldId);
      if (!auth.ok) {
        return reply
          .code(auth.status)
          .send({ error: auth.status === 401 ? 'unauthenticated' : 'forbidden' });
      }
      const kind = parseKind(request.query.kind ?? 'friend');
      if (kind === null) return reply.code(400).send({ error: 'invalid_request' });
      const removed = await options.service.removeRelationship(
        worldId,
        auth.playerId,
        targetId,
        kind,
        {
          actorId: auth.playerId,
          actorKind: 'player',
          action: 'social.relationship.remove',
          subject: targetId,
          details: { kind },
        },
      );
      return { removed };
    },
  );
}
