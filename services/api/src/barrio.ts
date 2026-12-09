/**
 * Contrato del primer barrio jugable.
 *
 * El servidor expone la geometría del prototipo y registra visitas solo cuando
 * el personaje está dentro del radio de la ubicación. El cliente nunca decide
 * si una visita es válida ni cuánto dinero/energía cuesta.
 */
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import {
  BARRIO_PROTOTIPO_01,
  distanceMilli,
  findLocation,
  locationAt,
  type Barrio,
  type BarrioLocation,
} from '@nemesis/domain';
import type { PlayerPrincipalResolver } from './identity.js';
import type { MovementService } from './movement.js';
import { parseIdempotencyKey, WORLD_ID_PATTERN } from './movement.js';

export interface BarrioVisitView {
  readonly visitId: string;
  readonly worldId: string;
  readonly playerId: string;
  readonly barrioId: string;
  readonly locationId: string;
  readonly locationName: string;
  readonly distanceMilli: number;
  readonly x: number;
  readonly y: number;
  readonly visitedAtMs: number;
  readonly replayed: boolean;
}

export interface BarrioSnapshot {
  readonly worldId: string;
  readonly barrio: {
    readonly id: string;
    readonly name: string;
    readonly description: string;
    readonly testOnly: true;
    readonly sourceStatus: 'PENDING_SOURCE_VALIDATION';
    readonly width: number;
    readonly height: number;
    readonly spawn: { readonly x: number; readonly y: number };
    readonly obstacles: readonly {
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
    }[];
    readonly locations: readonly BarrioLocation[];
  };
  readonly player: {
    readonly x: number;
    readonly y: number;
    readonly facing: string;
    readonly version: number;
  };
  readonly currentLocation: BarrioLocation | null;
  readonly recentVisits: readonly BarrioVisitView[];
}

interface VisitRow {
  visit_id: string;
  world_id: string;
  player_id: string;
  barrio_id: string;
  location_id: string;
  distance_milli: number;
  player_x_milli: number;
  player_y_milli: number;
  visited_at_ms: string;
}

export class BarrioStore {
  readonly #pool: Pool;
  readonly #movement: MovementService;
  readonly #barrio: Barrio;

  constructor(options: { pool: Pool; movement: MovementService; barrio?: Barrio }) {
    this.#pool = options.pool;
    this.#movement = options.movement;
    this.#barrio = options.barrio ?? BARRIO_PROTOTIPO_01;
  }

  async snapshot(worldId: string, playerId: string, nowMs: number): Promise<BarrioSnapshot> {
    const state = await this.#movement.getState(worldId, playerId, nowMs);
    const visits = await this.listVisits(worldId, playerId, 10);
    return {
      worldId,
      barrio: {
        id: this.#barrio.id,
        name: this.#barrio.name,
        description: this.#barrio.description,
        testOnly: this.#barrio.testOnly,
        sourceStatus: this.#barrio.sourceStatus,
        width: this.#barrio.zone.width,
        height: this.#barrio.zone.height,
        spawn: this.#barrio.zone.spawn,
        obstacles: this.#barrio.zone.obstacles,
        locations: this.#barrio.locations,
      },
      player: {
        x: state.x,
        y: state.y,
        facing: state.facing,
        version: state.version,
      },
      currentLocation: locationAt(this.#barrio, state),
      recentVisits: visits,
    };
  }

  async listVisits(
    worldId: string,
    playerId: string,
    limit = 20,
  ): Promise<readonly BarrioVisitView[]> {
    const safeLimit = Math.max(1, Math.min(Math.trunc(limit), 100));
    const result = await this.#pool.query<VisitRow>(
      `SELECT visit_id, world_id, player_id, barrio_id, location_id, distance_milli,
              player_x_milli, player_y_milli, visited_at_ms
         FROM world_location_visit
        WHERE world_id = $1 AND player_id = $2
        ORDER BY visited_at_ms DESC, visit_id
        LIMIT $3`,
      [worldId, playerId, safeLimit],
    );
    return result.rows.map((row) => this.#view(row, false));
  }

  async visit(input: {
    worldId: string;
    playerId: string;
    locationId: string;
    idempotencyKey: string;
    nowMs: number;
  }): Promise<
    | { readonly kind: 'visited'; readonly visit: BarrioVisitView }
    | { readonly kind: 'unknown_location' }
    | { readonly kind: 'out_of_range'; readonly distance: number; readonly radius: number }
  > {
    const location = findLocation(this.#barrio, input.locationId);
    if (location === null) return { kind: 'unknown_location' };

    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const previous = await client.query<VisitRow>(
        `SELECT visit_id, world_id, player_id, barrio_id, location_id, distance_milli,
                player_x_milli, player_y_milli, visited_at_ms
           FROM world_location_visit
          WHERE world_id = $1 AND player_id = $2 AND idempotency_key = $3`,
        [input.worldId, input.playerId, input.idempotencyKey],
      );
      if (previous.rows[0] !== undefined) {
        await client.query('COMMIT');
        return { kind: 'visited', visit: this.#view(previous.rows[0], true) };
      }

      const state = await this.#movement.getState(input.worldId, input.playerId, input.nowMs);
      const distance = distanceMilli(state, location);
      if (distance > location.radius) {
        await client.query('ROLLBACK');
        return { kind: 'out_of_range', distance, radius: location.radius };
      }

      const inserted = await client.query<VisitRow>(
        `INSERT INTO world_location_visit
           (visit_id, world_id, player_id, barrio_id, location_id, idempotency_key,
            distance_milli, player_x_milli, player_y_milli, visited_at_ms)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (world_id, player_id, idempotency_key) DO NOTHING
         RETURNING visit_id, world_id, player_id, barrio_id, location_id, distance_milli,
                   player_x_milli, player_y_milli, visited_at_ms`,
        [
          randomUUID(),
          input.worldId,
          input.playerId,
          this.#barrio.id,
          location.id,
          input.idempotencyKey,
          distance,
          state.x,
          state.y,
          input.nowMs,
        ],
      );
      if (inserted.rows[0] !== undefined) {
        await client.query('COMMIT');
        return { kind: 'visited', visit: this.#view(inserted.rows[0], false) };
      }
      const replay = await client.query<VisitRow>(
        `SELECT visit_id, world_id, player_id, barrio_id, location_id, distance_milli,
                player_x_milli, player_y_milli, visited_at_ms
           FROM world_location_visit
          WHERE world_id = $1 AND player_id = $2 AND idempotency_key = $3`,
        [input.worldId, input.playerId, input.idempotencyKey],
      );
      await client.query('COMMIT');
      const row = replay.rows[0];
      return row === undefined
        ? { kind: 'unknown_location' }
        : { kind: 'visited', visit: this.#view(row, true) };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  #view(row: VisitRow, replayed: boolean): BarrioVisitView {
    const location = findLocation(this.#barrio, row.location_id);
    return {
      visitId: row.visit_id,
      worldId: row.world_id,
      playerId: row.player_id,
      barrioId: row.barrio_id,
      locationId: row.location_id,
      locationName: location?.name ?? row.location_id,
      distanceMilli: row.distance_milli,
      x: Number(row.player_x_milli),
      y: Number(row.player_y_milli),
      visitedAtMs: Number(row.visited_at_ms),
      replayed,
    };
  }
}

export interface BarrioRouteOptions {
  readonly service: BarrioStore;
  readonly principals: PlayerPrincipalResolver;
  readonly now?: () => number;
}

function parseBody(body: unknown): { locationId: string } | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  const record = body as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length !== 1 || keys[0] !== 'locationId') return null;
  const locationId = record['locationId'];
  return typeof locationId === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(locationId)
    ? { locationId }
    : null;
}

function parseLimit(value: unknown): number | null {
  if (value === undefined) return 20;
  if (typeof value !== 'string' || !/^\d{1,3}$/.test(value)) return null;
  const parsed = Number(value);
  return parsed >= 1 && parsed <= 100 ? parsed : null;
}

export function registerBarrioRoutes(app: FastifyInstance, options: BarrioRouteOptions): void {
  const now = options.now ?? (() => Date.now());

  app.get<{ Params: { worldId: string } }>('/worlds/:worldId/barrio', async (request, reply) => {
    const worldId = request.params.worldId;
    if (!WORLD_ID_PATTERN.test(worldId)) return reply.code(404).send({ error: 'world_not_found' });
    const principal = await options.principals.resolve(request);
    if (principal === null) return reply.code(401).send({ error: 'unauthenticated' });
    if (principal.worldIds !== undefined && !principal.worldIds.includes(worldId)) {
      return reply.code(403).send({ error: 'forbidden' });
    }
    return options.service.snapshot(worldId, principal.playerId, now());
  });

  app.get<{ Params: { worldId: string }; Querystring: { limit?: string } }>(
    '/worlds/:worldId/barrio/visits',
    async (request, reply) => {
      const worldId = request.params.worldId;
      if (!WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const principal = await options.principals.resolve(request);
      if (principal === null) return reply.code(401).send({ error: 'unauthenticated' });
      if (principal.worldIds !== undefined && !principal.worldIds.includes(worldId)) {
        return reply.code(403).send({ error: 'forbidden' });
      }
      const limit = parseLimit(request.query.limit);
      if (limit === null) return reply.code(400).send({ error: 'invalid_request' });
      const items = await options.service.listVisits(worldId, principal.playerId, limit);
      return { worldId, items };
    },
  );

  app.post<{ Params: { worldId: string }; Body: unknown }>(
    '/worlds/:worldId/barrio/visits',
    async (request, reply) => {
      const worldId = request.params.worldId;
      if (!WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const principal = await options.principals.resolve(request);
      if (principal === null) return reply.code(401).send({ error: 'unauthenticated' });
      if (principal.worldIds !== undefined && !principal.worldIds.includes(worldId)) {
        return reply.code(403).send({ error: 'forbidden' });
      }
      const idempotencyKey = parseIdempotencyKey(request.headers['idempotency-key']);
      if (idempotencyKey === null) {
        return reply.code(400).send({
          error: 'invalid_request',
          reason: 'Idempotency-Key obligatoria (8-128 caracteres seguros)',
        });
      }
      const body = parseBody(request.body);
      if (body === null) {
        return reply
          .code(400)
          .send({ error: 'invalid_request', reason: 'se esperaba {locationId}' });
      }
      const outcome = await options.service.visit({
        worldId,
        playerId: principal.playerId,
        locationId: body.locationId,
        idempotencyKey,
        nowMs: now(),
      });
      switch (outcome.kind) {
        case 'visited':
          return reply
            .header('Idempotency-Replayed', outcome.visit.replayed ? 'true' : 'false')
            .code(outcome.visit.replayed ? 200 : 201)
            .send(outcome.visit);
        case 'unknown_location':
          return reply.code(404).send({ error: 'location_not_found' });
        case 'out_of_range':
          return reply.code(409).send({
            error: 'out_of_range',
            reason: 'el personaje no está dentro del radio de interacción',
            distance: outcome.distance,
            radius: outcome.radius,
          });
      }
    },
  );
}
