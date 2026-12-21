import type { Pool, PoolClient } from 'pg';

export interface InventoryItem {
  readonly productId: string;
  readonly displayName: string;
  readonly category: string;
  readonly unit: string;
  readonly units: number;
  readonly version: number;
  /** `true` solo si el producto tiene un efecto alimenticio definido. */
  readonly edible: boolean;
  /** Saciedad por unidad definida en el catálogo, o `null` si no es alimento. */
  readonly satietyPerUnit: number | null;
  /** Energía por unidad definida en el catálogo, o `null` si no es alimento. */
  readonly energyPerUnit: number | null;
}

interface InventoryDbRow {
  product_id: string;
  display_name: string | null;
  category: string | null;
  unit: string | null;
  units: string;
  version: string;
  satiety_per_unit: number | null;
  energy_per_unit: number | null;
}

type Queryable = Pick<Pool, 'query'> | Pick<PoolClient, 'query'>;

function toItem(row: InventoryDbRow): InventoryItem {
  return {
    productId: row.product_id,
    displayName: row.display_name ?? row.product_id,
    category: row.category ?? 'otros',
    unit: row.unit ?? 'u',
    units: Number(row.units),
    version: Number(row.version),
    edible: row.satiety_per_unit !== null,
    satietyPerUnit: row.satiety_per_unit === null ? null : Number(row.satiety_per_unit),
    energyPerUnit: row.energy_per_unit === null ? null : Number(row.energy_per_unit),
  };
}

/**
 * Inventario del personaje con el efecto alimenticio (si existe). Se puede
 * llamar desde un pool o dentro de una transacción (`PoolClient`) para que el
 * consumo devuelva el inventario ya actualizado en la misma transacción.
 */
export async function listInventoryWithFood(
  db: Queryable,
  worldId: string,
  characterId: string,
): Promise<InventoryItem[]> {
  const result = await db.query<InventoryDbRow>(
    `SELECT i.product_id, p.display_name, p.category, p.unit, i.units, i.version,
            fe.satiety_per_unit, fe.energy_per_unit
       FROM economy_inventory i
       LEFT JOIN economy_state_product p
         ON p.world_id = i.world_id AND p.product_id = i.product_id
       LEFT JOIN game_food_effect fe
         ON fe.world_id = i.world_id AND fe.product_id = i.product_id AND NOT fe.test_only
      WHERE i.world_id = $1
        AND i.owner_kind = 'character'
        AND i.owner_id = $2
        AND i.units > 0
      ORDER BY COALESCE(p.display_name, i.product_id), i.product_id`,
    [worldId, characterId],
  );
  return result.rows.map(toItem);
}

export class InventoryStore {
  readonly #pool: Pool;

  constructor(options: { pool: Pool }) {
    this.#pool = options.pool;
  }

  async listCharacter(worldId: string, characterId: string): Promise<InventoryItem[]> {
    return listInventoryWithFood(this.#pool, worldId, characterId);
  }
}
