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
import { lockActivity } from '@nemesis/game-store';
import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import {
  AUTHORITATIVE_NEIGHBORHOODS,
  DOORS,
  clearDoorAccess,
  FIRST_NEIGHBORHOOD,
  findPath,
  moveWithinZone,
  pathIsClear,
  positionAlongRoute,
  routeLength,
  type MovementDirection,
  type MovementZone,
  type Neighborhood,
  type PlayerPosition,
} from '@nemesis/domain';
import type {
  CancelDestinationRequest,
  ChangeZoneOutcome,
  ChangeZoneRequest,
  DestinationOutcome,
  DestinationRequest,
  DestinationRouteStatus,
  DestinationRouteView,
  MoveOutcome,
  MovementRequest,
  MovementService,
  PlayerStateView,
} from './movement.js';

async function isResting(client: PoolClient, state: PlayerStateView, nowMs: number) {
  await lockActivity(client, state.worldId, state.playerId);
  // Los principales de laboratorio pueden tener identificadores de texto.
  const result = await client.query(
    `SELECT 1 FROM game_character_life
       WHERE world_id = $1 AND character_id = CASE WHEN $2::text ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN $2::text::uuid END
         AND siesta_ends_ms > $3`,
    [state.worldId, state.playerId, nowMs],
  );
  return result.rows.length > 0;
}

interface PlayerRow {
  world_id: string;
  player_id: string;
  zone_id: string;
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
    zoneId: row.zone_id,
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

function hashZoneIntent(zoneId: string, sequence: number, expectedVersion: number): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        format: 'zone-change-v1',
        zoneId,
        sequence,
        expectedVersion,
      }),
      'utf8',
    )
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
  readonly environment?: 'development' | 'test' | 'staging' | 'production';
  readonly allowTestOnly?: boolean;
  readonly zone?: MovementZone;
  readonly zones?: readonly Neighborhood[];
}

// No hay paquetes certificados. El catálogo de referencias nunca concede acceso.
const verifiedZones: ReadonlySet<Neighborhood> = new Set();
export class TerritoryUnavailable extends Error {}

export class PlayerStateStore implements MovementService {
  readonly #pool: Pool;
  readonly #defaultZone: Neighborhood | undefined;
  readonly #zones: readonly Neighborhood[];
  constructor(options: PlayerStateStoreOptions) {
    this.#pool = options.pool;
    const experimental =
      options.allowTestOnly === true &&
      (options.environment === 'test' || options.environment === 'development');
    const candidates = options.zones ?? AUTHORITATIVE_NEIGHBORHOODS;
    const defaultId = options.zone?.id ?? FIRST_NEIGHBORHOOD.id;
    const zones = candidates.filter((z) =>
      z.testOnly === true ? experimental : z.testOnly === false && verifiedZones.has(z),
    );
    if (
      experimental &&
      options.zone?.testOnly &&
      options.zones === undefined &&
      !zones.some((z) => z.id === defaultId)
    ) {
      zones.push({ ...options.zone, name: defaultId, municipality: '', places: [] });
    }
    this.#zones = Object.freeze(zones);
    this.#defaultZone = this.#zoneFor(defaultId);
  }
  get zone() {
    return this.#defaultZone;
  }
  get zones() {
    return this.#zones;
  }
  #zoneFor(id: string) {
    return this.#zones.find((z) => z.id === id);
  }
  #requireZone(id: string) {
    const zone = this.#zoneFor(id);
    if (!zone) throw new TerritoryUnavailable();
    return zone;
  }
  #checkedReplay(value: unknown) {
    const state = asView(value);
    this.#requireZone(state.zoneId);
    return state;
  }

  /** Solo cruza una puerta desde una posición persistida inactiva. */
  async changeZone(request: ChangeZoneRequest): Promise<ChangeZoneOutcome> {
    const target = this.#zoneFor(request.zoneId);
    if (target === undefined) {
      return { kind: 'invalid', reason: 'unknown_zone' };
    }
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
      const hash = hashZoneIntent(request.zoneId, request.sequence, request.expectedVersion);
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
      const source = this.#zoneFor(current.zoneId);
      const door = DOORS.find((d) => d.from === current.zoneId && d.to === target.id);
      if (
        !door ||
        door.status !== 'open' ||
        door.permission !== 'authenticated' ||
        !source ||
        !clearDoorAccess(door, source, target, current) ||
        (await isResting(client, current, request.nowMs)) ||
        (await this.#activeRouteRow(client, current))
      ) {
        await client.query('ROLLBACK');
        return { kind: 'invalid', reason: 'door_unavailable' };
      }
      const next: PlayerStateView = {
        worldId: current.worldId,
        playerId: current.playerId,
        zoneId: target.id,
        x: door.arrival.x,
        y: door.arrival.y,
        facing: 'south',
        version: current.version + 1,
        sequence: request.sequence,
        updatedAtMs: request.nowMs,
        route: null,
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

  /**
   * Posición confirmada. Consultar **no** avanza ni versiona el estado: el
   * avance de una ruta se deriva del reloj del servidor y de la ruta persistida,
   * de modo que reintentos, cachés y varias instancias de la API leen el mismo
   * resultado. La única escritura de una lectura es el cierre de la llegada,
   * que ocurre una sola vez (condicionado por `status = 'active'`) y con el
   * mismo orden de bloqueo que las mutaciones.
   */
  async getState(worldId: string, playerId: string, nowMs: number): Promise<PlayerStateView> {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const snapshot = await this.#readState(client, worldId, playerId, nowMs);
      const derived = await this.#deriveState(client, worldId, playerId, snapshot, nowMs);
      await client.query('COMMIT');
      return derived;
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
          const state = this.#checkedReplay(stored.result);
          await client.query('COMMIT');
          return { kind: 'moved', state, replayed: true };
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

      // Un paso cardinal manual sustituye cualquier recorrido automático. El
      // paso parte de la posición **derivada** de la ruta en este instante: si
      // partiera de la fila persistida, el personaje retrocedería todo lo
      // recorrido desde la última escritura.
      if (await isResting(client, current, request.nowMs)) {
        await client.query('ROLLBACK');
        return { kind: 'invalid', reason: 'resting' };
      }
      const before = await this.#routePositionAt(client, current, request.nowMs);
      const cancelled = await this.#closeActiveRoute(
        client,
        current,
        request.nowMs,
        before,
        'cancelled',
      );
      // AUD-06: si había una ruta activa, `#routePositionAt` ya aplicó el
      // intervalo `started_at_ms → nowMs` para derivar la posición. Ese tiempo
      // está consumido por el avance automático y no se vuelve a conceder:
      // `current.updatedAtMs` sigue siendo el inicio de la ruta, así que usarlo
      // movería dos veces el mismo tramo. El primer paso manual parte de la
      // posición derivada sin crédito retroactivo; los pasos posteriores usan
      // el intervalo normal porque esta orden actualiza `last_move_at_ms`.
      const elapsedMs = before.active ? 0 : Math.max(0, request.nowMs - current.updatedAtMs);
      const zone = this.#zoneFor(row.zone_id);
      if (!zone) throw new Error('Zona persistida desconocida');
      const result = moveWithinZone(zone, before.position, request.direction, elapsedMs);
      if (!result.ok) {
        await client.query('ROLLBACK');
        return { kind: 'invalid', reason: result.reason };
      }

      const nextVersion = current.version + 1;
      const next: PlayerStateView = {
        worldId: current.worldId,
        playerId: current.playerId,
        zoneId: current.zoneId,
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
          before.position.x,
          before.position.y,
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
      if (await isResting(client, current, request.nowMs)) {
        await client.query('ROLLBACK');
        return { kind: 'invalid', reason: 'resting' };
      }
      const before = await this.#routePositionAt(client, current, request.nowMs);
      const from = before.position;
      const target = request.destination;
      const zone = this.#zoneFor(row.zone_id);
      if (!zone) throw new Error('Zona persistida desconocida');
      if (target.x > zone.width || target.y > zone.height || !pathIsClear(zone, target, target)) {
        await client.query('ROLLBACK');
        return {
          kind: 'invalid',
          reason: target.x > zone.width || target.y > zone.height ? 'out_of_bounds' : 'blocked',
        };
      }
      const path = findPath(zone, from, target, 400);
      if (path === null) {
        await client.query('ROLLBACK');
        return { kind: 'invalid', reason: 'blocked' };
      }
      const length = routeLength(path);
      const routeId = randomUUID();
      const arrived = length === 0;
      const nextVersion = current.version + 1;
      // La ruta sustituida conserva el progreso real que tenía al reemplazarse.
      // Si el reloj del servidor ya la completó, se cierra como `arrived`.
      await this.#closeActiveRoute(client, current, request.nowMs, before, 'replaced');
      const next: PlayerStateView = {
        worldId: current.worldId,
        playerId: current.playerId,
        zoneId: current.zoneId,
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
            arrived_at_ms, ended_at_ms, zone_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, 0, $9, $9, $10, $11, $12)`,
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
          current.zoneId,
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
          from.x,
          from.y,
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
      // Una ruta que ya llegó no se registra como cancelada.
      const cancelledRoute = await this.#closeActiveRoute(
        client,
        current,
        request.nowMs,
        before,
        'cancelled',
      );
      const next: PlayerStateView = {
        worldId: current.worldId,
        playerId: current.playerId,
        zoneId: current.zoneId,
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
      return { kind: 'ok', state: this.#checkedReplay(stored.result), replayed: true };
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
          SET zone_id = $3, x_milli = $4, y_milli = $5, facing = $6, version = $7,
              last_sequence = $8, last_move_at_ms = $9, updated_at = now()
        WHERE world_id = $1 AND player_id = $2`,
      [
        next.worldId,
        next.playerId,
        next.zoneId,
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
        WHERE world_id = $1 AND player_id = $2 AND zone_id = $3 AND status = 'active' FOR UPDATE`,
      [current.worldId, current.playerId, current.zoneId],
    );
    return result.rows[0] ?? null;
  }

  async #latestRouteView(
    client: PoolClient,
    current: PlayerStateView,
  ): Promise<DestinationRouteView | null> {
    const result = await client.query<RouteRow>(
      `SELECT ${ROUTE_COLUMNS} FROM player_movement_route
        WHERE world_id = $1 AND player_id = $2 AND zone_id = $3
        ORDER BY started_at_ms DESC, created_at DESC, route_id DESC LIMIT 1`,
      [current.worldId, current.playerId, current.zoneId],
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
    status: 'cancelled' | 'replaced' | 'arrived',
    travelled?: number,
  ): Promise<void> {
    await client.query(
      `UPDATE player_movement_route
          SET status = $3, ended_at_ms = $4, last_advanced_at_ms = $4,
              arrived_at_ms = CASE WHEN $3 = 'arrived' THEN $4 ELSE arrived_at_ms END,
              travelled_milli = COALESCE($5, travelled_milli), updated_at = now()
        WHERE world_id = $1 AND player_id = $2 AND status = 'active'`,
      [current.worldId, current.playerId, status, nowMs, travelled ?? null],
    );
  }

  /**
   * Cierra la ruta activa antes de aplicar otra operación. Si el progreso
   * derivado ya alcanzó la longitud completa, la ruta queda registrada como
   * `arrived` aunque todavía no se haya ejecutado ninguna lectura; `fallback`
   * solo se aplica cuando la ruta sigue avanzando.
   */
  async #closeActiveRoute(
    client: PoolClient,
    current: PlayerStateView,
    nowMs: number,
    progress: { readonly active: boolean; readonly arrived: boolean; readonly travelled: number },
    fallback: 'cancelled' | 'replaced',
  ): Promise<DestinationRouteView | null> {
    if (!progress.active) return await this.#latestRouteView(client, current);
    const status = progress.arrived ? 'arrived' : fallback;
    await this.#endActiveRoute(client, current, nowMs, status, progress.travelled);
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
    /** `true` si hay una ruta activa: su avance ya consumió este intervalo. */
    readonly active: boolean;
    /** `true` si el reloj del servidor ya completó la ruta activa. */
    readonly arrived: boolean;
  }> {
    const row = await this.#activeRouteRow(client, current);
    if (row === null) {
      return {
        position: { x: current.x, y: current.y },
        facing: current.facing,
        travelled: 0,
        active: false,
        arrived: false,
      };
    }
    const view = routeViewOf(row);
    const progress = this.#progressAt(view, nowMs, current.zoneId);
    return {
      position: progress.position,
      facing: progress.facing,
      travelled: progress.travelled,
      active: true,
      arrived: progress.arrived,
    };
  }

  /**
   * Progreso de una ruta en un instante. Depende solo del reloj del servidor y
   * de la ruta persistida: no escribe, no usa el reloj del cliente y nunca
   * retrocede (`Math.max` con el progreso ya guardado).
   */
  #progressAt(
    view: DestinationRouteView,
    nowMs: number,
    zoneId: string,
  ): {
    readonly travelled: number;
    readonly remaining: number;
    readonly arrived: boolean;
    readonly position: PlayerPosition;
    readonly facing: MovementDirection;
  } {
    const elapsed = Math.max(0, nowMs - view.startedAtMs);
    // La velocidad se resuelve contra la zona actual del jugador: una ruta
    // nunca sobrevive a un cambio de zona (changeZone exige que esté inactiva).
    const zone = this.#requireZone(zoneId);
    const computed = Math.floor((zone.speedPerSecond * elapsed) / 1_000);
    const travelled = Math.max(view.travelled, Math.min(view.routeLength, computed));
    const at = positionAlongRoute(view.path, travelled);
    return {
      travelled,
      remaining: Math.max(0, view.routeLength - travelled),
      arrived: travelled >= view.routeLength,
      position: at.position,
      facing: at.facing,
    };
  }

  /**
   * Estado derivado de una lectura: sin bloqueos ni versiones. Solo escribe si
   * la ruta ya llegó, para cerrarla una vez.
   */
  async #deriveState(
    client: PoolClient,
    worldId: string,
    playerId: string,
    current: PlayerStateView,
    nowMs: number,
  ): Promise<PlayerStateView> {
    const view = current.route;
    if (view?.status !== 'active') return current;
    const progress = this.#progressAt(view, nowMs, current.zoneId);
    if (!progress.arrived) {
      return {
        ...current,
        // La posición que se devuelve es la derivada del reloj del servidor;
        // `version` y `sequence` siguen siendo las confirmadas.
        x: progress.position.x,
        y: progress.position.y,
        facing: progress.facing,
        updatedAtMs: nowMs,
        route: {
          ...view,
          travelled: progress.travelled,
          remaining: progress.remaining,
          updatedAtMs: nowMs,
        },
      };
    }
    return await this.#settleArrival(client, worldId, playerId, nowMs);
  }

  /**
   * Cierra una ruta que ya llegó. El bloqueo se toma en el mismo orden que las
   * mutaciones (jugador y después ruta), se revalida con la fila bloqueada y el
   * `UPDATE ... WHERE status = 'active'` garantiza un solo cierre aunque dos
   * instancias de la API consulten a la vez.
   */
  async #settleArrival(
    client: PoolClient,
    worldId: string,
    playerId: string,
    nowMs: number,
  ): Promise<PlayerStateView> {
    const current = viewOf(await this.#lockState(client, worldId, playerId));
    const active = await this.#activeRouteRow(client, current);
    if (active === null) {
      return { ...current, route: await this.#latestRouteView(client, current) };
    }
    const view = routeViewOf(active);
    const progress = this.#progressAt(view, nowMs, current.zoneId);
    if (!progress.arrived) {
      return {
        ...current,
        x: progress.position.x,
        y: progress.position.y,
        facing: progress.facing,
        updatedAtMs: nowMs,
        route: {
          ...view,
          travelled: progress.travelled,
          remaining: progress.remaining,
          updatedAtMs: nowMs,
        },
      };
    }
    const next: PlayerStateView = {
      worldId: current.worldId,
      playerId: current.playerId,
      zoneId: current.zoneId,
      x: progress.position.x,
      y: progress.position.y,
      facing: progress.facing,
      version: current.version + 1,
      // La secuencia es del cliente: una lectura no consume ni reordena
      // intenciones, y el siguiente comando sigue siendo `sequence + 1`.
      sequence: current.sequence,
      updatedAtMs: nowMs,
      route: {
        ...view,
        status: 'arrived',
        travelled: progress.travelled,
        remaining: 0,
        updatedAtMs: nowMs,
        arrivedAtMs: nowMs,
      },
    };
    await this.#endActiveRoute(client, current, nowMs, 'arrived', progress.travelled);
    await this.#persistState(client, next);
    return next;
  }

  /** Aparición idempotente: no reabre ni mueve un estado existente. */
  async #ensureSpawn(
    client: PoolClient,
    worldId: string,
    playerId: string,
    nowMs: number,
  ): Promise<void> {
    if (!this.#defaultZone) throw new TerritoryUnavailable();
    await client.query(
      `INSERT INTO world_player_state
         (world_id, player_id, zone_id, x_milli, y_milli, facing, version, last_sequence, last_move_at_ms)
       VALUES ($1, $2, $3, $4, $5, 'south', 1, 0, $6)
       ON CONFLICT (world_id, player_id) DO NOTHING`,
      [
        worldId,
        playerId,
        this.#defaultZone.id,
        this.#defaultZone.spawn.x,
        this.#defaultZone.spawn.y,
        nowMs,
      ],
    );
  }

  /**
   * READ COMMITTED da una instantánea por sentencia. Separar la posición y la
   * ruta permite combinar una versión anterior con una llegada ya confirmada.
   * Las dos búsquedas usan los índices de ruta activa y reciente por zona.
   */
  async #readState(
    client: PoolClient,
    worldId: string,
    playerId: string,
    nowMs: number,
  ): Promise<PlayerStateView> {
    await this.#ensureSpawn(client, worldId, playerId, nowMs);
    const result = await client.query<PlayerRow & { route: RouteRow | null }>(
      `SELECT p.world_id, p.player_id, p.zone_id, p.x_milli, p.y_milli, p.facing,
              p.version, p.last_sequence, p.last_move_at_ms,
              COALESCE(row_to_json(active_route), row_to_json(recent_route)) AS route
         FROM world_player_state p
         LEFT JOIN LATERAL (
           SELECT ${ROUTE_COLUMNS} FROM player_movement_route
            WHERE world_id = p.world_id AND player_id = p.player_id AND zone_id = p.zone_id
              AND status = 'active'
         ) active_route ON true
         LEFT JOIN LATERAL (
           SELECT ${ROUTE_COLUMNS} FROM player_movement_route
            WHERE world_id = p.world_id AND player_id = p.player_id AND zone_id = p.zone_id
              AND active_route.route_id IS NULL
            ORDER BY started_at_ms DESC, created_at DESC, route_id DESC LIMIT 1
         ) recent_route ON true
        WHERE p.world_id = $1 AND p.player_id = $2`,
      [worldId, playerId],
    );
    const row = result.rows[0];
    if (row === undefined) {
      throw new Error('no se pudo leer el estado del jugador');
    }
    this.#requireZone(row.zone_id);
    return viewOf(row, row.route === null ? null : routeViewOf(row.route));
  }

  /** Lectura con bloqueo de fila; la usan las mutaciones y el cierre de llegada. */
  async #lockState(client: PoolClient, worldId: string, playerId: string): Promise<PlayerRow> {
    const result = await client.query<PlayerRow>(
      `SELECT world_id, player_id, zone_id, x_milli, y_milli, facing, version,
              last_sequence, last_move_at_ms
         FROM world_player_state
        WHERE world_id = $1 AND player_id = $2
        FOR UPDATE`,
      [worldId, playerId],
    );
    const row = result.rows[0];
    if (row === undefined) {
      throw new Error('no se pudo leer el estado del jugador');
    }
    this.#requireZone(row.zone_id);
    return row;
  }

  async #ensureState(
    client: PoolClient,
    worldId: string,
    playerId: string,
    nowMs: number,
  ): Promise<PlayerRow> {
    await this.#ensureSpawn(client, worldId, playerId, nowMs);
    return await this.#lockState(client, worldId, playerId);
  }
}
