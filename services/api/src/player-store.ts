/**
 * Persistencia del movimiento autoritativo (P2 + NC-103).
 *
 * - Las intenciones cardinales heredadas siguen funcionando y cancelan
 *   atómicamente cualquier ruta activa.
 * - El destino (POST /movement/destination) se resuelve en el servidor:
 *   `findPath` calcula la ruta canónica, se persiste en
 *   `player_movement_route` y su avance se deriva del reloj del servidor.
 * - Toda operación bloquea la fila del jugador (`FOR UPDATE`). El índice único
 *   parcial impide más de una ruta activa por personaje.
 */
import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import {
  FIRST_NEIGHBORHOOD,
  findPath,
  moveWithinZone,
  pathIsClear,
  positionAlongRoute,
  routeLength,
  type MovementDirection,
  type MovementZone,
  type PlayerPosition,
} from '@nemesis/domain';
import type {
  CancelDestinationRequest,
  DestinationOutcome,
  DestinationRequest,
  DestinationRouteStatus,
  DestinationRouteView,
  MoveOutcome,
  MovementRequest,
  MovementService,
  PlayerStateView,
} from './movement.js';

interface PlayerRow {
  world_id: string;
  player_id: string;
  x_milli: string | number;
  y_milli: string | number;
  facing: MovementDirection;
  version: string | number;
  last_sequence: string | number;
  last_move_at_ms: string | number;
}

interface RouteRow {
  route_id: string;
  status: DestinationRouteStatus;
  destination_x_milli: string | number;
  destination_y_milli: string | number;
  path: unknown;
  route_length_milli: string | number;
  travelled_milli: string | number;
  started_at_ms: string | number;
  last_advanced_at_ms: string | number;
  arrived_at_ms: string | number | null;
}

const ROUTE_COLUMNS = `route_id, status, destination_x_milli, destination_y_milli, path,
  route_length_milli, travelled_milli, started_at_ms, last_advanced_at_ms, arrived_at_ms`;

function asSafeInt(value: string | number, label: string): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isSafeInteger(parsed)) {
    throw new Error(`${label} no es un entero seguro: ${String(value)}`);
  }
  return parsed;
}

function parsePath(value: unknown): readonly PlayerPosition[] {
  const raw = typeof value === 'string' ? JSON.parse(value) : value;
  if (!Array.isArray(raw)) throw new Error('ruta persistida inválida');
  return raw.map((entry) => {
    const point = entry as Partial<PlayerPosition>;
    if (
      typeof point.x !== 'number' ||
      typeof point.y !== 'number' ||
      !Number.isSafeInteger(point.x) ||
      !Number.isSafeInteger(point.y)
    ) {
      throw new Error('punto de ruta persistido inválido');
    }
    return { x: point.x, y: point.y };
  });
}

function routeViewOf(row: RouteRow): DestinationRouteView {
  const routeLengthValue = asSafeInt(row.route_length_milli, 'route_length_milli');
  const travelled = asSafeInt(row.travelled_milli, 'travelled_milli');
  return {
    routeId: row.route_id,
    status: row.status,
    destination: {
      x: asSafeInt(row.destination_x_milli, 'destination_x_milli'),
      y: asSafeInt(row.destination_y_milli, 'destination_y_milli'),
    },
    path: parsePath(row.path),
    routeLength: routeLengthValue,
    travelled,
    remaining: Math.max(0, routeLengthValue - travelled),
    startedAtMs: asSafeInt(row.started_at_ms, 'started_at_ms'),
    updatedAtMs: asSafeInt(row.last_advanced_at_ms, 'last_advanced_at_ms'),
    arrivedAtMs: row.arrived_at_ms === null ? null : asSafeInt(row.arrived_at_ms, 'arrived_at_ms'),
  };
}

function viewOf(row: PlayerRow, route?: DestinationRouteView | null): PlayerStateView {
  return {
    worldId: row.world_id,
    playerId: row.player_id,
    x: asSafeInt(row.x_milli, 'x_milli'),
    y: asSafeInt(row.y_milli, 'y_milli'),
    facing: row.facing,
    version: asSafeInt(row.version, 'version'),
    sequence: asSafeInt(row.last_sequence, 'last_sequence'),
    updatedAtMs: asSafeInt(row.last_move_at_ms, 'last_move_at_ms'),
    ...(route === undefined ? {} : { route }),
  };
}

/** Huella de la intención cardinal (formato histórico, no reinterpretar). */
const INTENT_FORMAT = 'movement-intent-v2';

function hashIntent(
  direction: MovementDirection,
  sequence: number,
  expectedVersion: number,
): string {
  return createHash('sha256')
    .update(JSON.stringify({ format: INTENT_FORMAT, direction, sequence, expectedVersion }), 'utf8')
    .digest('hex');
}

function hashDestinationIntent(
  destination: PlayerPosition,
  sequence: number,
  expectedVersion: number,
): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        format: 'destination-intent-v1',
        destination: { x: destination.x, y: destination.y },
        sequence,
        expectedVersion,
      }),
      'utf8',
    )
    .digest('hex');
}

function hashCancelIntent(sequence: number, expectedVersion: number): string {
  return createHash('sha256')
    .update(JSON.stringify({ format: 'destination-cancel-v1', sequence, expectedVersion }), 'utf8')
    .digest('hex');
}

function asView(value: unknown): PlayerStateView {
  const record = value as Partial<PlayerStateView>;
  if (
    typeof record.worldId !== 'string' ||
    typeof record.playerId !== 'string' ||
    typeof record.version !== 'number' ||
    typeof record.sequence !== 'number'
  ) {
    throw new Error('la respuesta de idempotencia almacenada no es válida');
  }
  return record as PlayerStateView;
}

export interface PlayerStateStoreOptions {
  readonly pool: Pool;
  readonly zone?: MovementZone;
}

export class PlayerStateStore implements MovementService {
  readonly #pool: Pool;
  readonly #zone: MovementZone;

  constructor(options: PlayerStateStoreOptions) {
    this.#pool = options.pool;
    this.#zone = options.zone ?? FIRST_NEIGHBORHOOD;
  }

  get zone(): MovementZone {
    return this.#zone;
  }

  async getState(worldId: string, playerId: string, nowMs: number): Promise<PlayerStateView> {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const row = await this.#ensureState(client, worldId, playerId, nowMs);
      const advanced = await this.#advanceRoute(client, row, nowMs);
      await client.query('COMMIT');
      return advanced;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async move(request: MovementRequest): Promise<MoveOutcome> {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const row = await this.#ensureState(
        client,
        request.worldId,
        request.principal.playerId,
        request.nowMs,
      );
      const current = viewOf(row);

      const hash = hashIntent(request.direction, request.sequence, request.expectedVersion);
      const previous = await client.query<{ request_hash: string; result: unknown }>(
        `SELECT request_hash, result FROM player_movement_command
          WHERE world_id = $1 AND player_id = $2 AND idempotency_key = $3
          FOR UPDATE`,
        [current.worldId, current.playerId, request.idempotencyKey],
      );
      const stored = previous.rows[0];
      if (stored !== undefined) {
        if (String(stored.request_hash).trim() === hash) {
          await client.query('COMMIT');
          return { kind: 'moved', state: asView(stored.result), replayed: true };
        }
        await client.query('ROLLBACK');
        return { kind: 'idempotency_conflict' };
      }

      if (request.expectedVersion !== current.version) {
        await client.query('ROLLBACK');
        return { kind: 'version_conflict', state: await this.#lastRouteView(client, current) };
      }
      if (request.sequence !== current.sequence + 1) {
        await client.query('ROLLBACK');
        return { kind: 'sequence_conflict', state: await this.#lastRouteView(client, current) };
      }

      // Un paso cardinal manual sustituye cualquier recorrido automático.
      const cancelled = await this.#cancelActiveRoute(client, current, request.nowMs, 'cancelled');
      const elapsedMs = Math.max(0, request.nowMs - current.updatedAtMs);
      const result = moveWithinZone(
        this.#zone,
        { x: current.x, y: current.y },
        request.direction,
        elapsedMs,
      );
      if (!result.ok) {
        await client.query('ROLLBACK');
        return { kind: 'invalid', reason: result.reason };
      }

      const nextVersion = current.version + 1;
      const next: PlayerStateView = {
        worldId: current.worldId,
        playerId: current.playerId,
        x: result.position.x,
        y: result.position.y,
        facing: request.direction,
        version: nextVersion,
        sequence: request.sequence,
        updatedAtMs: request.nowMs,
        route: cancelled,
      };
      await this.#persistState(client, next);
      await client.query(
        `INSERT INTO player_movement_event
           (world_id, player_id, sequence, state_version, direction,
            from_x_milli, from_y_milli, to_x_milli, to_y_milli, distance_milli, elapsed_ms)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          current.worldId,
          current.playerId,
          request.sequence,
          nextVersion,
          request.direction,
          current.x,
          current.y,
          next.x,
          next.y,
          result.distance,
          result.elapsedMs,
        ],
      );
      await this.#storeIdempotency(client, current, request.idempotencyKey, hash, next);
      await client.query('COMMIT');
      return { kind: 'moved', state: next, replayed: false };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async setDestination(request: DestinationRequest): Promise<DestinationOutcome> {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const row = await this.#ensureState(
        client,
        request.worldId,
        request.principal.playerId,
        request.nowMs,
      );
      const current = viewOf(row);
      const hash = hashDestinationIntent(
        request.destination,
        request.sequence,
        request.expectedVersion,
      );
      const replay = await this.#replay(client, current, request.idempotencyKey, hash);
      if (replay !== null) {
        await client.query('COMMIT');
        return replay;
      }
      if (request.expectedVersion !== current.version) {
        await client.query('ROLLBACK');
        return {
          kind: 'version_conflict',
          state: await this.#lastRouteView(client, current),
        };
      }
      if (request.sequence !== current.sequence + 1) {
        await client.query('ROLLBACK');
        return {
          kind: 'sequence_conflict',
          state: await this.#lastRouteView(client, current),
        };
      }

      // Avance del tramo anterior hasta este instante; el reemplazo ocurre en
      // la misma transacción y bajo el mismo bloqueo de fila.
      const before = await this.#routePositionAt(client, current, request.nowMs);
      const from = before.position;
      const target = request.destination;
      if (
        target.x > this.#zone.width ||
        target.y > this.#zone.height ||
        !pathIsClear(this.#zone, target, target)
      ) {
        await client.query('ROLLBACK');
        return {
          kind: 'invalid',
          reason:
            target.x > this.#zone.width || target.y > this.#zone.height
              ? 'out_of_bounds'
              : 'blocked',
        };
      }
      const path = findPath(this.#zone, from, target, 400);
      if (path === null) {
        await client.query('ROLLBACK');
        return { kind: 'invalid', reason: 'blocked' };
      }
      const length = routeLength(path);
      const routeId = randomUUID();
      const arrived = length === 0;
      const nextVersion = current.version + 1;
      await this.#endActiveRoute(client, current, request.nowMs, 'replaced');
      const next: PlayerStateView = {
        worldId: current.worldId,
        playerId: current.playerId,
        x: from.x,
        y: from.y,
        facing: before.facing,
        version: nextVersion,
        sequence: request.sequence,
        updatedAtMs: request.nowMs,
        route: {
          routeId,
          status: arrived ? 'arrived' : 'active',
          destination: target,
          path,
          routeLength: length,
          travelled: 0,
          remaining: length,
          startedAtMs: request.nowMs,
          updatedAtMs: request.nowMs,
          arrivedAtMs: arrived ? request.nowMs : null,
        },
      };
      await this.#persistState(client, next);
      await client.query(
        `INSERT INTO player_movement_route
           (world_id, player_id, route_id, status, destination_x_milli, destination_y_milli,
            path, route_length_milli, travelled_milli, started_at_ms, last_advanced_at_ms,
            arrived_at_ms, ended_at_ms)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, 0, $9, $9, $10, $11)`,
        [
          current.worldId,
          current.playerId,
          routeId,
          arrived ? 'arrived' : 'active',
          target.x,
          target.y,
          JSON.stringify(path),
          length,
          request.nowMs,
          arrived ? request.nowMs : null,
          arrived ? request.nowMs : null,
        ],
      );
      await client.query(
        `INSERT INTO player_movement_event
           (world_id, player_id, sequence, state_version, direction,
            from_x_milli, from_y_milli, to_x_milli, to_y_milli, distance_milli, elapsed_ms, route_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 0, 0, $10)`,
        [
          current.worldId,
          current.playerId,
          request.sequence,
          nextVersion,
          next.facing,
          before.from.x,
          before.from.y,
          from.x,
          from.y,
          routeId,
        ],
      );
      await this.#storeIdempotency(client, current, request.idempotencyKey, hash, next);
      await client.query('COMMIT');
      return { kind: 'ok', state: next, replayed: false };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async cancelDestination(request: CancelDestinationRequest): Promise<DestinationOutcome> {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const row = await this.#ensureState(
        client,
        request.worldId,
        request.principal.playerId,
        request.nowMs,
      );
      const current = viewOf(row);
      const hash = hashCancelIntent(request.sequence, request.expectedVersion);
      const replay = await this.#replay(client, current, request.idempotencyKey, hash);
      if (replay !== null) {
        await client.query('COMMIT');
        return replay;
      }
      if (request.expectedVersion !== current.version) {
        await client.query('ROLLBACK');
        return {
          kind: 'version_conflict',
          state: await this.#lastRouteView(client, current),
        };
      }
      if (request.sequence !== current.sequence + 1) {
        await client.query('ROLLBACK');
        return {
          kind: 'sequence_conflict',
          state: await this.#lastRouteView(client, current),
        };
      }
      const active = await this.#activeRouteRow(client, current);
      if (active === null) {
        const unchanged = await this.#lastRouteView(client, current);
        await this.#storeIdempotency(client, current, request.idempotencyKey, hash, unchanged);
        await client.query('COMMIT');
        return { kind: 'ok', state: unchanged, replayed: false };
      }
      const before = await this.#routePositionAt(client, current, request.nowMs);
      await this.#endActiveRoute(client, current, request.nowMs, 'cancelled', before.travelled);
      const cancelledRoute = await this.#latestRouteView(client, current);
      const next: PlayerStateView = {
        worldId: current.worldId,
        playerId: current.playerId,
        x: before.position.x,
        y: before.position.y,
        facing: before.facing,
        version: current.version + 1,
        sequence: request.sequence,
        updatedAtMs: request.nowMs,
        route: cancelledRoute,
      };
      await this.#persistState(client, next);
      await this.#storeIdempotency(client, current, request.idempotencyKey, hash, next);
      await client.query('COMMIT');
      return { kind: 'ok', state: next, replayed: false };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async #replay(
    client: PoolClient,
    current: PlayerStateView,
    key: string,
    hash: string,
  ): Promise<DestinationOutcome | null> {
    const previous = await client.query<{ request_hash: string; result: unknown }>(
      `SELECT request_hash, result FROM player_movement_command
        WHERE world_id = $1 AND player_id = $2 AND idempotency_key = $3
        FOR UPDATE`,
      [current.worldId, current.playerId, key],
    );
    const stored = previous.rows[0];
    if (stored === undefined) return null;
    if (String(stored.request_hash).trim() === hash) {
      return { kind: 'ok', state: asView(stored.result), replayed: true };
    }
    return { kind: 'idempotency_conflict' };
  }

  async #storeIdempotency(
    client: PoolClient,
    current: PlayerStateView,
    key: string,
    hash: string,
    next: PlayerStateView,
  ): Promise<void> {
    await client.query(
      `INSERT INTO player_movement_command
         (world_id, player_id, idempotency_key, request_hash, result)
       VALUES ($1, $2, $3, $4, $5::jsonb)`,
      [current.worldId, current.playerId, key, hash, JSON.stringify(next)],
    );
  }

  async #persistState(client: PoolClient, next: PlayerStateView): Promise<void> {
    await client.query(
      `UPDATE world_player_state
          SET x_milli = $3, y_milli = $4, facing = $5, version = $6,
              last_sequence = $7, last_move_at_ms = $8, updated_at = now()
        WHERE world_id = $1 AND player_id = $2`,
      [
        next.worldId,
        next.playerId,
        next.x,
        next.y,
        next.facing,
        next.version,
        next.sequence,
        next.updatedAtMs,
      ],
    );
  }

  async #activeRouteRow(client: PoolClient, current: PlayerStateView): Promise<RouteRow | null> {
    const result = await client.query<RouteRow>(
      `SELECT ${ROUTE_COLUMNS} FROM player_movement_route
        WHERE world_id = $1 AND player_id = $2 AND status = 'active'
        FOR UPDATE`,
      [current.worldId, current.playerId],
    );
    return result.rows[0] ?? null;
  }

  async #latestRouteView(
    client: PoolClient,
    current: PlayerStateView,
  ): Promise<DestinationRouteView | null> {
    const result = await client.query<RouteRow>(
      `SELECT ${ROUTE_COLUMNS} FROM player_movement_route
        WHERE world_id = $1 AND player_id = $2
        ORDER BY created_at DESC, route_id DESC LIMIT 1`,
      [current.worldId, current.playerId],
    );
    return result.rows[0] === undefined ? null : routeViewOf(result.rows[0]);
  }

  async #lastRouteView(client: PoolClient, current: PlayerStateView): Promise<PlayerStateView> {
    return { ...current, route: await this.#latestRouteView(client, current) };
  }

  async #endActiveRoute(
    client: PoolClient,
    current: PlayerStateView,
    nowMs: number,
    status: 'cancelled' | 'replaced',
    travelled?: number,
  ): Promise<void> {
    await client.query(
      `UPDATE player_movement_route
          SET status = $3, ended_at_ms = $4, last_advanced_at_ms = $4,
              travelled_milli = COALESCE($5, travelled_milli), updated_at = now()
        WHERE world_id = $1 AND player_id = $2 AND status = 'active'`,
      [current.worldId, current.playerId, status, nowMs, travelled ?? null],
    );
  }

  async #cancelActiveRoute(
    client: PoolClient,
    current: PlayerStateView,
    nowMs: number,
    status: 'cancelled',
  ): Promise<DestinationRouteView | null> {
    const active = await this.#activeRouteRow(client, current);
    if (active === null) return await this.#latestRouteView(client, current);
    await this.#endActiveRoute(client, current, nowMs, status);
    return await this.#latestRouteView(client, current);
  }

  /**
   * Posición de la ruta activa en `nowMs`, sin escribir todavía. El resultado
   * depende solo del tiempo del servidor y de la ruta persistida.
   */
  async #routePositionAt(
    client: PoolClient,
    current: PlayerStateView,
    nowMs: number,
  ): Promise<{
    readonly position: PlayerPosition;
    readonly facing: MovementDirection;
    readonly travelled: number;
    readonly from: PlayerPosition;
  }> {
    const row = await this.#activeRouteRow(client, current);
    if (row === null) {
      return {
        position: { x: current.x, y: current.y },
        facing: current.facing,
        travelled: 0,
        from: { x: current.x, y: current.y },
      };
    }
    const view = routeViewOf(row);
    const elapsed = Math.max(0, nowMs - view.startedAtMs);
    const computed = Math.floor((this.#zone.speedPerSecond * elapsed) / 1_000);
    const travelled = Math.max(view.travelled, Math.min(view.routeLength, computed));
    const at = positionAlongRoute(view.path, travelled);
    return {
      position: at.position,
      facing: at.facing,
      travelled,
      from: { x: current.x, y: current.y },
    };
  }

  async #advanceRoute(client: PoolClient, row: PlayerRow, nowMs: number): Promise<PlayerStateView> {
    const current = viewOf(row);
    const active = await this.#activeRouteRow(client, current);
    if (active === null) {
      const latest = await this.#latestRouteView(client, current);
      return { ...current, route: latest && latest.status === 'active' ? latest : latest };
    }
    const view = routeViewOf(active);
    const elapsed = Math.max(0, nowMs - view.startedAtMs);
    const computed = Math.floor((this.#zone.speedPerSecond * elapsed) / 1_000);
    const travelled = Math.max(view.travelled, Math.min(view.routeLength, computed));
    const arrived = travelled >= view.routeLength;
    const at = positionAlongRoute(view.path, travelled);
    const moved = at.position.x !== current.x || at.position.y !== current.y;
    const statusChanged = arrived && view.status !== 'arrived';
    if (!moved && !statusChanged && travelled === view.travelled) {
      return { ...current, route: view };
    }
    const nextVersion = current.version + 1;
    const nextSequence = current.sequence + 1;
    const next: PlayerStateView = {
      worldId: current.worldId,
      playerId: current.playerId,
      x: at.position.x,
      y: at.position.y,
      facing: at.facing,
      version: nextVersion,
      sequence: nextSequence,
      updatedAtMs: nowMs,
      route: {
        ...view,
        status: arrived ? 'arrived' : 'active',
        travelled,
        remaining: Math.max(0, view.routeLength - travelled),
        updatedAtMs: nowMs,
        arrivedAtMs: arrived ? nowMs : null,
      },
    };
    await this.#persistState(client, next);
    await client.query(
      `UPDATE player_movement_route
          SET status = $3, travelled_milli = $4, last_advanced_at_ms = $5,
              arrived_at_ms = $6, ended_at_ms = $7, updated_at = now()
        WHERE world_id = $1 AND player_id = $2 AND route_id = $8`,
      [
        current.worldId,
        current.playerId,
        arrived ? 'arrived' : 'active',
        travelled,
        nowMs,
        arrived ? nowMs : null,
        arrived ? nowMs : null,
        view.routeId,
      ],
    );
    await client.query(
      `INSERT INTO player_movement_event
         (world_id, player_id, sequence, state_version, direction,
          from_x_milli, from_y_milli, to_x_milli, to_y_milli,
          distance_milli, elapsed_ms, route_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT (world_id, player_id, sequence) DO NOTHING`,
      [
        current.worldId,
        current.playerId,
        nextSequence,
        nextVersion,
        at.facing,
        current.x,
        current.y,
        next.x,
        next.y,
        Math.abs(next.x - current.x) + Math.abs(next.y - current.y),
        Math.max(0, nowMs - view.updatedAtMs),
        view.routeId,
      ],
    );
    return next;
  }

  async #ensureState(
    client: PoolClient,
    worldId: string,
    playerId: string,
    nowMs: number,
  ): Promise<PlayerRow> {
    await client.query(
      `INSERT INTO world_player_state
         (world_id, player_id, x_milli, y_milli, facing, version, last_sequence, last_move_at_ms)
       VALUES ($1, $2, $3, $4, 'south', 1, 0, $5)
       ON CONFLICT (world_id, player_id) DO NOTHING`,
      [worldId, playerId, this.#zone.spawn.x, this.#zone.spawn.y, nowMs],
    );
    const result = await client.query<PlayerRow>(
      `SELECT world_id, player_id, x_milli, y_milli, facing, version,
              last_sequence, last_move_at_ms
         FROM world_player_state
        WHERE world_id = $1 AND player_id = $2
        FOR UPDATE`,
      [worldId, playerId],
    );
    const row = result.rows[0];
    if (row === undefined) {
      throw new Error('no se pudo crear ni leer el estado del jugador');
    }
    return row;
  }
}
