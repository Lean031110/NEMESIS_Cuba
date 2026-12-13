// The decision ID is the idempotency key. An immutable replay must match exactly.
export async function propose(client, { world, npc, decision, kind, summary }) {
  const values = [world, npc, decision, kind, summary];
  const inserted = await client.query(
    `INSERT INTO npc_policy_proposal(world_id,npc_id,decision_id,kind,summary)
    SELECT world_id,npc_id,$3,$4,$5 FROM npc_agent WHERE world_id=$1 AND npc_id=$2 AND active
    ON CONFLICT (world_id,decision_id) DO NOTHING`,
    values,
  );
  if (inserted.rowCount === 1) return 'created';
  const match = await client.query(
    `SELECT 1 FROM npc_policy_proposal WHERE world_id=$1 AND npc_id=$2 AND decision_id=$3 AND kind=$4 AND summary=$5`,
    values,
  );
  if (match.rowCount !== 1) throw new Error('Origen inactivo o propuesta incompatible');
  return 'replayed';
}
