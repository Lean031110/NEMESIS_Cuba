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

// Only a named, individually authenticated reviewer can archive. Never approves or executes.
export async function archive(client, { world, decision, reason }) {
  if (typeof reason !== 'string' || !reason.trim()) throw new Error('Motivo requerido');
  const args = [world, decision, reason.trim()];
  const result = await client.query(
    `INSERT INTO npc_proposal_archive(world_id,decision_id,reason)
     SELECT p.world_id,p.decision_id,$3 FROM npc_policy_proposal p
       JOIN npc_proposal_reviewer r USING(world_id,kind)
       WHERE p.world_id=$1 AND p.decision_id=$2 AND r.reviewer=session_user
     ON CONFLICT DO NOTHING`,
    args,
  );
  if (result.rowCount === 1) return 'archived';
  const replay = await client.query(
    `SELECT 1 FROM npc_proposal_archive a JOIN npc_policy_proposal p USING(world_id,decision_id)
      JOIN npc_proposal_reviewer r ON r.world_id=p.world_id AND r.kind=p.kind AND r.reviewer=a.reviewer
      WHERE a.world_id=$1 AND a.decision_id=$2 AND a.reason=$3 AND a.reviewer=session_user`,
    args,
  );
  if (!replay.rowCount) throw new Error('Sin autorización o archivo incompatible');
  return 'replayed';
}
