-- 0015_social_integrity.sql
-- Refuerza la integridad de la red social:
--   * visibilidad independiente de provincia;
--   * claves foráneas compuestas (personaje, mundo) para perfiles, solicitudes
--     y visitas;
--   * validación de que una relación entre UUIDs pertenece al mismo mundo.
--
-- No modifica 0014: los upgrades desde una base existente se aplican aquí.
-- Sin BEGIN/COMMIT: la transacción y el checksum los controla runMigrations().

ALTER TABLE game_profile
  ADD COLUMN IF NOT EXISTS show_province boolean NOT NULL DEFAULT true;

CREATE UNIQUE INDEX IF NOT EXISTS character_character_world_uidx
  ON character (character_id, world_id);

ALTER TABLE game_profile
  DROP CONSTRAINT IF EXISTS game_profile_character_id_fkey;
ALTER TABLE game_profile
  ADD CONSTRAINT game_profile_character_world_fkey
  FOREIGN KEY (character_id, world_id)
  REFERENCES character (character_id, world_id) ON DELETE CASCADE;

ALTER TABLE game_friend_request
  DROP CONSTRAINT IF EXISTS game_friend_request_from_id_fkey;
ALTER TABLE game_friend_request
  DROP CONSTRAINT IF EXISTS game_friend_request_to_id_fkey;
ALTER TABLE game_friend_request
  ADD CONSTRAINT game_friend_request_from_world_fkey
  FOREIGN KEY (from_id, world_id)
  REFERENCES character (character_id, world_id) ON DELETE CASCADE;
ALTER TABLE game_friend_request
  ADD CONSTRAINT game_friend_request_to_world_fkey
  FOREIGN KEY (to_id, world_id)
  REFERENCES character (character_id, world_id) ON DELETE CASCADE;

ALTER TABLE game_profile_visit
  DROP CONSTRAINT IF EXISTS game_profile_visit_visitor_id_fkey;
ALTER TABLE game_profile_visit
  DROP CONSTRAINT IF EXISTS game_profile_visit_host_id_fkey;
ALTER TABLE game_profile_visit
  ADD CONSTRAINT game_profile_visit_visitor_world_fkey
  FOREIGN KEY (visitor_id, world_id)
  REFERENCES character (character_id, world_id) ON DELETE CASCADE;
ALTER TABLE game_profile_visit
  ADD CONSTRAINT game_profile_visit_host_world_fkey
  FOREIGN KEY (host_id, world_id)
  REFERENCES character (character_id, world_id) ON DELETE CASCADE;

CREATE OR REPLACE FUNCTION game_relationship_validate_world()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  owner_world text;
  target_world text;
BEGIN
  IF NEW.owner_id ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$' THEN
    SELECT world_id INTO owner_world FROM character WHERE character_id = NEW.owner_id::uuid;
    IF owner_world IS NULL OR owner_world <> NEW.world_id THEN
      RAISE EXCEPTION 'game_relationship.owner_id no pertenece al mundo %', NEW.world_id;
    END IF;
  END IF;
  IF NEW.target_id ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$' THEN
    SELECT world_id INTO target_world FROM character WHERE character_id = NEW.target_id::uuid;
    IF target_world IS NULL OR target_world <> NEW.world_id THEN
      RAISE EXCEPTION 'game_relationship.target_id no pertenece al mundo %', NEW.world_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS game_relationship_world_guard ON game_relationship;
CREATE TRIGGER game_relationship_world_guard
  BEFORE INSERT OR UPDATE ON game_relationship
  FOR EACH ROW EXECUTE FUNCTION game_relationship_validate_world();
