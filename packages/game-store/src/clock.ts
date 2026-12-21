import type { Pool } from 'pg';
import type { Siesta } from '@nemesis/domain';

export interface ClockRow {
  readonly worldId: string;
  readonly epochMs: number;
  readonly lastRealMs: number;
  readonly tickMs: number;
  readonly pausedAtMs: number | null;
  readonly pauseReason: string | null;
  readonly version: number;
}

export interface ClockView {
  readonly worldId: string;
  readonly worldTimeMs: number;
  readonly tick: number;
  readonly tickMs: number;
  readonly paused: boolean;
  readonly pausedAtMs: number | null;
  readonly pauseReason: string | null;
  readonly version: number;
}

export function worldTimeAt(row: ClockRow, nowMs: number): number {
  return row.epochMs + Math.max(0, nowMs - row.lastRealMs);
}

export function tickAt(worldTimeMs: number, tickMs: number): number {
  return Math.floor(worldTimeMs / tickMs);
}

export interface CharacterTimeState {
  readonly siesta: Siesta | null;
  readonly timeOffsetMs: number;
  readonly siestaWorldStartMs: number | null;
}

/** Adaptador para consumidores anteriores a NC-101. */
export function characterWorldTimeAt(
  row: ClockRow,
  nowMs: number,
  _state: CharacterTimeState,
): number {
  return worldTimeAt(row, nowMs);
}

interface ClockDbRow {
  world_id: string;
  epoch_ms: string;
  last_real_ms: string;
  tick_ms: string;
  paused_at_ms: string | null;
  pause_reason: string | null;
  version: string;
}

function toRow(row: ClockDbRow): ClockRow {
  return {
    worldId: row.world_id,
    epochMs: Number(row.epoch_ms),
    lastRealMs: Number(row.last_real_ms),
    tickMs: Number(row.tick_ms),
    pausedAtMs: row.paused_at_ms === null ? null : Number(row.paused_at_ms),
    pauseReason: row.pause_reason,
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
    paused: false,
    pausedAtMs: null,
    pauseReason: null,
    version: row.version,
  };
}

// Conservar el ancla máxima incluso al cambiar de proceso o retroceder la hora del host.
// Actualizar ambas coordenadas juntas preserva la pendiente 1:1 y el origen histórico.
export const CHECKPOINT_CLOCK = `INSERT INTO game_world_clock AS c (world_id, epoch_ms, last_real_ms, tick_ms)
       VALUES ($1, $2, $2, $3)
       ON CONFLICT (world_id) DO UPDATE
       SET epoch_ms = c.epoch_ms + (EXCLUDED.last_real_ms - c.last_real_ms),
           last_real_ms = EXCLUDED.last_real_ms, updated_at = now()
       WHERE EXCLUDED.last_real_ms > c.last_real_ms`;

const SELECT_CLOCK = `SELECT world_id, epoch_ms, last_real_ms, tick_ms, paused_at_ms,
                             pause_reason, version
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
    await this.#pool.query(CHECKPOINT_CLOCK, [worldId, nowMs, this.#tickMs]);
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

  /** Compatibilidad: estas operaciones devuelven el estado real sin detenerlo. */
  async pause(worldId: string, nowMs: number, _reason: string): Promise<ClockView> {
    return this.get(worldId, nowMs);
  }
  async resume(worldId: string, nowMs: number): Promise<ClockView> {
    return this.get(worldId, nowMs);
  }
}
