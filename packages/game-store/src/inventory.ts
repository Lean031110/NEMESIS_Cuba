import type { Pool } from 'pg';

export interface InventoryItem {
  readonly productId: string;
  readonly displayName: string;
  readonly category: string;
  readonly unit: string;
  readonly units: number;
  readonly version: number;
}

interface InventoryDbRow {
  product_id: string;
  display_name: string | null;
  category: string | null;
  unit: string | null;
  units: string;
  version: string;
}

export class InventoryStore {
  readonly #pool: Pool;

  constructor(options: { pool: Pool }) {
    this.#pool = options.pool;
  }

  async listCharacter(worldId: string, characterId: string): Promise<InventoryItem[]> {
    const result = await this.#pool.query<InventoryDbRow>(
      `SELECT i.product_id, p.display_name, p.category, p.unit, i.units, i.version
         FROM economy_inventory i
         LEFT JOIN economy_state_product p
           ON p.world_id = i.world_id AND p.product_id = i.product_id
        WHERE i.world_id = $1
          AND i.owner_kind = 'character'
          AND i.owner_id = $2
          AND i.units > 0
        ORDER BY COALESCE(p.display_name, i.product_id), i.product_id`,
      [worldId, characterId],
    );
    return result.rows.map((row) => ({
      productId: row.product_id,
      displayName: row.display_name ?? row.product_id,
      category: row.category ?? 'otros',
      unit: row.unit ?? 'u',
      units: Number(row.units),
      version: Number(row.version),
    }));
  }
}
