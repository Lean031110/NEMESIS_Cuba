import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import {
  advanceAggregateRegion,
  type NpcAggregateNeeds,
  type NpcAggregateState,
} from '@nemesis/npc';

export interface NpcAggregateRegionView {
  readonly worldId: string;
  readonly regionId: string;
  readonly displayName: string;
  readonly kind: string;
  readonly population: number;
  readonly foodUnits: number;
  readonly needs: NpcAggregateNeeds;
  readonly unrest: number;
  readonly infrastructure: number;
  readonly lastSimulatedAtMs: number;
  readonly version: number;
}

interface RegionRow {
  world_id: string;
  region_id: string;
  display_name: string;
  kind: string;
  population: number;
  food_units: string;
  needs: NpcAggregateNeeds;
  unrest: string;
  infrastructure: string;
  last_simulated_at_ms: string;
  version: number;
}

function regionState(row: RegionRow): NpcAggregateState {
  return {
    regionId: row.region_id,
    population: row.population,
    foodUnits: Number(row.food_units),
    needs: row.needs,
    unrest: Number(row.unrest),
    infrastructure: Number(row.infrastructure),
    lastSimulatedAtMs: Number(row.last_simulated_at_ms),
  };
}

function view(worldId: string, row: RegionRow): NpcAggregateRegionView {
  return {
    worldId,
    regionId: row.region_id,
    displayName: row.display_name,
    kind: row.kind,
    population: row.population,
    foodUnits: Number(row.food_units),
    needs: row.needs,
    unrest: Number(row.unrest),
    infrastructure: Number(row.infrastructure),
    lastSimulatedAtMs: Number(row.last_simulated_at_ms),
    version: row.version,
  };
}

const SEED_REGIONS = Object.freeze([
  {
    regionId: 'la-habana',
    displayName: 'La Habana',
    kind: 'provincia',
    population: 2_100_000,
    foodUnits: 1_800_000,
    needs: { energy: 68, hunger: 63, social: 55, safety: 72, purpose: 58 },
    unrest: 38,
    infrastructure: 62,
  },
  {
    regionId: 'santiago-de-cuba',
    displayName: 'Santiago de Cuba',
    kind: 'provincia',
    population: 1_000_000,
    foodUnits: 700_000,
    needs: { energy: 64, hunger: 59, social: 61, safety: 66, purpose: 54 },
    unrest: 44,
    infrastructure: 51,
  },
]);

/**
 * Simulación agregada regional. No crea NPC individuales ni posiciones; sirve
 * para la población que no está en la escena visible. Cada región avanza una
 * sola vez por ciclo, incluso con varios workers.
 */
export class NpcAggregateStore {
  readonly #pool: Pool;
  readonly #cycleMs: number;

  constructor(options: { pool: Pool; cycleMs?: number }) {
    this.#pool = options.pool;
    this.#cycleMs = options.cycleMs ?? 60_000;
    if (!Number.isSafeInteger(this.#cycleMs) || this.#cycleMs < 1_000) {
      throw new Error('cycleMs inválido para agregado NPC');
    }
  }

  async ensureRegions(worldId: string, nowMs = Date.now()): Promise<number> {
    let inserted = 0;
    for (const region of SEED_REGIONS) {
      const result = await this.#pool.query(
        `INSERT INTO npc_region_population
           (world_id, region_id, display_name, kind, population, needs,
            food_units, unrest, infrastructure, last_simulated_at_ms, metadata)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10, $11::jsonb)
         ON CONFLICT (world_id, region_id) DO NOTHING`,
        [
          worldId,
          region.regionId,
          region.displayName,
          region.kind,
          region.population,
          JSON.stringify(region.needs),
          region.foodUnits,
          region.unrest,
          region.infrastructure,
          nowMs,
          JSON.stringify({ testOnly: true, aggregate: true }),
        ],
      );
      inserted += result.rowCount ?? 0;
    }
    return inserted;
  }

  async listRegions(worldId: string): Promise<NpcAggregateRegionView[]> {
    const result = await this.#pool.query<RegionRow>(
      `SELECT world_id, region_id, display_name, kind, population, food_units,
              needs, unrest, infrastructure, last_simulated_at_ms, version
         FROM npc_region_population
        WHERE world_id = $1
        ORDER BY region_id`,
      [worldId],
    );
    return result.rows.map((row) => view(worldId, row));
  }

  async processDue(worldId: string, nowMs = Date.now()): Promise<number> {
    const cycleKey = `agg:${Math.floor(nowMs / this.#cycleMs)}`;
    const regions = await this.#pool.query<{ region_id: string }>(
      `SELECT region_id FROM npc_region_population
        WHERE world_id = $1 ORDER BY region_id`,
      [worldId],
    );
    let advanced = 0;
    for (const region of regions.rows) {
      const client = await this.#pool.connect();
      try {
        await client.query('BEGIN');
        const inserted = await client.query<{ run_id: string }>(
          `INSERT INTO npc_aggregate_run
             (world_id, run_id, region_id, cycle_key, status, input, output)
           VALUES ($1, $2, $3, $4, 'done', '{}'::jsonb, '{}'::jsonb)
           ON CONFLICT (world_id, region_id, cycle_key) DO NOTHING
           RETURNING run_id`,
          [worldId, randomUUID(), region.region_id, cycleKey],
        );
        if (inserted.rows[0] === undefined) {
          await client.query('COMMIT');
          continue;
        }
        const locked = await client.query<RegionRow>(
          `SELECT world_id, region_id, display_name, kind, population, food_units,
                  needs, unrest, infrastructure, last_simulated_at_ms, version
             FROM npc_region_population
            WHERE world_id = $1 AND region_id = $2 FOR UPDATE`,
          [worldId, region.region_id],
        );
        const row = locked.rows[0];
        if (row === undefined) throw new Error('npc_region_not_found');
        const before = regionState(row);
        const after = advanceAggregateRegion(before, nowMs);
        await client.query(
          `UPDATE npc_region_population
              SET food_units = $3, needs = $4::jsonb, unrest = $5,
                  infrastructure = $6, last_simulated_at_ms = $7,
                  version = version + 1, updated_at = now()
            WHERE world_id = $1 AND region_id = $2`,
          [
            worldId,
            region.region_id,
            after.foodUnits,
            JSON.stringify(after.needs),
            after.unrest,
            after.infrastructure,
            after.lastSimulatedAtMs,
          ],
        );
        await client.query(
          `UPDATE npc_aggregate_run
              SET input = $3::jsonb, output = $4::jsonb
            WHERE world_id = $1 AND run_id = $2`,
          [worldId, inserted.rows[0].run_id, JSON.stringify(before), JSON.stringify(after)],
        );
        await client.query('COMMIT');
        advanced += 1;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    }
    return advanced;
  }
}
