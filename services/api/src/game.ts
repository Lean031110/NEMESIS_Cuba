import type { FastifyInstance, FastifyRequest } from 'fastify';
import type {
  AppendAuditInput,
  AuditEntry,
  ClockView,
  InventoryItem,
  LifeSnapshot,
} from '@nemesis/game-store';
import type { PlayerPrincipalResolver } from './identity.js';
import type { AdminResolver } from './admin.js';

export interface GameService {
  getClock(worldId: string, nowMs: number): Promise<ClockView>;
  getLife(worldId: string, characterId: string, nowMs: number): Promise<LifeSnapshot>;
  startSiesta(worldId: string, characterId: string, nowMs: number): Promise<LifeSnapshot>;
  listInventory(worldId: string, characterId: string): Promise<InventoryItem[]>;
  listAudit(
    worldId: string,
    options: { limit?: number; offset?: number },
  ): Promise<{ items: AuditEntry[]; total: number }>;
  pauseClock(worldId: string, nowMs: number, reason: string): Promise<ClockView>;
  resumeClock(worldId: string, nowMs: number): Promise<ClockView>;
  appendAudit(input: AppendAuditInput): Promise<AuditEntry>;
}

export interface GameRouteOptions {
  readonly service: GameService;
  readonly principals: PlayerPrincipalResolver;
  readonly admins?: AdminResolver;
  readonly now?: () => number;
}

export const GAME_WORLD_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;

type AuthOk = { ok: true; playerId: string };
type AuthFail = { ok: false; status: 401 | 403 };

async function authorizePlayer(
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
  return parsed <= 10_000 ? parsed : null;
}

export function registerGameRoutes(app: FastifyInstance, options: GameRouteOptions): void {
  const now = options.now ?? (() => Date.now());
  const admins = options.admins;

  app.get<{ Params: { worldId: string } }>(
    '/worlds/:worldId/world-clock',
    async (request, reply) => {
      if (!GAME_WORLD_ID_PATTERN.test(request.params.worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      return options.service.getClock(request.params.worldId, now());
    },
  );

  app.get<{ Params: { worldId: string } }>(
    '/worlds/:worldId/players/me/life',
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
      return options.service.getLife(worldId, auth.playerId, now());
    },
  );

  app.post<{ Params: { worldId: string } }>(
    '/worlds/:worldId/players/me/rest',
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
      const life = await options.service.startSiesta(worldId, auth.playerId, now());
      await options.service.appendAudit({
        worldId,
        actorId: auth.playerId,
        actorKind: 'player',
        action: 'game.life.siesta.start',
        subject: auth.playerId,
        details: { siesta: life.siesta },
      });
      return life;
    },
  );

  app.get<{ Params: { worldId: string } }>(
    '/worlds/:worldId/players/me/inventory',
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
      const items = await options.service.listInventory(worldId, auth.playerId);
      return { worldId, characterId: auth.playerId, items };
    },
  );

  app.get<{ Params: { worldId: string }; Querystring: { limit?: string; offset?: string } }>(
    '/worlds/:worldId/admin/audit',
    async (request, reply) => {
      const worldId = request.params.worldId;
      if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const actor = admins === undefined ? null : await admins.resolve(request);
      if (actor === null) return reply.code(403).send({ error: 'forbidden' });
      const limit = parseLimit(request.query.limit);
      const offset = parseOffset(request.query.offset);
      if (limit === null || offset === null) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      return options.service.listAudit(worldId, { limit, offset });
    },
  );

  app.post<{ Params: { worldId: string }; Body: unknown }>(
    '/worlds/:worldId/admin/world-clock/pause',
    async (request, reply) => {
      const worldId = request.params.worldId;
      if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const actor = admins === undefined ? null : await admins.resolve(request);
      if (actor === null) return reply.code(403).send({ error: 'forbidden' });
      const body = request.body as Record<string, unknown> | null;
      const reason = typeof body?.['reason'] === 'string' ? body['reason'].trim() : '';
      if (reason.length < 3 || reason.length > 120) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      const clock = await options.service.pauseClock(worldId, now(), reason);
      await options.service.appendAudit({
        worldId,
        actorId: actor,
        actorKind: 'admin',
        action: 'game.world_clock.pause',
        subject: worldId,
        details: { reason },
      });
      return clock;
    },
  );

  app.post<{ Params: { worldId: string } }>(
    '/worlds/:worldId/admin/world-clock/resume',
    async (request, reply) => {
      const worldId = request.params.worldId;
      if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const actor = admins === undefined ? null : await admins.resolve(request);
      if (actor === null) return reply.code(403).send({ error: 'forbidden' });
      const clock = await options.service.resumeClock(worldId, now());
      await options.service.appendAudit({
        worldId,
        actorId: actor,
        actorKind: 'admin',
        action: 'game.world_clock.resume',
        subject: worldId,
      });
      return clock;
    },
  );
}
