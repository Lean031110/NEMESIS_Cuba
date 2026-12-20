import type { FastifyInstance, FastifyRequest } from 'fastify';
import type {
  AppendAuditInput,
  MissionClaimView,
  MissionCondition,
  MissionDefinition,
  MissionProgressView,
  MissionUpsertInput,
} from '@nemesis/game-store';
import type { PlayerPrincipalResolver } from './identity.js';
import type { AdminResolver } from './admin.js';
import { GAME_WORLD_ID_PATTERN } from './game.js';

export interface MissionService {
  listMissions(worldId: string, characterId: string): Promise<MissionProgressView[]>;
  claimMission(worldId: string, characterId: string, missionId: string): Promise<MissionClaimView>;
  listMissionDefinitions(worldId: string): Promise<MissionDefinition[]>;
  upsertMission(input: MissionUpsertInput): Promise<MissionDefinition>;
}

export interface MissionAuditPort {
  appendAudit(input: AppendAuditInput): Promise<unknown>;
}

export interface MissionRouteOptions {
  readonly service: MissionService;
  readonly principals: PlayerPrincipalResolver;
  readonly admins?: AdminResolver;
  readonly audit?: MissionAuditPort;
}

const MISSION_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{1,63}$/;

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

export function registerMissionRoutes(app: FastifyInstance, options: MissionRouteOptions): void {
  app.get<{ Params: { worldId: string } }>(
    '/worlds/:worldId/players/me/missions',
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
      return { items: await options.service.listMissions(worldId, auth.playerId) };
    },
  );

  app.post<{ Params: { worldId: string; missionId: string } }>(
    '/worlds/:worldId/players/me/missions/:missionId/claim',
    async (request, reply) => {
      const { worldId, missionId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId) || !MISSION_ID_PATTERN.test(missionId)) {
        return reply.code(404).send({ error: 'mission_not_found' });
      }
      const auth = await authorize(request, options.principals, worldId);
      if (!auth.ok) {
        return reply
          .code(auth.status)
          .send({ error: auth.status === 401 ? 'unauthenticated' : 'forbidden' });
      }
      try {
        return await options.service.claimMission(worldId, auth.playerId, missionId);
      } catch (error) {
        const code =
          error instanceof Error && 'code' in error ? String(error.code) : 'mission_claim_failed';
        const status =
          code === 'mission_not_found'
            ? 404
            : code === 'mission_not_completed' ||
                code === 'mission_not_available' ||
                code === 'mission_expired'
              ? 409
              : code === 'reward_unavailable'
                ? 503
                : 400;
        return reply.code(status).send({ error: code });
      }
    },
  );

  app.get<{ Params: { worldId: string } }>(
    '/worlds/:worldId/admin/missions',
    async (request, reply) => {
      const worldId = request.params.worldId;
      if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const actor = options.admins === undefined ? null : await options.admins.resolve(request);
      if (actor === null) return reply.code(403).send({ error: 'forbidden' });
      return { items: await options.service.listMissionDefinitions(worldId) };
    },
  );

  app.put<{ Params: { worldId: string; missionId: string }; Body: unknown }>(
    '/worlds/:worldId/admin/missions/:missionId',
    async (request, reply) => {
      const { worldId, missionId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId) || !MISSION_ID_PATTERN.test(missionId)) {
        return reply.code(404).send({ error: 'mission_not_found' });
      }
      const actor = options.admins === undefined ? null : await options.admins.resolve(request);
      if (actor === null) return reply.code(403).send({ error: 'forbidden' });
      const body = request.body as Record<string, unknown> | null;
      const title = typeof body?.['title'] === 'string' ? body['title'].trim() : '';
      const condition = body?.['condition'];
      if (title.length < 1 || title.length > 120 || typeof condition !== 'object') {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      const reward = body?.['rewardCupMinor'];
      if (reward !== undefined && (!Number.isSafeInteger(reward) || (reward as number) < 0)) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      const startsAtMs = body?.['startsAtMs'];
      const expiresAtMs = body?.['expiresAtMs'];
      const invalidTimestamp = (value: unknown): boolean =>
        value !== undefined &&
        value !== null &&
        (!Number.isSafeInteger(value) || (value as number) < 0);
      if (invalidTimestamp(startsAtMs) || invalidTimestamp(expiresAtMs)) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      if (
        typeof startsAtMs === 'number' &&
        typeof expiresAtMs === 'number' &&
        expiresAtMs <= startsAtMs
      ) {
        return reply.code(400).send({ error: 'invalid_window' });
      }
      try {
        const mission = await options.service.upsertMission({
          worldId,
          missionId,
          title,
          ...(typeof body?.['description'] === 'string'
            ? { description: body['description'] }
            : {}),
          condition: condition as MissionCondition,
          ...(typeof reward === 'number' ? { rewardCupMinor: reward } : {}),
          ...(typeof body?.['active'] === 'boolean' ? { active: body['active'] } : {}),
          ...(startsAtMs === null || typeof startsAtMs === 'number'
            ? { startsAtMs: startsAtMs as number | null }
            : {}),
          ...(expiresAtMs === null || typeof expiresAtMs === 'number'
            ? { expiresAtMs: expiresAtMs as number | null }
            : {}),
        });
        await options.audit?.appendAudit({
          worldId,
          actorId: actor,
          actorKind: 'admin',
          action: 'mission.definition.upsert',
          subject: missionId,
          details: { version: mission.version, rewardCupMinor: mission.rewardCupMinor },
        });
        return mission;
      } catch (error) {
        const code =
          error instanceof Error && 'code' in error ? String(error.code) : 'invalid_request';
        return reply.code(400).send({ error: code });
      }
    },
  );
}
