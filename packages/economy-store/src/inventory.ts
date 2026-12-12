import type { PoolClient } from 'pg';

/** Uses the caller's transaction, including its rollback and receipt. */
export async function debitInventory(
  client: PoolClient,
  worldId: string,
  ownerKind: string,
  ownerId: string,
  productId: string,
  units: number,
): Promise<boolean> {
  if (!Number.isSafeInteger(units) || units < 1) throw new RangeError('unidades inválidas');
  const result = await client.query(
    `UPDATE economy_inventory SET units = units - $5, version = version + 1, updated_at = now()
       WHERE world_id = $1 AND owner_kind = $2 AND owner_id = $3 AND product_id = $4 AND units >= $5
       RETURNING units`,
    [worldId, ownerKind, ownerId, productId, units],
  );
  return result.rowCount === 1;
}
