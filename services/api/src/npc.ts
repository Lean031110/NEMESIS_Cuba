import type { FastifyInstance, FastifyRequest } from 'fastify';
import type {
  AppendAuditInput,
  NpcAgentView,
  NpcDecisionLog,
  NpcDecisionView,
  NpcPublicView,
  NpcUpsertInput,
} from '@nemesis/game-store';
import type { NpcAction, NpcPerception } from '@nemesis/npc';
import type { PlayerPrincipalResolver } from './identity.js';
import type { AdminResolver } from './admin.js';
import { GAME_WORLD_ID_PATTERN } from './game.js';

export interface NpcService {
  listNpcs(worldId: string): Promise<NpcAgentView[]>;
  listPublic(worldId: string): Promise<NpcPublicView[]>;
  getNpc(worldId: string, npcId: string): Promise<NpcAgentView>;
  getPublic(worldId: string, npcId: string): Promise<NpcPublicView>;
  upsertNpc(input: NpcUpsertInput): Promise<NpcAgentView>;
  decideNpc(worldId: string, npcId: string, perception: NpcPerception): Promise<NpcDecisionView>;
  applyNpcAction(
    worldId: string,
    npcId: string,
    action: NpcAction,
    nowMs: number,
  ): Promise<NpcAgentView>;
  listNpcDecisions(worldId: string, npcId: string, limit: number): Promise<NpcDecisionLog[]>;
}

export interface NpcAuditPort {
  appendAudit(input: AppendAuditInput): Promise<unknown>;
}

export interface NpcAutonomyPort {
  queueStats(worldId: string): Promise<unknown>;
  recentRuns(worldId: string, limit?: number): Promise<unknown[]>;
}

export interface InstitutionPort {
  listInstitutions(worldId: string): Promise<unknown[]>;
  getInstitution(worldId: string, institutionId: string): Promise<unknown>;
}

export interface NpcAggregatePort {
  listRegions(worldId: string): Promise<unknown[]>;
}

export interface NpcProductionPort {
  listEnterprises(worldId: string): Promise<unknown[]>;
}

export interface GovernmentPort {
  list(worldId: string, status?: string): Promise<unknown[]>;
  decide(
    worldId: string,
    proposalId: string,
    actorId: string,
    decision: 'approve' | 'reject',
    reason: string,
  ): Promise<unknown>;
  apply(worldId: string, proposalId: string, actorId: string, reason?: string): Promise<unknown>;
}

export interface NpcRouteOptions {
  readonly service: NpcService;
  readonly principals: PlayerPrincipalResolver;
  readonly admins?: AdminResolver;
  readonly audit?: NpcAuditPort;
  readonly autonomy?: NpcAutonomyPort;
  readonly institutions?: InstitutionPort;
  readonly aggregate?: NpcAggregatePort;
  readonly production?: NpcProductionPort;
  readonly government?: GovernmentPort;
  readonly now?: () => number;
}

const NPC_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{1,127}$/;
const PROPOSAL_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PROPOSAL_STATUSES = new Set(['proposed', 'approved', 'rejected', 'applied']);

async function authorizePlayer(
  request: FastifyRequest,
  principals: PlayerPrincipalResolver,
  worldId: string,
): Promise<{ ok: true } | { ok: false; status: 401 | 403 }> {
  const principal = await principals.resolve(request);
  if (principal === null) return { ok: false, status: 401 };
  if (principal.worldIds !== undefined && !principal.worldIds.includes(worldId)) {
    return { ok: false, status: 403 };
  }
  return { ok: true };
}

function parseLimit(value: unknown): number | null {
  if (value === undefined) return 20;
  if (typeof value !== 'string' || !/^\d{1,3}$/.test(value)) return null;
  const parsed = Number(value);
  return parsed >= 1 && parsed <= 100 ? parsed : null;
}

function governmentError(
  reply: { code(status: number): { send(body: unknown): unknown } },
  error: unknown,
): unknown {
  const message = error instanceof Error ? error.message : '';
  if (message === 'government_proposal_not_found') {
    return reply.code(404).send({ error: 'government_proposal_not_found' });
  }
  if (
    message === 'government_proposal_not_pending' ||
    message === 'government_proposal_not_approved' ||
    message === 'government_region_mismatch'
  ) {
    return reply.code(409).send({ error: message });
  }
  return reply.code(400).send({ error: 'invalid_request' });
}

export function registerNpcRoutes(app: FastifyInstance, options: NpcRouteOptions): void {
  const now = options.now ?? (() => Date.now());

  app.get<{ Params: { worldId: string } }>('/worlds/:worldId/npcs', async (request, reply) => {
    const worldId = request.params.worldId;
    if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
      return reply.code(404).send({ error: 'world_not_found' });
    }
    const auth = await authorizePlayer(request, options.principals, worldId);
    if (!auth.ok) {
      return reply
        .code(auth.status)
        .send({ error: auth.status === 401 ? 'unauthenticated' : 'forbidden' });
    }
    const items = await options.service.listPublic(worldId);
    return { worldId, items };
  });

  app.get<{ Params: { worldId: string; npcId: string } }>(
    '/worlds/:worldId/npcs/:npcId',
    async (request, reply) => {
      const { worldId, npcId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId) || !NPC_ID_PATTERN.test(npcId)) {
        return reply.code(404).send({ error: 'npc_not_found' });
      }
      const auth = await authorizePlayer(request, options.principals, worldId);
      if (!auth.ok) {
        return reply
          .code(auth.status)
          .send({ error: auth.status === 401 ? 'unauthenticated' : 'forbidden' });
      }
      try {
        return await options.service.getPublic(worldId, npcId);
      } catch {
        return reply.code(404).send({ error: 'npc_not_found' });
      }
    },
  );

  app.get<{ Params: { worldId: string } }>(
    '/worlds/:worldId/institutions',
    async (request, reply) => {
      const worldId = request.params.worldId;
      if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const auth = await authorizePlayer(request, options.principals, worldId);
      if (!auth.ok) {
        return reply
          .code(auth.status)
          .send({ error: auth.status === 401 ? 'unauthenticated' : 'forbidden' });
      }
      if (options.institutions === undefined) {
        return reply.code(503).send({ error: 'institutions_unavailable' });
      }
      return { worldId, items: await options.institutions.listInstitutions(worldId) };
    },
  );

  app.get<{ Params: { worldId: string; institutionId: string } }>(
    '/worlds/:worldId/institutions/:institutionId',
    async (request, reply) => {
      const { worldId, institutionId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId) || !NPC_ID_PATTERN.test(institutionId)) {
        return reply.code(404).send({ error: 'institution_not_found' });
      }
      const auth = await authorizePlayer(request, options.principals, worldId);
      if (!auth.ok) {
        return reply
          .code(auth.status)
          .send({ error: auth.status === 401 ? 'unauthenticated' : 'forbidden' });
      }
      if (options.institutions === undefined) {
        return reply.code(503).send({ error: 'institutions_unavailable' });
      }
      try {
        return await options.institutions.getInstitution(worldId, institutionId);
      } catch {
        return reply.code(404).send({ error: 'institution_not_found' });
      }
    },
  );

  app.get<{ Params: { worldId: string }; Querystring: { limit?: string } }>(
    '/worlds/:worldId/admin/npcs/simulation',
    async (request, reply) => {
      const { worldId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const actor = options.admins === undefined ? null : await options.admins.resolve(request);
      if (actor === null) return reply.code(403).send({ error: 'forbidden' });
      if (options.autonomy === undefined) {
        return reply.code(503).send({ error: 'simulation_unavailable' });
      }
      const limit = parseLimit(request.query.limit);
      if (limit === null) return reply.code(400).send({ error: 'invalid_request' });
      return {
        worldId,
        queue: await options.autonomy.queueStats(worldId),
        runs: await options.autonomy.recentRuns(worldId, limit),
      };
    },
  );

  app.get<{ Params: { worldId: string } }>(
    '/worlds/:worldId/admin/npcs/aggregate',
    async (request, reply) => {
      const { worldId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const actor = options.admins === undefined ? null : await options.admins.resolve(request);
      if (actor === null) return reply.code(403).send({ error: 'forbidden' });
      if (options.aggregate === undefined) {
        return reply.code(503).send({ error: 'aggregate_unavailable' });
      }
      return { worldId, regions: await options.aggregate.listRegions(worldId) };
    },
  );

  app.get<{ Params: { worldId: string } }>(
    '/worlds/:worldId/admin/npcs/production',
    async (request, reply) => {
      const { worldId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const actor = options.admins === undefined ? null : await options.admins.resolve(request);
      if (actor === null) return reply.code(403).send({ error: 'forbidden' });
      if (options.production === undefined) {
        return reply.code(503).send({ error: 'production_unavailable' });
      }
      return { worldId, enterprises: await options.production.listEnterprises(worldId) };
    },
  );

  app.get<{ Params: { worldId: string }; Querystring: { status?: string } }>(
    '/worlds/:worldId/admin/government/proposals',
    async (request, reply) => {
      const { worldId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const actor = options.admins === undefined ? null : await options.admins.resolve(request);
      if (actor === null) return reply.code(403).send({ error: 'forbidden' });
      if (options.government === undefined) {
        return reply.code(503).send({ error: 'government_unavailable' });
      }
      const status = request.query.status;
      if (status !== undefined && !PROPOSAL_STATUSES.has(status)) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      return { worldId, items: await options.government.list(worldId, status) };
    },
  );

  app.post<{ Params: { worldId: string; proposalId: string }; Body: unknown }>(
    '/worlds/:worldId/admin/government/proposals/:proposalId/decide',
    async (request, reply) => {
      const { worldId, proposalId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId) || !PROPOSAL_ID_PATTERN.test(proposalId)) {
        return reply.code(404).send({ error: 'government_proposal_not_found' });
      }
      const actor = options.admins === undefined ? null : await options.admins.resolve(request);
      if (actor === null) return reply.code(403).send({ error: 'forbidden' });
      if (options.government === undefined) {
        return reply.code(503).send({ error: 'government_unavailable' });
      }
      const body = request.body as Record<string, unknown> | null;
      const decision = body?.['decision'];
      const reason = typeof body?.['reason'] === 'string' ? body['reason'].trim() : '';
      if (
        (decision !== 'approve' && decision !== 'reject') ||
        reason.length < 1 ||
        reason.length > 500
      ) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      try {
        return await options.government.decide(worldId, proposalId, actor, decision, reason);
      } catch (error) {
        return governmentError(reply, error);
      }
    },
  );

  app.post<{ Params: { worldId: string; proposalId: string }; Body: unknown }>(
    '/worlds/:worldId/admin/government/proposals/:proposalId/apply',
    async (request, reply) => {
      const { worldId, proposalId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId) || !PROPOSAL_ID_PATTERN.test(proposalId)) {
        return reply.code(404).send({ error: 'government_proposal_not_found' });
      }
      const actor = options.admins === undefined ? null : await options.admins.resolve(request);
      if (actor === null) return reply.code(403).send({ error: 'forbidden' });
      if (options.government === undefined) {
        return reply.code(503).send({ error: 'government_unavailable' });
      }
      const body = request.body as Record<string, unknown> | null;
      const reason = typeof body?.['reason'] === 'string' ? body['reason'].trim() : undefined;
      if (reason !== undefined && (reason.length < 1 || reason.length > 500)) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      try {
        return await options.government.apply(worldId, proposalId, actor, reason);
      } catch (error) {
        return governmentError(reply, error);
      }
    },
  );

  app.put<{ Params: { worldId: string; npcId: string }; Body: unknown }>(
    '/worlds/:worldId/admin/npcs/:npcId',
    async (request, reply) => {
      const { worldId, npcId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId) || !NPC_ID_PATTERN.test(npcId)) {
        return reply.code(404).send({ error: 'npc_not_found' });
      }
      const actor = options.admins === undefined ? null : await options.admins.resolve(request);
      if (actor === null) return reply.code(403).send({ error: 'forbidden' });
      const body = request.body as Record<string, unknown> | null;
      const displayName =
        typeof body?.['displayName'] === 'string' ? body['displayName'].trim() : '';
      const state = body?.['state'];
      if (displayName.length < 1 || displayName.length > 120 || typeof state !== 'object') {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      const input: NpcUpsertInput = {
        worldId,
        npcId,
        displayName,
        state: state as NpcUpsertInput['state'],
        ...(typeof body?.['policyVersion'] === 'string'
          ? { policyVersion: body['policyVersion'] }
          : {}),
        ...(typeof body?.['active'] === 'boolean' ? { active: body['active'] } : {}),
      };
      const agent = await options.service.upsertNpc(input);
      await options.audit?.appendAudit({
        worldId,
        actorId: actor,
        actorKind: 'admin',
        action: 'npc.agent.upsert',
        subject: npcId,
        details: { version: agent.version },
      });
      return agent;
    },
  );

  app.post<{ Params: { worldId: string; npcId: string }; Body: unknown }>(
    '/worlds/:worldId/admin/npcs/:npcId/decide',
    async (request, reply) => {
      const { worldId, npcId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId) || !NPC_ID_PATTERN.test(npcId)) {
        return reply.code(404).send({ error: 'npc_not_found' });
      }
      const actor = options.admins === undefined ? null : await options.admins.resolve(request);
      if (actor === null) return reply.code(403).send({ error: 'forbidden' });
      const body = request.body as Record<string, unknown> | null;
      const perception = body?.['perception'] ?? body;
      if (typeof perception !== 'object' || perception === null) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      try {
        return await options.service.decideNpc(
          worldId,
          npcId,
          perception as unknown as NpcPerception,
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : 'npc_decision_failed';
        return reply
          .code(message === 'npc_not_found' ? 404 : 400)
          .send({ error: message === 'npc_not_found' ? 'npc_not_found' : 'invalid_action' });
      }
    },
  );

  app.post<{ Params: { worldId: string; npcId: string }; Body: unknown }>(
    '/worlds/:worldId/admin/npcs/:npcId/apply',
    async (request, reply) => {
      const { worldId, npcId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId) || !NPC_ID_PATTERN.test(npcId)) {
        return reply.code(404).send({ error: 'npc_not_found' });
      }
      const actor = options.admins === undefined ? null : await options.admins.resolve(request);
      if (actor === null) return reply.code(403).send({ error: 'forbidden' });
      const body = request.body as Record<string, unknown> | null;
      const action = body?.['action'];
      if (typeof action !== 'object' || action === null) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      try {
        const agent = await options.service.applyNpcAction(
          worldId,
          npcId,
          action as unknown as NpcAction,
          now(),
        );
        await options.audit?.appendAudit({
          worldId,
          actorId: actor,
          actorKind: 'admin',
          action: 'npc.action.apply',
          subject: npcId,
          details: { actionId: (action as Record<string, unknown>)['id'] ?? null },
        });
        return agent;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'npc_action_failed';
        return reply
          .code(message === 'npc_not_found' ? 404 : 409)
          .send({ error: message === 'npc_not_found' ? 'npc_not_found' : 'invalid_action' });
      }
    },
  );

  app.get<{ Params: { worldId: string; npcId: string }; Querystring: { limit?: string } }>(
    '/worlds/:worldId/admin/npcs/:npcId/decisions',
    async (request, reply) => {
      const { worldId, npcId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId) || !NPC_ID_PATTERN.test(npcId)) {
        return reply.code(404).send({ error: 'npc_not_found' });
      }
      const actor = options.admins === undefined ? null : await options.admins.resolve(request);
      if (actor === null) return reply.code(403).send({ error: 'forbidden' });
      const limit = parseLimit(request.query.limit);
      if (limit === null) return reply.code(400).send({ error: 'invalid_request' });
      return { items: await options.service.listNpcDecisions(worldId, npcId, limit) };
    },
  );
}
