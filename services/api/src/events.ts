import type { FastifyInstance } from 'fastify';
import type { WorldEventView } from '@nemesis/game-store';
import type { PlayerPrincipalResolver } from './identity.js';
import { GAME_WORLD_ID_PATTERN } from './game.js';

export interface EventService {
  listEvents(worldId: string, limit: number): Promise<WorldEventView[]>;
}

export interface EventRouteOptions {
  readonly service: EventService;
  readonly principals: PlayerPrincipalResolver;
}

function parseLimit(value: unknown): number | null {
  if (value === undefined) return 50;
  if (typeof value !== 'string' || !/^\d{1,3}$/.test(value)) return null;
  const parsed = Number(value);
  return parsed >= 1 && parsed <= 100 ? parsed : null;
}

export function registerEventRoutes(app: FastifyInstance, options: EventRouteOptions): void {
  app.get<{ Params: { worldId: string }; Querystring: { limit?: string } }>(
    '/worlds/:worldId/events',
    async (request, reply) => {
      const worldId = request.params.worldId;
      if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const principal = await options.principals.resolve(request);
      if (principal === null) return reply.code(401).send({ error: 'unauthenticated' });
      if (principal.worldIds !== undefined && !principal.worldIds.includes(worldId)) {
        return reply.code(403).send({ error: 'forbidden' });
      }
      const limit = parseLimit(request.query.limit);
      if (limit === null) return reply.code(400).send({ error: 'invalid_request' });
      return { items: await options.service.listEvents(worldId, limit) };
    },
  );
}
