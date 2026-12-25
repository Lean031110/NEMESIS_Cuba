-- 0039_npc_employment_households.sql
--
-- Hogares individuales de NPC y registro de turnos de trabajo. Aditiva sobre
-- 0030 (economía nacional) y 0022 (instituciones). No duplica el ledger: los
-- salarios siguen pagándose por `economy_payroll_*`.

CREATE TABLE IF NOT EXISTS npc_household (
  world_id       text        NOT NULL,
  household_id   text        NOT NULL CHECK (household_id ~ '^[a-z0-9][a-z0-9_-]{1,63}$'),
  display_name   text        NOT NULL CHECK (length(display_name) BETWEEN 1 AND 120),
  home_place_id  text        NOT NULL CHECK (length(home_place_id) BETWEEN 1 AND 128),
  metadata       jsonb       NOT NULL DEFAULT '{}'::jsonb,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, household_id)
);

CREATE TABLE IF NOT EXISTS npc_household_member (
  world_id       text        NOT NULL,
  household_id   text        NOT NULL,
  npc_id         text        NOT NULL,
  role           text        NOT NULL CHECK (role IN (
                   'jefe_de_hogar', 'jefa_de_hogar', 'adulto', 'adulta', 'estudiante', 'menor', 'dependiente'
                 )),
  joined_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, household_id, npc_id),
  UNIQUE (world_id, npc_id),
  FOREIGN KEY (world_id, household_id)
    REFERENCES npc_household (world_id, household_id) ON DELETE CASCADE,
  FOREIGN KEY (world_id, npc_id)
    REFERENCES npc_agent (world_id, npc_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS npc_household_member_npc_idx
  ON npc_household_member (world_id, npc_id);

CREATE TABLE IF NOT EXISTS npc_work_shift (
  world_id       text        NOT NULL,
  shift_id       uuid        NOT NULL,
  npc_id         text        NOT NULL,
  cycle_key      text        NOT NULL CHECK (length(cycle_key) BETWEEN 1 AND 160),
  place_id       text        NOT NULL CHECK (length(place_id) BETWEEN 1 AND 128),
  job_id         text,
  company_id     text,
  employment_id  uuid,
  minutes        integer     NOT NULL CHECK (minutes > 0 AND minutes <= 1440),
  output_units   integer     NOT NULL DEFAULT 1 CHECK (output_units >= 0),
  occurred_at_ms bigint      NOT NULL CHECK (occurred_at_ms >= 0),
  created_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, shift_id),
  UNIQUE (world_id, npc_id, cycle_key),
  FOREIGN KEY (world_id, npc_id)
    REFERENCES npc_agent (world_id, npc_id) ON DELETE CASCADE,
  FOREIGN KEY (world_id, employment_id)
    REFERENCES economy_employment (world_id, employment_id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS npc_work_shift_npc_idx
  ON npc_work_shift (world_id, npc_id, occurred_at_ms DESC);
