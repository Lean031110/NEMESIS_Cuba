/**
 * Persistencia del movimiento autoritativo (P2).
 *
 * Toda la operación (estado + evento + clave de idempotencia) ocurre en una
 * sola transacción con la fila del jugador bloqueada (`FOR UPDATE`). El
 * servidor calcula la posición con el reloj que se le pasa; no confía en
 * coordenadas, velocidad ni tiempo del cliente.
 */
import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import {
  FIRST_NEIGHBORHOOD,
  moveWithinZone,
  type MovementDirection,
  type MovementZone,
} from '@nemesis/domain';
import type { MoveOutcome, MovementRequest, MovementService, PlayerStateView } from './movement.js';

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

function asSafeInt(value: string | number, label: string): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isSafeInteger(parsed)) {
    throw new Error(`${label} no es un entero seguro: ${String(value)}`);
  }
  return parsed;
}

function viewOf(row: PlayerRow): PlayerStateView {
  return {
    worldId: row.world_id,
    playerId: row.player_id,
    x: asSafeInt(row.x_milli, 'x_milli'),
    y: asSafeInt(row.y_milli, 'y_milli'),
    facing: row.facing,
    version: asSafeInt(row.version, 'version'),
    sequence: asSafeInt(row.last_sequence, 'last_sequence'),
    updatedAtMs: asSafeInt(row.last_move_at_ms, 'last_move_at_ms'),
  };
}

/**
 * Huella de la intención idempotente.
 *
 * La versión esperada forma parte de la solicitud: reutilizar la misma clave
 * con otro `If-Match` no es la misma petición y debe ser 409, no una repetición
 * silenciosa. `format` permite evolucionar el contrato sin reinterpretar claves
 * ya guardadas con una huella anterior.
 */
const INTENT_FORMAT = 'movement-intent-v2';

function hashIntent(
  direction: MovementDirection,
  sequence: number,
  expectedVersion: number,
): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        format: INTENT_FORMAT,
        direction,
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
  /** Zona de prueba; inyectable para pruebas de límites y colisiones. */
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
      await client.query('COMMIT');
      return viewOf(row);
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
        return { kind: 'version_conflict', state: current };
      }

      if (request.sequence !== current.sequence + 1) {
        await client.query('ROLLBACK');
        return { kind: 'sequence_conflict', state: current };
      }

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
      };

      await client.query(
        `UPDATE world_player_state
            SET x_milli = $3,
                y_milli = $4,
                facing = $5,
                version = $6,
                last_sequence = $7,
                last_move_at_ms = $8,
                updated_at = now()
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

      await client.query(
        `INSERT INTO player_movement_command
           (world_id, player_id, idempotency_key, request_hash, result)
         VALUES ($1, $2, $3, $4, $5::jsonb)`,
        [current.worldId, current.playerId, request.idempotencyKey, hash, JSON.stringify(next)],
      );

      await client.query('COMMIT');
      return { kind: 'moved', state: next, replayed: false };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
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
