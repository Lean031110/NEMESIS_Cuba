-- 0009_missions_core.sql
-- Misiones y recompensas idempotentes.
--
-- Las definiciones son datos administrables. La condición se evalúa en el
-- servidor contra hechos persistidos; nunca se acepta "completado" del cliente.
-- La recompensa se congela en el reclamo para que un cambio posterior de la
-- definición no altere una operación histórica.

CREATE TABLE IF NOT EXISTS game_mission (
  world_id         text        NOT NULL CHECK (length(world_id) BETWEEN 1 AND 64),
  mission_id       text        NOT NULL CHECK (mission_id ~ '^[a-z0-9][a-z0-9_-]{1,63}$'),
  title            text        NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  description      text        NOT NULL DEFAULT '' CHECK (length(description) <= 500),
  condition        jsonb       NOT NULL,
  reward_cup_minor bigint      NOT NULL DEFAULT 0 CHECK (reward_cup_minor >= 0),
  active           boolean     NOT NULL DEFAULT true,
  version          bigint      NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, mission_id)
);

CREATE TABLE IF NOT EXISTS game_mission_claim (
  world_id         text        NOT NULL,
  character_id     text        NOT NULL CHECK (length(character_id) BETWEEN 1 AND 128),
  mission_id       text        NOT NULL,
  status           text        NOT NULL CHECK (status IN ('pending', 'paid')),
  reward_cup_minor bigint      NOT NULL CHECK (reward_cup_minor >= 0),
  journal_id       uuid,
  claimed_at       timestamptz NOT NULL DEFAULT now(),
  paid_at          timestamptz,
  version          bigint      NOT NULL DEFAULT 1 CHECK (version >= 1),
  PRIMARY KEY (world_id, character_id, mission_id),
  FOREIGN KEY (world_id, mission_id)
    REFERENCES game_mission (world_id, mission_id) ON DELETE RESTRICT,
  CHECK (status = 'pending' OR paid_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS game_mission_claim_recent_idx
  ON game_mission_claim (world_id, character_id, claimed_at DESC);
