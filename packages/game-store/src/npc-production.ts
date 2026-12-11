import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { applyProductionPlan, planProduction, type NpcEnterpriseDefinition } from '@nemesis/npc';

export interface NpcEnterpriseView extends NpcEnterpriseDefinition {
  readonly active: boolean;
  readonly inputUnitsAvailable: number;
  readonly outputUnitsAvailable: number;
}

interface EnterpriseRow {
  enterprise_id: string;
  owner_npc_id: string;
  place_id: string;
  name: string;
  product_id: string;
  input_product_id: string;
  input_units: number;
  output_units: number;
  capacity_per_cycle: number;
  active: boolean;
}

const SEED_ENTERPRISES = Object.freeze([
  {
    enterpriseId: 'ent-bodega-pan',
    ownerNpcId: 'npc-marta-bodega',
    placeId: 'bodega-la-esquina',
    name: 'Panadería de la bodega',
    productId: 'pan',
    inputProductId: 'harina',
    inputUnits: 2,
    outputUnits: 4,
    capacityPerCycle: 2,
    inputSeed: 20,
  },
  {
    enterpriseId: 'ent-parque-viandas',
    ownerNpcId: 'npc-nena-parque',
    placeId: 'parque-central',
    name: 'Huerto del parque',
    productId: 'viandas',
    inputProductId: 'semillas',
    inputUnits: 1,
    outputUnits: 3,
    capacityPerCycle: 2,
    inputSeed: 20,
  },
]);

/**
 * Producción física NPC. El inventario de insumos y productos vive en
 * `npc_inventory`; los alimentos producidos también se reflejan en
 * `npc_provision` para que la decisión de comer pueda usarlos. No hay ledger
 * paralelo ni saldos de jugador.
 */
export class NpcProductionStore {
  readonly #pool: Pool;
  readonly #cycleMs: number;

  constructor(options: { pool: Pool; cycleMs?: number }) {
    this.#pool = options.pool;
    this.#cycleMs = options.cycleMs ?? 60_000;
    if (!Number.isSafeInteger(this.#cycleMs) || this.#cycleMs < 1_000) {
      throw new Error('cycleMs inválido para producción NPC');
    }
  }

  async ensureEnterprises(worldId: string): Promise<number> {
    let inserted = 0;
    for (const enterprise of SEED_ENTERPRISES) {
      const result = await this.#pool.query(
        `INSERT INTO npc_enterprise
           (world_id, enterprise_id, owner_npc_id, place_id, name, product_id,
            input_product_id, input_units, output_units, capacity_per_cycle, metadata)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb)
         ON CONFLICT (world_id, enterprise_id) DO NOTHING`,
        [
          worldId,
          enterprise.enterpriseId,
          enterprise.ownerNpcId,
          enterprise.placeId,
          enterprise.name,
          enterprise.productId,
          enterprise.inputProductId,
          enterprise.inputUnits,
          enterprise.outputUnits,
          enterprise.capacityPerCycle,
          JSON.stringify({ testOnly: true, phase: 6 }),
        ],
      );
      inserted += result.rowCount ?? 0;
      await this.#pool.query(
        `INSERT INTO npc_inventory (world_id, owner_kind, owner_id, product_id, units)
         VALUES ($1, 'enterprise', $2, $3, $4)
         ON CONFLICT (world_id, owner_kind, owner_id, product_id) DO NOTHING`,
        [worldId, enterprise.enterpriseId, enterprise.inputProductId, enterprise.inputSeed],
      );
      await this.#pool.query(
        `INSERT INTO npc_inventory (world_id, owner_kind, owner_id, product_id, units)
         VALUES ($1, 'enterprise', $2, $3, 0)
         ON CONFLICT (world_id, owner_kind, owner_id, product_id) DO NOTHING`,
        [worldId, enterprise.enterpriseId, enterprise.productId],
      );
    }
    return inserted;
  }

  async listEnterprises(worldId: string): Promise<NpcEnterpriseView[]> {
    const result = await this.#pool.query<
      EnterpriseRow & {
        input_available: string;
        output_available: string;
      }
    >(
      `SELECT e.enterprise_id, e.owner_npc_id, e.place_id, e.name, e.product_id,
              e.input_product_id, e.input_units, e.output_units,
              e.capacity_per_cycle, e.active,
              COALESCE(i.units, 0) AS input_available,
              COALESCE(o.units, 0) AS output_available
         FROM npc_enterprise e
         LEFT JOIN npc_inventory i
           ON i.world_id = e.world_id AND i.owner_kind = 'enterprise'
          AND i.owner_id = e.enterprise_id AND i.product_id = e.input_product_id
         LEFT JOIN npc_inventory o
           ON o.world_id = e.world_id AND o.owner_kind = 'enterprise'
          AND o.owner_id = e.enterprise_id AND o.product_id = e.product_id
        WHERE e.world_id = $1
        ORDER BY e.enterprise_id`,
      [worldId],
    );
    return result.rows.map((row) => ({
      enterpriseId: row.enterprise_id,
      ownerNpcId: row.owner_npc_id,
      placeId: row.place_id,
      name: row.name,
      productId: row.product_id,
      inputProductId: row.input_product_id,
      inputUnits: row.input_units,
      outputUnits: row.output_units,
      capacityPerCycle: row.capacity_per_cycle,
      active: row.active,
      inputUnitsAvailable: Number(row.input_available),
      outputUnitsAvailable: Number(row.output_available),
    }));
  }

  async processDue(worldId: string, nowMs = Date.now()): Promise<number> {
    const cycleKey = `prod:${Math.floor(nowMs / this.#cycleMs)}`;
    const enterprises = await this.#pool.query<{ enterprise_id: string }>(
      `SELECT enterprise_id FROM npc_enterprise
        WHERE world_id = $1 AND active ORDER BY enterprise_id`,
      [worldId],
    );
    let produced = 0;
    for (const item of enterprises.rows) {
      const client = await this.#pool.connect();
      try {
        await client.query('BEGIN');
        const locked = await client.query<EnterpriseRow>(
          `SELECT enterprise_id, owner_npc_id, place_id, name, product_id,
                  input_product_id, input_units, output_units, capacity_per_cycle, active
             FROM npc_enterprise
            WHERE world_id = $1 AND enterprise_id = $2 AND active
            FOR UPDATE`,
          [worldId, item.enterprise_id],
        );
        const enterprise = locked.rows[0];
        if (enterprise === undefined) throw new Error('npc_enterprise_not_found');
        const existing = await client.query(
          `SELECT 1 FROM npc_production_run
            WHERE world_id = $1 AND enterprise_id = $2 AND cycle_key = $3`,
          [worldId, enterprise.enterprise_id, cycleKey],
        );
        if (existing.rowCount === 1) {
          await client.query('COMMIT');
          continue;
        }
        const inventory = await client.query<{ product_id: string; units: number }>(
          `SELECT product_id, units FROM npc_inventory
            WHERE world_id = $1 AND owner_kind = 'enterprise' AND owner_id = $2
              AND product_id = ANY($3::text[])
            FOR UPDATE`,
          [worldId, enterprise.enterprise_id, [enterprise.input_product_id, enterprise.product_id]],
        );
        const map = Object.fromEntries(
          inventory.rows.map((row) => [row.product_id, Number(row.units)]),
        );
        const plan = planProduction(
          {
            enterpriseId: enterprise.enterprise_id,
            ownerNpcId: enterprise.owner_npc_id,
            placeId: enterprise.place_id,
            name: enterprise.name,
            productId: enterprise.product_id,
            inputProductId: enterprise.input_product_id,
            inputUnits: enterprise.input_units,
            outputUnits: enterprise.output_units,
            capacityPerCycle: enterprise.capacity_per_cycle,
          },
          map,
        );
        if (plan.batches > 0) {
          const next = applyProductionPlan(map, plan);
          for (const [productId, units] of Object.entries(next)) {
            await client.query(
              `INSERT INTO npc_inventory (world_id, owner_kind, owner_id, product_id, units)
               VALUES ($1, 'enterprise', $2, $3, $4)
               ON CONFLICT (world_id, owner_kind, owner_id, product_id)
               DO UPDATE SET units = EXCLUDED.units, updated_at = now()`,
              [worldId, enterprise.enterprise_id, productId, units],
            );
          }
          await client.query(
            `INSERT INTO npc_provision (world_id, npc_id, product_id, units, unit_price_minor)
             VALUES ($1, $2, $3, $4, 1500)
             ON CONFLICT (world_id, npc_id, product_id)
             DO UPDATE SET units = npc_provision.units + EXCLUDED.units, updated_at = now()`,
            [worldId, enterprise.owner_npc_id, enterprise.product_id, plan.outputUnits],
          );
          produced += 1;
        }
        await client.query(
          `INSERT INTO npc_production_run
             (world_id, run_id, enterprise_id, cycle_key, status, input, output)
           VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb)`,
          [
            worldId,
            randomUUID(),
            enterprise.enterprise_id,
            cycleKey,
            plan.batches > 0 ? 'done' : 'skipped',
            JSON.stringify({ inventory: map, plan }),
            JSON.stringify({
              batches: plan.batches,
              inputUnits: plan.inputUnits,
              outputUnits: plan.outputUnits,
              reason: plan.reason,
            }),
          ],
        );
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    }
    return produced;
  }
}
