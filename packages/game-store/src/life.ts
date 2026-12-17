import type { Pool, PoolClient } from 'pg';
import {
  MAX_STAT,
  SIESTA_DURATION_MS,
  applyPassiveDecay,
  clampStat,
  completeSiesta,
  createLifeState,
  startSiesta as createSiesta,
  type LifeState,
  type Siesta,
} from '@nemesis/domain';
import type { ClockRow } from './clock.js';

/**
 * Vida y siesta (NC-102).
 *
 * La siesta es una actividad de 30 s reales. El mundo y las necesidades siguen
 * avanzando: el desgaste pasivo se calcula siempre con el tiempo real
 * transcurrido, también durante la siesta. Al vencer, la recuperación se
 * aplica una sola vez en la misma transacción que limpia la actividad.
 *
 * `timeOffsetMs` y `siestaWorldStartMs` se conservan en la vista solo por
 * compatibilidad de contrato: siempre valen 0 y null. No existe una segunda
 * línea temporal del personaje.
 */
export interface LifeView {
  readonly worldId: string;
  readonly characterId: string;
  readonly energy: number;
  readonly hunger: number;
  readonly mood: string;
  readonly siesta: Siesta | null;
  /** @deprecated La siesta no desplaza el tiempo. Siempre 0. */
  readonly timeOffsetMs: number;
  /** @deprecated La siesta no congela el reloj. Siempre null. */
  readonly siestaWorldStartMs: number | null;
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
  siesta_world_start_ms: string | null;
  time_offset_ms: string;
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
    timeOffsetMs: 0,
    siestaWorldStartMs: null,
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
  siestaWorldStartMs: null;
  timeOffsetMs: 0;
  lastAppliedMs: number;
  changed: boolean;
}

/**
 * Avanza la vida con tiempo real. La siesta no suspende el desgaste; solo
 * añade la recuperación una vez cuando vence su ventana de 30 s.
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

  if (nowMs > last) {
    current = applyPassiveDecay(current, nowMs - last);
    last = nowMs;
    changed = true;
  }

  if (nextSiesta !== null && nowMs >= nextSiesta.endsAtMs) {
    current = completeSiesta(current, nextSiesta, nowMs).state;
    nextSiesta = null;
    changed = true;
  }

  return {
    state: current,
    siesta: nextSiesta,
    siestaWorldStartMs: null,
    timeOffsetMs: 0,
    lastAppliedMs: last,
    changed,
  };
}

const SELECT_LIFE = `SELECT world_id, character_id, energy, hunger, mood,
                            siesta_started_ms, siesta_ends_ms, siesta_world_start_ms,
                            time_offset_ms, last_applied_ms, version, updated_at
                     FROM game_character_life
                     WHERE world_id = $1 AND character_id = $2`;

export class LifeStore {
  readonly #pool: Pool;

  constructor(options: { pool: Pool }) {
    this.#pool = options.pool;
  }

  async get(
    worldId: string,
    characterId: string,
    nowMs: number,
    _clock?: ClockRow,
  ): Promise<LifeView> {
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
        siesta_world_start_ms: null,
        time_offset_ms: '0',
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

  /** Inicia una siesta de 30 s. Si ya hay una vigente, la devuelve sin duplicar. */
  async startSiesta(
    worldId: string,
    characterId: string,
    nowMs: number,
    _clock?: ClockRow,
  ): Promise<LifeView> {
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
          siesta_world_start_ms: null,
          time_offset_ms: '0',
          last_applied_ms: String(advanced.lastAppliedMs),
          version: advanced.changed ? String(Number(row.version) + 1) : row.version,
        });
      }
      const siesta = createSiesta(nowMs);
      const next: AdvancedLife = {
        ...advanced,
        siesta,
        changed: true,
      };
      await this.#write(client, worldId, characterId, next, row.version);
      await client.query('COMMIT');
      return toView({
        ...row,
        energy: next.state.energy.toFixed(3),
        hunger: next.state.hunger.toFixed(3),
        mood: moodFor(next.state),
        siesta_started_ms: String(siesta.startedAtMs),
        siesta_ends_ms: String(siesta.endsAtMs),
        siesta_world_start_ms: null,
        time_offset_ms: '0',
        last_applied_ms: String(nowMs),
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
              siesta_world_start_ms = NULL, time_offset_ms = 0,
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
