import { insertAudit, type AppendAuditInput } from './audit.js';
import type { Pool, PoolClient } from 'pg';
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
  if (row.pausedAtMs !== null) return row.epochMs;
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

/**
 * Tiempo del mundo visto por un personaje. Durante la siesta queda congelado en
 * el instante de inicio; al completarla se descuenta el tiempo ya acumulado y la
 * ventana se conserva en `timeOffsetMs`.
 */
export function characterWorldTimeAt(
  row: ClockRow,
  nowMs: number,
  state: CharacterTimeState,
): number {
  if (state.siesta !== null && state.siestaWorldStartMs !== null) {
    return Math.max(0, state.siestaWorldStartMs - state.timeOffsetMs);
  }
  const world = row.pausedAtMs !== null ? row.epochMs : worldTimeAt(row, nowMs);
  return Math.max(0, world - state.timeOffsetMs);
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
    paused: row.pausedAtMs !== null,
    pausedAtMs: row.pausedAtMs,
    pauseReason: row.pauseReason,
    version: row.version,
  };
}

const SELECT_CLOCK = `SELECT world_id, epoch_ms, last_real_ms, tick_ms, paused_at_ms,
                             pause_reason, version
                      FROM game_world_clock WHERE world_id = $1`;

// Inspect both records after acquiring the world lock, using a fresh READ COMMITTED snapshot.
async function requirePauseHistory(db: Pool | PoolClient, row: ClockDbRow): Promise<void> {
  const open = (
    await db.query<{ clock_version: string; start_ms: string }>(
      'SELECT clock_version,start_ms FROM game_clock_pause WHERE world_id=$1 AND end_ms IS NULL',
      [row.world_id],
    )
  ).rows[0];
  if (
    row.paused_at_ms === null
      ? open !== undefined
      : !open || open.clock_version !== row.version || open.start_ms !== row.paused_at_ms
  )
    throw new Error('Historial de pausas incoherente: detener los escritores antes de liquidar');
}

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
    await this.#ensureWithClient(this.#pool, worldId, nowMs);
  }

  async row(worldId: string, nowMs: number): Promise<ClockRow> {
    return this.read(this.#pool, worldId, nowMs, false);
  }

  async read(
    db: Pool | PoolClient,
    worldId: string,
    nowMs: number,
    lock: boolean,
  ): Promise<ClockRow> {
    await this.#ensureWithClient(db, worldId, nowMs);
    const result = await db.query<ClockDbRow>(SELECT_CLOCK + (lock ? ' FOR SHARE' : ''), [worldId]);
    const row = result.rows[0];
    if (row === undefined) throw new Error('reloj del mundo no disponible');
    if (lock) await requirePauseHistory(db, row);
    return toRow(row);
  }

  async get(worldId: string, nowMs: number): Promise<ClockView> {
    return toView(await this.row(worldId, nowMs), nowMs);
  }

  async pause(
    worldId: string,
    nowMs: number,
    reason: string,
    adminActor?: string,
  ): Promise<ClockView> {
    return this.#mutate(
      worldId,
      nowMs,
      (row, nowMs) => {
        if (row.pausedAtMs !== null) return row;
        return {
          ...row,
          epochMs: worldTimeAt(row, nowMs),
          lastRealMs: nowMs,
          pausedAtMs: nowMs,
          pauseReason: reason,
          version: row.version + 1,
        };
      },
      adminActor === undefined
        ? undefined
        : {
            worldId,
            actorId: adminActor,
            actorKind: 'admin',
            action: 'game.world_clock.pause',
            subject: worldId,
            details: { reason },
          },
    );
  }

  async resume(worldId: string, nowMs: number, adminActor?: string): Promise<ClockView> {
    return this.#mutate(
      worldId,
      nowMs,
      (row, nowMs) => {
        if (row.pausedAtMs === null) return row;
        return {
          ...row,
          lastRealMs: nowMs,
          pausedAtMs: null,
          pauseReason: null,
          version: row.version + 1,
        };
      },
      adminActor === undefined
        ? undefined
        : {
            worldId,
            actorId: adminActor,
            actorKind: 'admin',
            action: 'game.world_clock.resume',
            subject: worldId,
          },
    );
  }

  async #mutate(
    worldId: string,
    nowMs: number,
    change: (row: ClockRow, nowMs: number) => ClockRow,
    audit?: AppendAuditInput,
  ): Promise<ClockView> {
    const client = await this.#pool.connect();
    let discard = false;
    try {
      await client.query('BEGIN');
      await this.#ensureWithClient(client, worldId, nowMs);
      const result = await client.query<ClockDbRow>(`${SELECT_CLOCK} FOR UPDATE`, [worldId]);
      const current = result.rows[0];
      if (current === undefined) throw new Error('reloj del mundo no disponible');
      await requirePauseHistory(client, current);
      // A life transaction holding FOR SHARE may have committed a later
      // observation while this request waited. Never backdate a transition
      // into an interval already settled by that transaction.
      const checkpoint = await client.query<{ latest: string | null }>(
        'SELECT max(last_applied_ms) AS latest FROM game_character_life WHERE world_id = $1',
        [worldId],
      );
      nowMs = Math.max(
        nowMs,
        Number(current.last_real_ms),
        Number(checkpoint.rows[0]?.latest ?? 0),
      );
      const next = change(toRow(current), nowMs);
      if (next.version !== Number(current.version)) {
        if (next.pausedAtMs !== null) {
          await client.query(
            'INSERT INTO game_clock_pause(world_id,clock_version,start_ms) VALUES ($1,$2,$3)',
            [worldId, next.version, nowMs],
          );
        } else {
          await client.query(
            'UPDATE game_clock_pause SET end_ms=$2 WHERE world_id=$1 AND end_ms IS NULL',
            [worldId, nowMs],
          );
        }
        await client.query(
          `UPDATE game_world_clock
              SET epoch_ms = $2, last_real_ms = $3, paused_at_ms = $4,
                  pause_reason = $5, version = $6, updated_at = now()
            WHERE world_id = $1`,
          [worldId, next.epochMs, next.lastRealMs, next.pausedAtMs, next.pauseReason, next.version],
        );
      }
      if (audit)
        await insertAudit(
          client,
          audit,
          (await client.query<{ at: string }>('SELECT clock_timestamp()::text AS at')).rows[0]!.at,
        );
      await client.query('COMMIT');
      return toView(next, nowMs);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {
        discard = true;
      });
      throw error;
    } finally {
      client.release(discard);
    }
  }

  async #ensureWithClient(
    client: Pool | PoolClient,
    worldId: string,
    nowMs: number,
  ): Promise<void> {
    await client.query(
      `INSERT INTO game_world_clock (world_id, epoch_ms, last_real_ms, tick_ms)
       VALUES ($1, $2, $2, $3)
       ON CONFLICT (world_id) DO NOTHING`,
      [worldId, nowMs, this.#tickMs],
    );
  }
}
