import type { FastifyInstance, FastifyRequest } from 'fastify';
import type {
  AppendAuditInput,
  PolicyCreateInput,
  PolicyEvaluationView,
  PolicyStatus,
  PolicyView,
} from '@nemesis/game-store';
import type { AdminResolver } from './admin.js';
import { GAME_WORLD_ID_PATTERN } from './game.js';

export interface PolicyService {
  createPolicy(input: PolicyCreateInput): Promise<PolicyView>;
  activatePolicy(worldId: string, policyId: string, version: number): Promise<PolicyView>;
  listPolicies(worldId: string, status?: PolicyStatus): Promise<PolicyView[]>;
  evaluatePolicy(
    worldId: string,
    scope: string,
    context: Record<string, unknown>,
    meta?: { actorId?: string; operation?: string; correlationId?: string; tick?: number },
  ): Promise<PolicyEvaluationView[]>;
}

export interface PolicyAuditPort {
  appendAudit(input: AppendAuditInput): Promise<unknown>;
}

export interface PolicyRouteOptions {
  readonly service: PolicyService;
  readonly admins: AdminResolver;
  readonly audit?: PolicyAuditPort;
}

const POLICY_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{1,63}$/;
const STATUSES: readonly PolicyStatus[] = ['draft', 'active', 'retired'];

async function authorize(request: FastifyRequest, admins: AdminResolver): Promise<string | null> {
  return admins.resolve(request);
}

export function registerPolicyRoutes(app: FastifyInstance, options: PolicyRouteOptions): void {
  app.get<{ Params: { worldId: string }; Querystring: { status?: string } }>(
    '/worlds/:worldId/admin/policies',
    async (request, reply) => {
      const worldId = request.params.worldId;
      if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const actor = await authorize(request, options.admins);
      if (actor === null) return reply.code(403).send({ error: 'forbidden' });
      const status = request.query.status;
      if (status !== undefined && !STATUSES.includes(status as PolicyStatus)) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      return {
        items: await options.service.listPolicies(
          worldId,
          status === undefined ? undefined : (status as PolicyStatus),
        ),
      };
    },
  );

  app.post<{ Params: { worldId: string; policyId: string }; Body: unknown }>(
    '/worlds/:worldId/admin/policies/:policyId',
    async (request, reply) => {
      const { worldId, policyId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId) || !POLICY_ID_PATTERN.test(policyId)) {
        return reply.code(404).send({ error: 'policy_not_found' });
      }
      const actor = await authorize(request, options.admins);
      if (actor === null) return reply.code(403).send({ error: 'forbidden' });
      const body = request.body as Record<string, unknown> | null;
      if (
        typeof body?.['scope'] !== 'string' ||
        body['conditions'] === undefined ||
        !Array.isArray(body['actions'])
      ) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      try {
        const policy = await options.service.createPolicy({
          worldId,
          policyId,
          scope: body['scope'],
          conditions: body['conditions'],
          actions: body['actions'],
          ...(typeof body['priority'] === 'number' ? { priority: body['priority'] } : {}),
          ...(typeof body['effectiveFrom'] === 'string'
            ? { effectiveFrom: body['effectiveFrom'] }
            : {}),
          ...(typeof body['effectiveTo'] === 'string' ? { effectiveTo: body['effectiveTo'] } : {}),
          createdBy: actor,
        });
        await options.audit?.appendAudit({
          worldId,
          actorId: actor,
          actorKind: 'admin',
          action: 'policy.version.create',
          subject: `${policyId}@${policy.version}`,
          details: { scope: policy.scope, priority: policy.priority },
        });
        return reply.code(201).send(policy);
      } catch (error) {
        const code = error instanceof Error && 'code' in error ? String(error.code) : 'invalid';
        return reply.code(400).send({ error: code });
      }
    },
  );

  app.post<{ Params: { worldId: string; policyId: string; version: string } }>(
    '/worlds/:worldId/admin/policies/:policyId/:version/activate',
    async (request, reply) => {
      const { worldId, policyId, version } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId) || !POLICY_ID_PATTERN.test(policyId)) {
        return reply.code(404).send({ error: 'policy_not_found' });
      }
      if (!/^\d{1,6}$/.test(version)) return reply.code(400).send({ error: 'invalid_request' });
      const actor = await authorize(request, options.admins);
      if (actor === null) return reply.code(403).send({ error: 'forbidden' });
      try {
        const policy = await options.service.activatePolicy(worldId, policyId, Number(version));
        await options.audit?.appendAudit({
          worldId,
          actorId: actor,
          actorKind: 'admin',
          action: 'policy.version.activate',
          subject: `${policyId}@${policy.version}`,
          details: { scope: policy.scope, priority: policy.priority },
        });
        return policy;
      } catch (error) {
        const code = error instanceof Error && 'code' in error ? String(error.code) : 'invalid';
        return reply.code(code === 'policy_not_found' ? 404 : 400).send({ error: code });
      }
    },
  );

  app.post<{ Params: { worldId: string }; Body: unknown }>(
    '/worlds/:worldId/admin/policies/evaluate',
    async (request, reply) => {
      const worldId = request.params.worldId;
      if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const actor = await authorize(request, options.admins);
      if (actor === null) return reply.code(403).send({ error: 'forbidden' });
      const body = request.body as Record<string, unknown> | null;
      if (
        typeof body?.['scope'] !== 'string' ||
        typeof body['context'] !== 'object' ||
        body['context'] === null ||
        Array.isArray(body['context'])
      ) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      try {
        const trace = await options.service.evaluatePolicy(
          worldId,
          body['scope'],
          body['context'] as Record<string, unknown>,
          { actorId: actor, operation: 'policy.evaluate' },
        );
        await options.audit?.appendAudit({
          worldId,
          actorId: actor,
          actorKind: 'admin',
          action: 'policy.evaluate',
          subject: body['scope'],
          details: { policies: trace.length },
        });
        return { trace };
      } catch (error) {
        const code = error instanceof Error && 'code' in error ? String(error.code) : 'invalid';
        return reply.code(400).send({ error: code });
      }
    },
  );
}
