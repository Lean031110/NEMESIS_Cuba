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
