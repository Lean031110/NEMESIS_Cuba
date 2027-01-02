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
import {
  ADMINISTRATIVE_CATALOG,
  municipalityByCode,
  planNationalRoute,
  validateBuildingAccess,
  validateInteriorExit,
} from '@nemesis/geography';
import { havanaParts } from '@nemesis/domain';
import type {
  CancelDestinationRequest,
  DestinationOutcome,
  DestinationRequest,
  InteriorEntryRequest,
  InteriorExitRequest,
  InteriorOutcome,
  DestinationRouteStatus,
  DestinationRouteView,
  MoveOutcome,
  MovementRequest,
  MovementService,
  PlayerStateView,
  TravelOutcome,
  TravelRequest,
} from './movement.js';
import {
  INTERIOR_EXIT_RADIUS_UNITS,
  interiorIdForScene,
  interiorLocalPoint,
  interiorSceneId,
  movementZoneFor,
  resolveInterior,
  zoneViewFor,
} from './geography-zone.js';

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
  x_milli: string | number;
  y_milli: string | number;
  facing: MovementDirection;
  version: string | number;
  last_sequence: string | number;
  last_move_at_ms: string | number;
  municipality_code: string;
  scene_id: string;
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
  const zone = zoneViewFor(row.municipality_code, row.scene_id);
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
    ...(zone === null ? {} : { zone }),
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

function hashTravelIntent(
  destination: string,
  mode: string,
  sequence: number,
  expectedVersion: number,
): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        format: 'travel-intent-v1',
        destination,
        mode,
        sequence,
        expectedVersion,
      }),
      'utf8',
    )
    .digest('hex');
}

function hashInteriorIntent(
  action: 'enter' | 'exit',
  subject: string,
  sequence: number,
  expectedVersion: number,
): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        format: 'interior-intent-v1',
        action,
        subject,
        sequence,
        expectedVersion,
      }),
      'utf8',
    )
    .digest('hex');
}

function minuteOfDayInHavana(nowMs: number): number {
  const parts = havanaParts(nowMs);
  return Number(parts.hour) * 60 + Number(parts.minute);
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
      const row = await this.#readState(client, worldId, playerId, nowMs);
      const derived = await this.#deriveState(client, worldId, playerId, viewOf(row), nowMs);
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
      const result = moveWithinZone(
        this.#movementZone(current),
        before.position,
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
        ...(current.zone === undefined ? {} : { zone: current.zone }),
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
      const zone = this.#movementZone(current);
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
        ...(current.zone === undefined ? {} : { zone: current.zone }),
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
        x: before.position.x,
        y: before.position.y,
        facing: before.facing,
        version: current.version + 1,
        sequence: request.sequence,
        updatedAtMs: request.nowMs,
        route: cancelledRoute,
        ...(current.zone === undefined ? {} : { zone: current.zone }),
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
   * Viaje autoritativo entre municipios. El cliente solo envía el código de
   * destino y el modo; el servidor comprueba la ruta nacional, cierra la ruta
   * local activa y mueve al personaje al punto de aparición del paquete de
   * destino en la misma transacción que incrementa la versión.
   */
  async travel(request: TravelRequest): Promise<TravelOutcome> {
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
      const fromCode = current.zone?.municipalityCode ?? '2301';
      const hash = hashTravelIntent(
        request.destination,
        request.mode,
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
        return { kind: 'version_conflict', state: await this.#lastRouteView(client, current) };
      }
      if (request.sequence !== current.sequence + 1) {
        await client.query('ROLLBACK');
        return { kind: 'sequence_conflict', state: await this.#lastRouteView(client, current) };
      }
      if (fromCode === request.destination) {
        await client.query('ROLLBACK');
        return { kind: 'invalid', reason: 'same_zone' };
      }
      const fromRecord = ADMINISTRATIVE_CATALOG.byCode.get(fromCode);
      const toRecord = ADMINISTRATIVE_CATALOG.byCode.get(request.destination);
      if (
        fromRecord === undefined ||
        toRecord === undefined ||
        (toRecord.type !== 'municipality' && toRecord.type !== 'special-municipality')
      ) {
        await client.query('ROLLBACK');
        return { kind: 'invalid', reason: 'unknown_municipality' };
      }
      const plan = planNationalRoute(fromRecord.id, toRecord.id, request.mode);
      if (!plan.ok) {
        await client.query('ROLLBACK');
        return {
          kind: 'invalid',
          reason: plan.reason === 'invalid-mode' ? 'invalid_mode' : 'unreachable',
        };
      }
      const pkg = municipalityByCode(request.destination);
      const targetZone =
        pkg === null ? null : movementZoneFor(request.destination, pkg.manifest.sceneId);
      const targetView =
        pkg === null ? null : zoneViewFor(request.destination, pkg.manifest.sceneId);
      if (pkg === null || targetZone === null || targetView === null) {
        await client.query('ROLLBACK');
        return { kind: 'invalid', reason: 'unknown_municipality' };
      }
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
      const nextVersion = current.version + 1;
      const next: PlayerStateView = {
        worldId: current.worldId,
        playerId: current.playerId,
        x: targetZone.spawn.x,
        y: targetZone.spawn.y,
        facing: current.facing,
        version: nextVersion,
        sequence: request.sequence,
        updatedAtMs: request.nowMs,
        route: cancelled,
        zone: targetView,
      };
      await this.#persistState(client, next);
      await client.query(
        `INSERT INTO player_movement_event
           (world_id, player_id, sequence, state_version, direction,
            from_x_milli, from_y_milli, to_x_milli, to_y_milli, distance_milli, elapsed_ms)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 0, 0)`,
        [
          current.worldId,
          current.playerId,
          request.sequence,
          nextVersion,
          current.facing,
          before.position.x,
          before.position.y,
          next.x,
          next.y,
        ],
      );
      await client.query(
        `INSERT INTO player_geography_travel
           (world_id, player_id, travel_id, sequence, state_version,
            from_municipality_code, to_municipality_code, mode,
            distance_units, duration_minutes, transport_kinds)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          current.worldId,
          current.playerId,
          randomUUID(),
          request.sequence,
          nextVersion,
          fromCode,
          request.destination,
          request.mode,
          plan.plan.totalDistanceUnits,
          plan.plan.totalMinutes,
          plan.plan.transportKinds,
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

  /**
   * Entrada autoritativa a un interior. El servidor comprueba que la escena
   * actual es municipal, que el jugador está junto al acceso, que el edificio
   * está abierto y que existe el plano. La posición pasa a miliunidades
   * locales del interior en la misma transacción que la versión.
   */
  async enterInterior(request: InteriorEntryRequest): Promise<InteriorOutcome> {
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
      const hash = hashInteriorIntent(
        'enter',
        request.buildingId,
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
        return { kind: 'version_conflict', state: await this.#lastRouteView(client, current) };
      }
      if (request.sequence !== current.sequence + 1) {
        await client.query('ROLLBACK');
        return { kind: 'sequence_conflict', state: await this.#lastRouteView(client, current) };
      }
      const sceneId = current.zone?.sceneId ?? FIRST_NEIGHBORHOOD.id;
      if (interiorIdForScene(sceneId) !== null) {
        await client.query('ROLLBACK');
        return { kind: 'invalid', reason: 'already_inside' };
      }
      const municipalityCode = current.zone?.municipalityCode ?? '2301';
      const pkg = municipalityByCode(municipalityCode);
      if (pkg === null || sceneId === FIRST_NEIGHBORHOOD.id) {
        await client.query('ROLLBACK');
        return { kind: 'invalid', reason: 'not_in_municipality' };
      }
      if (await isResting(client, current, request.nowMs)) {
        await client.query('ROLLBACK');
        return { kind: 'invalid', reason: 'resting' };
      }
      const before = await this.#routePositionAt(client, current, request.nowMs);
      const access = validateBuildingAccess(pkg, {
        buildingId: request.buildingId,
        actorPoint: { x: before.position.x / 1_000, y: before.position.y / 1_000 },
        // La autorización residencial exige una relación que este endpoint no
        // concede: solo se abren edificios públicos.
        authorized: false,
        minuteOfDay: minuteOfDayInHavana(request.nowMs),
      });
      if (!access.ok) {
        await client.query('ROLLBACK');
        return { kind: 'invalid', reason: access.reason };
      }
      const targetSceneId = interiorSceneId(access.interiorId);
      const targetZone = movementZoneFor(municipalityCode, targetSceneId);
      const targetView = zoneViewFor(municipalityCode, targetSceneId);
      if (targetZone === null || targetView === null) {
        await client.query('ROLLBACK');
        return { kind: 'invalid', reason: 'missing-interior' };
      }
      const cancelled = await this.#closeActiveRoute(
        client,
        current,
        request.nowMs,
        before,
        'cancelled',
      );
      const nextVersion = current.version + 1;
      const next: PlayerStateView = {
        worldId: current.worldId,
        playerId: current.playerId,
        x: targetZone.spawn.x,
        y: targetZone.spawn.y,
        facing: current.facing,
        version: nextVersion,
        sequence: request.sequence,
        updatedAtMs: request.nowMs,
        route: cancelled,
        zone: targetView,
      };
      await this.#persistState(client, next);
      await client.query(
        `INSERT INTO player_movement_event
           (world_id, player_id, sequence, state_version, direction,
            from_x_milli, from_y_milli, to_x_milli, to_y_milli, distance_milli, elapsed_ms)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 0, 0)`,
        [
          current.worldId,
          current.playerId,
          request.sequence,
          nextVersion,
          current.facing,
          before.position.x,
          before.position.y,
          next.x,
          next.y,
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

  /**
   * Salida autoritativa del interior. Solo se permite junto a la puerta
   * exterior y devuelve al jugador al acceso del edificio en el municipio.
   */
  async exitInterior(request: InteriorExitRequest): Promise<InteriorOutcome> {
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
      const hash = hashInteriorIntent(
        'exit',
        current.zone?.sceneId ?? '',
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
        return { kind: 'version_conflict', state: await this.#lastRouteView(client, current) };
      }
      if (request.sequence !== current.sequence + 1) {
        await client.query('ROLLBACK');
        return { kind: 'sequence_conflict', state: await this.#lastRouteView(client, current) };
      }
      const sceneId = current.zone?.sceneId ?? FIRST_NEIGHBORHOOD.id;
      const interiorId = interiorIdForScene(sceneId);
      if (interiorId === null) {
        await client.query('ROLLBACK');
        return { kind: 'invalid', reason: 'not_inside' };
      }
      const municipalityCode = current.zone?.municipalityCode ?? '2301';
      const resolved = resolveInterior(municipalityCode, sceneId);
      if (resolved === null) {
        await client.query('ROLLBACK');
        return { kind: 'invalid', reason: 'missing-interior' };
      }
      if (await isResting(client, current, request.nowMs)) {
        await client.query('ROLLBACK');
        return { kind: 'invalid', reason: 'resting' };
      }
      const before = await this.#routePositionAt(client, current, request.nowMs);
      const localExit = interiorLocalPoint(resolved.interior, resolved.interior.exit);
      const exitDistance = Math.hypot(
        before.position.x - localExit.x,
        before.position.y - localExit.y,
      );
      if (exitDistance > INTERIOR_EXIT_RADIUS_UNITS * 1_000) {
        await client.query('ROLLBACK');
        return { kind: 'invalid', reason: 'too_far' };
      }
      const exit = validateInteriorExit(resolved.pkg, interiorId);
      if (!exit.ok) {
        await client.query('ROLLBACK');
        return { kind: 'invalid', reason: exit.reason };
      }
      const targetZone = movementZoneFor(municipalityCode, resolved.pkg.manifest.sceneId);
      const targetView = zoneViewFor(municipalityCode, resolved.pkg.manifest.sceneId);
      if (targetZone === null || targetView === null) {
        await client.query('ROLLBACK');
        return { kind: 'invalid', reason: 'missing-municipality' };
      }
      const cancelled = await this.#closeActiveRoute(
        client,
        current,
        request.nowMs,
        before,
        'cancelled',
      );
      const nextVersion = current.version + 1;
      const next: PlayerStateView = {
        worldId: current.worldId,
        playerId: current.playerId,
        x: Math.round(exit.point.x * 1_000),
        y: Math.round(exit.point.y * 1_000),
        facing: current.facing,
        version: nextVersion,
        sequence: request.sequence,
        updatedAtMs: request.nowMs,
        route: cancelled,
        zone: targetView,
      };
      await this.#persistState(client, next);
      await client.query(
        `INSERT INTO player_movement_event
           (world_id, player_id, sequence, state_version, direction,
            from_x_milli, from_y_milli, to_x_milli, to_y_milli, distance_milli, elapsed_ms)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 0, 0)`,
        [
          current.worldId,
          current.playerId,
          request.sequence,
          nextVersion,
          current.facing,
          before.position.x,
          before.position.y,
          next.x,
          next.y,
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

  #movementZone(current: PlayerStateView): MovementZone {
    const zone = current.zone;
    if (zone === undefined) return this.#zone;
    return movementZoneFor(zone.municipalityCode, zone.sceneId) ?? this.#zone;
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
              last_sequence = $7, last_move_at_ms = $8,
              municipality_code = $9, scene_id = $10, updated_at = now()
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
        next.zone?.municipalityCode ?? '2301',
        next.zone?.sceneId ?? FIRST_NEIGHBORHOOD.id,
      ],
    );
  }

  async #activeRouteRow(
    client: PoolClient,
    current: PlayerStateView,
    lock = true,
  ): Promise<RouteRow | null> {
    const result = await client.query<RouteRow>(
      `SELECT ${ROUTE_COLUMNS} FROM player_movement_route
        WHERE world_id = $1 AND player_id = $2 AND status = 'active'${lock ? '\n        FOR UPDATE' : ''}`,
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
        ORDER BY started_at_ms DESC, created_at DESC, route_id DESC LIMIT 1`,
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
    const progress = this.#progressAt(view, nowMs, this.#movementZone(current).speedPerSecond);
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
    speedPerSecond: number = this.#zone.speedPerSecond,
  ): {
    readonly travelled: number;
    readonly remaining: number;
    readonly arrived: boolean;
    readonly position: PlayerPosition;
    readonly facing: MovementDirection;
  } {
    const elapsed = Math.max(0, nowMs - view.startedAtMs);
    const computed = Math.floor((speedPerSecond * elapsed) / 1_000);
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
    const active = await this.#activeRouteRow(client, current, false);
    if (active === null) {
      return { ...current, route: await this.#latestRouteView(client, current) };
    }
    const view = routeViewOf(active);
    const progress = this.#progressAt(view, nowMs, this.#movementZone(current).speedPerSecond);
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
    const active = await this.#activeRouteRow(client, current, true);
    if (active === null) {
      return { ...current, route: await this.#latestRouteView(client, current) };
    }
    const view = routeViewOf(active);
    const progress = this.#progressAt(view, nowMs, this.#movementZone(current).speedPerSecond);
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
      ...(current.zone === undefined ? {} : { zone: current.zone }),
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
    await client.query(
      `INSERT INTO world_player_state
         (world_id, player_id, x_milli, y_milli, facing, version, last_sequence, last_move_at_ms,
          municipality_code, scene_id)
       VALUES ($1, $2, $3, $4, 'south', 1, 0, $5, $6, $7)
       ON CONFLICT (world_id, player_id) DO NOTHING`,
      [
        worldId,
        playerId,
        this.#zone.spawn.x,
        this.#zone.spawn.y,
        nowMs,
        '2301',
        FIRST_NEIGHBORHOOD.id,
      ],
    );
  }

  /** Lectura sin bloqueo de la fila del jugador. */
  async #readState(
    client: PoolClient,
    worldId: string,
    playerId: string,
    nowMs: number,
  ): Promise<PlayerRow> {
    await this.#ensureSpawn(client, worldId, playerId, nowMs);
    const result = await client.query<PlayerRow>(
      `SELECT world_id, player_id, x_milli, y_milli, facing, version,
              last_sequence, last_move_at_ms, municipality_code, scene_id
         FROM world_player_state
        WHERE world_id = $1 AND player_id = $2`,
      [worldId, playerId],
    );
    const row = result.rows[0];
    if (row === undefined) {
      throw new Error('no se pudo leer el estado del jugador');
    }
    return row;
  }

  /** Lectura con bloqueo de fila; la usan las mutaciones y el cierre de llegada. */
  async #lockState(client: PoolClient, worldId: string, playerId: string): Promise<PlayerRow> {
    const result = await client.query<PlayerRow>(
      `SELECT world_id, player_id, x_milli, y_milli, facing, version,
              last_sequence, last_move_at_ms, municipality_code, scene_id
         FROM world_player_state
        WHERE world_id = $1 AND player_id = $2
        FOR UPDATE`,
      [worldId, playerId],
    );
    const row = result.rows[0];
    if (row === undefined) {
      throw new Error('no se pudo leer el estado del jugador');
    }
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
