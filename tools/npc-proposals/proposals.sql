-- Solo una sugerencia vinculada a una decisión existente. Sin ejecución ni fondos.
CREATE UNIQUE INDEX npc_decision_origin ON npc_decision_log (world_id, npc_id, id);
CREATE TABLE npc_policy_proposal (
  world_id text NOT NULL,
  npc_id text NOT NULL,
  decision_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('food_subsidy', 'public_works')),
  summary text NOT NULL CHECK (length(btrim(summary)) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, decision_id),
  CONSTRAINT npc_policy_origin FOREIGN KEY (world_id, npc_id, decision_id)
    REFERENCES npc_decision_log(world_id, npc_id, id) ON DELETE RESTRICT
);

-- Deny by default. No service receives a grant from this laboratory DDL.
CREATE TABLE npc_proposal_reviewer (
  world_id text NOT NULL,
  reviewer name NOT NULL,
  kind text NOT NULL CHECK (kind IN ('food_subsidy','public_works')),
  PRIMARY KEY (world_id, reviewer, kind)
);
CREATE TABLE npc_proposal_archive (
  world_id text NOT NULL,
  decision_id uuid NOT NULL,
  reviewer name NOT NULL DEFAULT session_user CHECK (reviewer = session_user),
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 500),
  archived_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (world_id, decision_id),
  FOREIGN KEY (world_id,decision_id) REFERENCES npc_policy_proposal(world_id,decision_id) ON DELETE RESTRICT
);
ALTER TABLE npc_proposal_archive ENABLE ROW LEVEL SECURITY;
ALTER TABLE npc_proposal_archive FORCE ROW LEVEL SECURITY;
CREATE POLICY archive_authorized ON npc_proposal_archive FOR INSERT WITH CHECK (
  EXISTS (SELECT 1 FROM npc_policy_proposal p JOIN npc_proposal_reviewer r USING(world_id,kind)
    WHERE p.world_id=npc_proposal_archive.world_id AND p.decision_id=npc_proposal_archive.decision_id
    AND r.reviewer=session_user)
);
CREATE POLICY archive_visible ON npc_proposal_archive FOR SELECT USING (reviewer=session_user);
