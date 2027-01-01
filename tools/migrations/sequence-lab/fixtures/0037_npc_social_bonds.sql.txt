-- 0034_npc_social_bonds.sql
--
-- Vínculos sociales persistentes entre NPC. El cálculo vive en
-- `@nemesis/npc` (bonds.ts); esta migración solo guarda hechos verificados.
--
-- - `npc_social_bond`: arista dirigida con familiaridad, confianza, afinidad,
--   conflicto, encuentros y presupuesto diario antirrepetición.
-- - `npc_social_encounter`: auditoría idempotente por mundo, ciclo y pareja.
--
-- Los vínculos se actualizan dentro de la misma transacción que la acción NPC,
-- de modo que un fallo de simulación no deja relaciones a medias.

CREATE TABLE IF NOT EXISTS npc_social_bond (
  world_id             text        NOT NULL,
  from_npc_id          text        NOT NULL,
  to_npc_id            text        NOT NULL,
  familiarity          numeric(6, 3) NOT NULL DEFAULT 0
    CHECK (familiarity >= 0 AND familiarity <= 100),
  trust                numeric(6, 3) NOT NULL DEFAULT 0
    CHECK (trust >= 0 AND trust <= 100),
  affinity             numeric(6, 3) NOT NULL DEFAULT 0
    CHECK (affinity >= 0 AND affinity <= 100),
  conflict             numeric(6, 3) NOT NULL DEFAULT 0
    CHECK (conflict >= 0 AND conflict <= 100),
  meetings             integer     NOT NULL DEFAULT 0 CHECK (meetings >= 0),
  last_event_at_ms     bigint      NOT NULL CHECK (last_event_at_ms >= 0),
  day_key              char(10)    NOT NULL CHECK (day_key ~ '^\d{4}-\d{2}-\d{2}$'),
  daily_positive_gain  numeric(6, 3) NOT NULL DEFAULT 0
    CHECK (daily_positive_gain >= 0 AND daily_positive_gain <= 1000),
  seen_event_ids       jsonb       NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(seen_event_ids) = 'array'),
  version              integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, from_npc_id, to_npc_id),
  CHECK (from_npc_id <> to_npc_id),
  FOREIGN KEY (world_id, from_npc_id)
    REFERENCES npc_agent (world_id, npc_id) ON DELETE CASCADE,
  FOREIGN KEY (world_id, to_npc_id)
    REFERENCES npc_agent (world_id, npc_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS npc_social_bond_target_idx
  ON npc_social_bond (world_id, to_npc_id, familiarity DESC);

CREATE TABLE IF NOT EXISTS npc_social_encounter (
  world_id        text        NOT NULL,
  encounter_id    uuid        NOT NULL,
  cycle_key       text        NOT NULL CHECK (length(cycle_key) BETWEEN 1 AND 160),
  npc_a_id        text        NOT NULL,
  npc_b_id        text        NOT NULL,
  place_id        text        NOT NULL CHECK (length(place_id) BETWEEN 1 AND 128),
  outcome         text        NOT NULL CHECK (length(outcome) BETWEEN 1 AND 64),
  bond_level      text        NOT NULL
    CHECK (bond_level IN ('desconocido', 'de_vista', 'conocido', 'cercano', 'confianza')),
  event_id        text        NOT NULL CHECK (length(event_id) BETWEEN 1 AND 160),
  payload         jsonb       NOT NULL DEFAULT '{}'::jsonb,
  occurred_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, encounter_id),
  UNIQUE (world_id, cycle_key, npc_a_id, npc_b_id),
  CHECK (npc_a_id < npc_b_id),
  FOREIGN KEY (world_id, npc_a_id)
    REFERENCES npc_agent (world_id, npc_id) ON DELETE CASCADE,
  FOREIGN KEY (world_id, npc_b_id)
    REFERENCES npc_agent (world_id, npc_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS npc_social_encounter_recent_idx
  ON npc_social_encounter (world_id, occurred_at DESC, npc_a_id);
