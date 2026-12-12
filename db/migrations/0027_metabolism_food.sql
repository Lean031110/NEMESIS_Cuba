-- 0027_metabolism_food.sql
--
-- Metabolismo y alimentación. Migración **aditiva**: no altera
-- `economy_state_product` ni su checksum de reglas, y no reescribe las
-- migraciones históricas.
--
-- Origen y significado de los datos:
-- - `game_food_effect` declara, por mundo y producto del catálogo estatal, el
--   efecto alimenticio por unidad (saciedad y energía). No es
--   nutrición real. Un producto sin fila aquí NO es consumible como alimento
--   (por ejemplo `jabon`). La migración 0028 inicializa los efectos.
-- - `game_food_consumption` es el registro idempotente y auditable de cada
--   consumo: la clave única (mundo, personaje, idempotency_key) serializa dos
--   peticiones iguales y permite reproducir el recibo sin descontar dos veces.
-- - El índice `game_character_life_due_idx` permite al trabajador recorrer por
--   lotes solo los personajes atrasados (los más antiguos primero) sin barrer
--   toda la tabla en cada iteración.
--
-- Sin BEGIN/COMMIT: la transacción y el checksum los controla runMigrations().

-- 0026 did not record closed clock pauses. Never guess the excluded time of
-- an unsettled legacy siesta. Operators must drain them using the 0026 code
-- and keep old writers fenced throughout cutover (see docs/metabolism).
LOCK TABLE game_world_clock IN SHARE MODE;
LOCK TABLE game_character_life IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM game_character_life WHERE siesta_started_ms IS NOT NULL) THEN
    RAISE EXCEPTION '0027: unsettled legacy siestas; settle them with the 0026 runtime before upgrading';
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS game_food_effect (
  world_id         text        NOT NULL CHECK (length(world_id) BETWEEN 1 AND 64),
  product_id       text        NOT NULL CHECK (product_id ~ '^[a-z0-9][a-z0-9_-]{1,63}$'),
  satiety_per_unit integer     NOT NULL CHECK (satiety_per_unit BETWEEN 0 AND 100),
  energy_per_unit  integer     NOT NULL CHECK (energy_per_unit BETWEEN -100 AND 100),
  description      text        NOT NULL DEFAULT '' CHECK (length(description) <= 280),
  test_only        boolean     NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, product_id),
  FOREIGN KEY (world_id, product_id)
    REFERENCES economy_state_product (world_id, product_id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS game_food_consumption (
  world_id         text        NOT NULL CHECK (length(world_id) BETWEEN 1 AND 64),
  character_id     uuid        NOT NULL REFERENCES character (character_id) ON DELETE CASCADE,
  idempotency_key  text        NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 128),
  request_hash     char(64)    NOT NULL,
  product_id       text        NOT NULL,
  units            integer     NOT NULL CHECK (units >= 1 AND units <= 20),
  status           text        NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending', 'committed')),
  satiety_before   numeric(6,3),
  satiety_after    numeric(6,3),
  energy_before    numeric(6,3),
  energy_after     numeric(6,3),
  result           jsonb,
  created_at       timestamptz NOT NULL DEFAULT now(),
  committed_at     timestamptz,
  PRIMARY KEY (world_id, character_id, idempotency_key),
  FOREIGN KEY (character_id,world_id) REFERENCES character(character_id,world_id) ON DELETE CASCADE,
  CHECK (status <> 'committed' OR (result IS NOT NULL AND committed_at IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS game_food_consumption_recent_idx
  ON game_food_consumption (world_id, character_id, created_at DESC);

CREATE INDEX IF NOT EXISTS game_character_life_due_idx
  ON game_character_life (world_id, last_applied_ms);

-- Preserve sub-millipoint decay between checkpoints without changing API rounding.
ALTER TABLE game_character_life
  ALTER COLUMN energy TYPE numeric(17,14),
  ALTER COLUMN hunger TYPE numeric(17,14);

-- World pauses are rare. Keep their real-time intervals so an offline siesta
-- can be settled at its actual end, even after multiple clock transitions.
CREATE TABLE game_clock_pause (
  world_id text NOT NULL REFERENCES game_world_clock(world_id) ON DELETE CASCADE,
  clock_version bigint NOT NULL,
  start_ms bigint NOT NULL,
  end_ms bigint CHECK (end_ms >= start_ms),
  PRIMARY KEY(world_id,clock_version)
);
CREATE UNIQUE INDEX game_clock_pause_open ON game_clock_pause(world_id) WHERE end_ms IS NULL;
CREATE INDEX game_clock_pause_end ON game_clock_pause(world_id,end_ms);
INSERT INTO game_clock_pause(world_id,clock_version,start_ms)
  SELECT world_id,version,paused_at_ms FROM game_world_clock WHERE paused_at_ms IS NOT NULL;

-- A 0026 process updates only game_world_clock. Refuse its transitions after
-- cutover: both parts of a transition must already agree in this transaction.
CREATE FUNCTION check_clock_pause_transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.paused_at_ms IS NOT DISTINCT FROM OLD.paused_at_ms THEN RETURN NEW; END IF;
  IF NEW.paused_at_ms IS NULL THEN
    IF EXISTS (SELECT 1 FROM game_clock_pause WHERE world_id=NEW.world_id AND end_ms IS NULL)
       OR NOT EXISTS (SELECT 1 FROM game_clock_pause WHERE world_id=OLD.world_id
                      AND clock_version=OLD.version AND start_ms=OLD.paused_at_ms
                      AND end_ms=NEW.last_real_ms) THEN
      RAISE EXCEPTION '0027: clock resume requires the matching closed pause' USING ERRCODE='23514';
    END IF;
  ELSIF NOT EXISTS (SELECT 1 FROM game_clock_pause WHERE world_id=NEW.world_id
                    AND clock_version=NEW.version AND start_ms=NEW.paused_at_ms AND end_ms IS NULL) THEN
    RAISE EXCEPTION '0027: clock transition requires the matching open pause' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER check_clock_pause_transition BEFORE UPDATE OF paused_at_ms ON game_world_clock
FOR EACH ROW EXECUTE FUNCTION check_clock_pause_transition();
