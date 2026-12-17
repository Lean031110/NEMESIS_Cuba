import type { Pool } from 'pg';
import type { Siesta } from '@nemesis/domain';

/**
 * Reloj mundial continuo (NC-101).
 *
 * El tiempo del mundo avanza siempre 1:1 con el tiempo real del servidor. No
 * existe pausa global ni individual. Las anclas (`epoch_ms`, `last_real_ms`)
 * son estables y el máximo publicado se persiste de forma monotónica bajo
 * bloqueo de fila: un reinicio, una lectura concurrente o una réplica atrasada
 * nunca hacen retroceder el reloj.
 *
 * `pausedAtMs` y `pauseReason` se conservan en el tipo solo como lectura de
 * filas históricas (0031 las normaliza a NULL) y nunca alteran el cálculo.
 */
export interface ClockRow {
  readonly worldId: string;
  readonly epochMs: number;
  readonly lastRealMs: number;
  readonly tickMs: number;
  /** @deprecated Solo compatibilidad de lectura; siempre null tras 0031. */
  readonly pausedAtMs: number | null;
  /** @deprecated Solo compatibilidad de lectura; siempre null tras 0031. */
  readonly pauseReason: string | null;
  readonly version: number;
  readonly maxPublishedMs?: number;
}

export interface ClockView {
  readonly worldId: string;
  readonly worldTimeMs: number;
  readonly tick: number;
  readonly tickMs: number;
  /** @deprecated El mundo nunca se pausa (NC-101). Siempre false. */
  readonly paused: boolean;
  /** @deprecated Siempre null. */
  readonly pausedAtMs: null;
  /** @deprecated Siempre null. */
  readonly pauseReason: null;
  readonly maxPublishedMs: number;
  readonly version: number;
}

/** Tiempo continuo: un segundo real es un segundo de mundo. */
export function worldTimeAt(row: ClockRow, nowMs: number): number {
  return row.epochMs + Math.max(0, nowMs - row.lastRealMs);
}

export function tickAt(worldTimeMs: number, tickMs: number): number {
  return Math.floor(worldTimeMs / tickMs);
}

export interface CharacterTimeState {
  readonly siesta: Siesta | null;
  readonly timeOffsetMs?: number;
  readonly siestaWorldStartMs?: number | null;
}

/**
 * Todos los personajes observan el mismo tiempo mundial. La siesta es una
 * actividad de 30 s reales y no congela ni desplaza la hora del personaje.
 */
export function characterWorldTimeAt(
  row: ClockRow,
  nowMs: number,
  _state?: CharacterTimeState,
): number {
  return Math.max(0, worldTimeAt(row, nowMs));
}

interface ClockDbRow {
  world_id: string;
  epoch_ms: string;
  last_real_ms: string;
  tick_ms: string;
  paused_at_ms: string | null;
  pause_reason: string | null;
  version: string;
  max_published_ms: string | null;
}

function toRow(row: ClockDbRow): ClockRow {
  const maxPublishedMs = row.max_published_ms === null ? undefined : Number(row.max_published_ms);
  return {
    worldId: row.world_id,
    epochMs: Number(row.epoch_ms),
    lastRealMs: Number(row.last_real_ms),
    tickMs: Number(row.tick_ms),
    pausedAtMs: row.paused_at_ms === null ? null : Number(row.paused_at_ms),
    pauseReason: row.pause_reason,
    version: Number(row.version),
    ...(maxPublishedMs === undefined ? {} : { maxPublishedMs }),
  };
}

function monotonicWorldTime(row: ClockRow, nowMs: number): number {
  const candidate = worldTimeAt(row, nowMs);
  return Math.max(row.maxPublishedMs ?? candidate, candidate);
}

function toView(row: ClockRow, nowMs: number): ClockView {
  const worldTimeMs = monotonicWorldTime(row, nowMs);
  return {
    worldId: row.worldId,
    worldTimeMs,
    tick: tickAt(worldTimeMs, row.tickMs),
    tickMs: row.tickMs,
    paused: false,
    pausedAtMs: null,
    pauseReason: null,
    maxPublishedMs: Math.max(row.maxPublishedMs ?? worldTimeMs, worldTimeMs),
    version: row.version,
  };
}

const SELECT_CLOCK = `SELECT world_id, epoch_ms, last_real_ms, tick_ms, paused_at_ms,
                             pause_reason, version, max_published_ms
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
      `INSERT INTO game_world_clock (world_id, epoch_ms, last_real_ms, tick_ms, max_published_ms)
       VALUES ($1, $2, $2, $3, $2)
       ON CONFLICT (world_id) DO NOTHING`,
      [worldId, nowMs, this.#tickMs],
    );
  }

  /** Lectura sin avanzar el máximo publicado (para usos internos de solo lectura). */
  async row(worldId: string, nowMs: number): Promise<ClockRow> {
    await this.ensure(worldId, nowMs);
    const result = await this.#pool.query<ClockDbRow>(SELECT_CLOCK, [worldId]);
    const row = result.rows[0];
    if (row === undefined) throw new Error('reloj del mundo no disponible');
    return toRow(row);
  }

  /**
   * Lectura autoritativa del reloj. Serializa por fila y confirma el máximo
   * publicado antes de responder. Si el commit falla, no se publica la muestra.
   */
  async get(worldId: string, nowMs: number): Promise<ClockView> {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO game_world_clock (world_id, epoch_ms, last_real_ms, tick_ms, max_published_ms)
         VALUES ($1, $2, $2, $3, $2)
         ON CONFLICT (world_id) DO NOTHING`,
        [worldId, nowMs, this.#tickMs],
      );
      const result = await client.query<ClockDbRow>(`${SELECT_CLOCK} FOR UPDATE`, [worldId]);
      const current = result.rows[0];
      if (current === undefined) throw new Error('reloj del mundo no disponible');
      const row = toRow(current);
      const published = Math.max(row.maxPublishedMs ?? 0, worldTimeAt(row, nowMs));
      let nextVersion = row.version;
      if (published !== row.maxPublishedMs) {
        const updated = await client.query<{ version: string }>(
          `UPDATE game_world_clock
              SET max_published_ms = $2, version = version + 1, updated_at = now()
            WHERE world_id = $1
            RETURNING version`,
          [worldId, published],
        );
        nextVersion = Number(updated.rows[0]?.version ?? row.version + 1);
      }
      await client.query('COMMIT');
      return toView({ ...row, maxPublishedMs: published, version: nextVersion }, nowMs);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
}
