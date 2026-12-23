import type { Pool, PoolClient } from 'pg';
import {
  MAX_STAT,
  SIESTA_DURATION_MS,
  applyPassiveDecayBetween,
  clampStat,
  completeSiesta,
  createLifeState,
  startSiesta as createSiesta,
  type LifeState,
  type Siesta,
} from '@nemesis/domain';

export class ActiveRouteError extends Error {}

/** NC-102: serializa descanso y movimiento aun cuando no exista la fila de vida. */
export async function lockActivity(client: PoolClient, worldId: string, playerId: string) {
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))', [
    worldId,
    playerId,
  ]);
}

export interface LifeView {
  readonly worldId: string;
  readonly characterId: string;
  readonly energy: number;
  readonly hunger: number;
  readonly mood: string;
  readonly siesta: Siesta | null;
  readonly version: number;
  readonly updatedAtMs: number;
}

interface LifeDbRow {
  world_id: string;
  character_id: string;
  energy: string;
  hunger: string;
  mood: string;
  siesta_started_ms: string | null;
  siesta_ends_ms: string | null;
  last_applied_ms: string;
  version: string;
  updated_at: Date;
}

function toView(row: LifeDbRow): LifeView {
  return {
    worldId: row.world_id,
    characterId: row.character_id,
    energy: Number(row.energy),
    hunger: Number(row.hunger),
    mood: row.mood,
    siesta:
      row.siesta_started_ms === null || row.siesta_ends_ms === null
        ? null
        : { startedAtMs: Number(row.siesta_started_ms), endsAtMs: Number(row.siesta_ends_ms) },
    version: Number(row.version),
    updatedAtMs: row.updated_at.getTime(),
  };
}

function moodFor(state: LifeState): string {
  if (state.hunger <= 25) return 'hambriento';
  if (state.energy <= 25) return 'cansado';
  if (state.energy >= 70 && state.hunger >= 70) return 'bien';
  if (state.energy < 40 || state.hunger < 40) return 'mal';
  return 'neutral';
}

interface AdvancedLife {
  state: LifeState;
  siesta: Siesta | null;
  lastAppliedMs: number;
  changed: boolean;
}

/**
 * Aplica el paso del tiempo real. El mundo no se pausa durante la siesta: el
 * desgaste pasivo corre todo el intervalo. La recuperación configurada se
 * aplica una sola vez, al cruzar el final de la siesta, y sin congelar hambre,
 * saciedad ni hora personal.
 */
export function advanceLife(
  state: LifeState,
  siesta: Siesta | null,
  lastAppliedMs: number,
  nowMs: number,
): AdvancedLife {
  let current = createLifeState(state);
  let nextSiesta = siesta;
  let last = lastAppliedMs;
  let changed = false;

  if (nextSiesta !== null) {
    const upToEnd = Math.min(nowMs, nextSiesta.endsAtMs);
    if (upToEnd > last) {
      current = applyPassiveDecayBetween(current, last, upToEnd);
      last = upToEnd;
      changed = true;
    }
    if (nowMs >= nextSiesta.endsAtMs) {
      current = completeSiesta(current, nextSiesta, nowMs).state;
      nextSiesta = null;
      changed = true;
    }
  }

  if (nowMs > last) {
    current = applyPassiveDecayBetween(current, last, nowMs);
    last = nowMs;
    changed = true;
  }

  return {
    state: current,
    siesta: nextSiesta,
    lastAppliedMs: last,
    changed,
  };
}

const SELECT_LIFE = `SELECT world_id, character_id, energy, hunger, mood,
                            siesta_started_ms, siesta_ends_ms,
                            last_applied_ms, version, updated_at
                     FROM game_character_life
                     WHERE world_id = $1 AND character_id = $2`;

export class LifeStore {
  readonly #pool: Pool;

  constructor(options: { pool: Pool }) {
    this.#pool = options.pool;
  }

  async get(worldId: string, characterId: string, nowMs: number): Promise<LifeView> {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const row = await this.#loadForUpdate(client, worldId, characterId, nowMs);
      const advanced = advanceLife(
        { energy: Number(row.energy), hunger: Number(row.hunger) },
        row.siesta_started_ms === null || row.siesta_ends_ms === null
          ? null
          : {
              startedAtMs: Number(row.siesta_started_ms),
              endsAtMs: Number(row.siesta_ends_ms),
            },
        Number(row.last_applied_ms),
        nowMs,
      );
      if (advanced.changed) {
        await this.#write(client, worldId, characterId, advanced, row.version);
      }
      await client.query('COMMIT');
      return toView({
        ...row,
        energy: advanced.state.energy.toFixed(3),
        hunger: advanced.state.hunger.toFixed(3),
        mood: moodFor(advanced.state),
        siesta_started_ms: advanced.siesta === null ? null : String(advanced.siesta.startedAtMs),
        siesta_ends_ms: advanced.siesta === null ? null : String(advanced.siesta.endsAtMs),
        last_applied_ms: String(advanced.lastAppliedMs),
        version: advanced.changed ? String(Number(row.version) + 1) : row.version,
      });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  /** Inicia una siesta de 30 s reales. Si ya hay una vigente, la devuelve sin duplicar. */
  async startSiesta(worldId: string, characterId: string, nowMs: number): Promise<LifeView> {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      await lockActivity(client, worldId, characterId);
      const row = await this.#loadForUpdate(client, worldId, characterId, nowMs);
      const advanced = advanceLife(
        { energy: Number(row.energy), hunger: Number(row.hunger) },
        row.siesta_started_ms === null || row.siesta_ends_ms === null
          ? null
          : {
              startedAtMs: Number(row.siesta_started_ms),
              endsAtMs: Number(row.siesta_ends_ms),
            },
        Number(row.last_applied_ms),
        nowMs,
      );
      if (advanced.siesta !== null) {
        if (advanced.changed) {
          await this.#write(client, worldId, characterId, advanced, row.version);
        }
        await client.query('COMMIT');
        return toView({
          ...row,
          energy: advanced.state.energy.toFixed(3),
          hunger: advanced.state.hunger.toFixed(3),
          mood: moodFor(advanced.state),
          siesta_started_ms: String(advanced.siesta.startedAtMs),
          siesta_ends_ms: String(advanced.siesta.endsAtMs),
          last_applied_ms: String(advanced.lastAppliedMs),
          version: advanced.changed ? String(Number(row.version) + 1) : row.version,
        });
      }
      const route = await client.query(
        `SELECT 1 FROM player_movement_route WHERE world_id = $1 AND player_id = $2 AND status = 'active'`,
        [worldId, characterId],
      );
      if (route.rows.length) throw new ActiveRouteError('movement_active');
      const siesta = createSiesta(advanced.lastAppliedMs);
      const next: AdvancedLife = {
        state: advanced.state,
        siesta,
        lastAppliedMs: advanced.lastAppliedMs,
        changed: true,
      };
      await this.#write(client, worldId, characterId, next, row.version);
      await client.query('COMMIT');
      return toView({
        ...row,
        energy: advanced.state.energy.toFixed(3),
        hunger: advanced.state.hunger.toFixed(3),
        mood: moodFor(advanced.state),
        siesta_started_ms: String(siesta.startedAtMs),
        siesta_ends_ms: String(siesta.endsAtMs),
        last_applied_ms: String(advanced.lastAppliedMs),
        version: String(Number(row.version) + 1),
      });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async #loadForUpdate(
    client: PoolClient,
    worldId: string,
    characterId: string,
    nowMs: number,
  ): Promise<LifeDbRow> {
    await client.query(
      `INSERT INTO game_character_life (world_id, character_id, last_applied_ms)
       VALUES ($1, $2, $3)
       ON CONFLICT (world_id, character_id) DO NOTHING`,
      [worldId, characterId, nowMs],
    );
    const result = await client.query<LifeDbRow>(`${SELECT_LIFE} FOR UPDATE`, [
      worldId,
      characterId,
    ]);
    const row = result.rows[0];
    if (row === undefined) throw new Error('estado de vida no disponible');
    return row;
  }

  async #write(
    client: PoolClient,
    worldId: string,
    characterId: string,
    advanced: AdvancedLife,
    version: string,
  ): Promise<void> {
    await client.query(
      `UPDATE game_character_life
          SET energy = $3, hunger = $4, mood = $5,
              siesta_started_ms = $6, siesta_ends_ms = $7,
              last_applied_ms = $8, version = version + 1, updated_at = now()
        WHERE world_id = $1 AND character_id = $2 AND version = $9`,
      [
        worldId,
        characterId,
        advanced.state.energy.toFixed(3),
        advanced.state.hunger.toFixed(3),
        moodFor(advanced.state),
        advanced.siesta === null ? null : advanced.siesta.startedAtMs,
        advanced.siesta === null ? null : advanced.siesta.endsAtMs,
        advanced.lastAppliedMs,
        version,
      ],
    );
  }
}

export { MAX_STAT, SIESTA_DURATION_MS, clampStat };
