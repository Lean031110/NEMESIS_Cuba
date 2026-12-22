import type { Pool } from 'pg';

export interface ClockRow {
  readonly worldId: string;
  readonly epochMs: number;
  readonly lastRealMs: number;
  readonly tickMs: number;
  readonly version: number;
}

export interface ClockView {
  readonly worldId: string;
  readonly worldTimeMs: number;
  readonly tick: number;
  readonly tickMs: number;
  readonly version: number;
}

/**
 * Tiempo del mundo en `nowMs`. Escala 1:1 con el reloj real del servidor y no
 * admite pausa: el tiempo transcurre durante desconexiones, reinicios,
 * mantenimiento y siestas. Un reloj atrasado nunca hace retroceder el mundo.
 */
export function worldTimeAt(row: ClockRow, nowMs: number): number {
  return row.epochMs + Math.max(0, nowMs - row.lastRealMs);
}

export function tickAt(worldTimeMs: number, tickMs: number): number {
  return Math.floor(worldTimeMs / tickMs);
}

interface ClockDbRow {
  world_id: string;
  epoch_ms: string;
  last_real_ms: string;
  tick_ms: string;
  version: string;
}

function toRow(row: ClockDbRow): ClockRow {
  return {
    worldId: row.world_id,
    epochMs: Number(row.epoch_ms),
    lastRealMs: Number(row.last_real_ms),
    tickMs: Number(row.tick_ms),
    version: Number(row.version),
  };
}

function toView(row: ClockRow, nowMs: number): ClockView {
  const worldTimeMs = worldTimeAt(row, nowMs);
  return {
    worldId: row.worldId,
    worldTimeMs,
    tick: tickAt(worldTimeMs, row.tickMs),
    tickMs: row.tickMs,
    version: row.version,
  };
}

const SELECT_CLOCK = `SELECT world_id, epoch_ms, last_real_ms, tick_ms, version
                      FROM game_world_clock WHERE world_id = $1`;

export class WorldClockStore {
  readonly #pool: Pool;
  readonly #tickMs: number;

  constructor(options: { pool: Pool; tickMs?: number }) {
    this.#pool = options.pool;
    this.#tickMs = options.tickMs ?? 60_000;
    if (!Number.isSafeInteger(this.#tickMs) || this.#tickMs <= 0) {
      throw new Error('tickMs debe ser un entero positivo');
    }
  }

  async ensure(worldId: string, nowMs: number): Promise<void> {
    await this.#pool.query(
      `INSERT INTO game_world_clock (world_id, epoch_ms, last_real_ms, tick_ms)
       VALUES ($1, $2, $2, $3)
       ON CONFLICT (world_id) DO NOTHING`,
      [worldId, nowMs, this.#tickMs],
    );
  }

  async row(worldId: string, nowMs: number): Promise<ClockRow> {
    await this.ensure(worldId, nowMs);
    const result = await this.#pool.query<ClockDbRow>(SELECT_CLOCK, [worldId]);
    const row = result.rows[0];
    if (row === undefined) throw new Error('reloj del mundo no disponible');
    return toRow(row);
  }

  async get(worldId: string, nowMs: number): Promise<ClockView> {
    return toView(await this.row(worldId, nowMs), nowMs);
  }
}
