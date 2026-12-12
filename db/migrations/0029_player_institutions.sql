-- 0029_player_institutions.sql
--
-- Instituciones y membresías. Aditiva sobre 0028: no altera tablas, columnas
-- ni datos existentes.
--
-- Modelo:
-- - `player_institution`: organización de un mundo. `kind` es un catálogo cerrado
--   (hospital, enterprise, government, community) y `owner_character_id` es
--   quien la fundó. `idempotency_key` evita crear dos veces la misma
--   institución si el cliente reintenta.
-- - `player_institution_membership`: rol de cada personaje dentro de la institución.
--   El estado `removed` conserva la historia sin dar acceso.
-- - `player_institution_invitation`: invitación con clave de idempotencia, vencimiento
--   y un único pendiente por institución/persona.
--
-- Reglas que la base puede sostener por sí sola:
-- - un nombre visible puede repetirse, pero el `slug` es único por mundo;
-- - una persona no puede tener dos membresías en la misma institución;
-- - no puede haber dos invitaciones pendientes para la misma persona en la
--   misma institución;
-- - una invitación respondida deja de estar pendiente.
--
-- Las reglas de rango y permisos viven en `@nemesis/domain` y se aplican en el
-- store dentro de la misma transacción. La base no intenta sustituirlas.
--
-- Sin BEGIN/COMMIT: la transacción y el checksum los controla runMigrations().

CREATE TABLE IF NOT EXISTS player_institution (
  institution_id      uuid        PRIMARY KEY,
  world_id            text        NOT NULL CHECK (length(world_id) BETWEEN 1 AND 64),
  kind                text        NOT NULL
                      CHECK (kind IN ('hospital', 'enterprise', 'government', 'community')),
  name                text        NOT NULL CHECK (length(name) BETWEEN 3 AND 60),
  slug                text        NOT NULL CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,59}$'),
  description         text        CHECK (description IS NULL OR length(description) BETWEEN 1 AND 280),
  status              text        NOT NULL DEFAULT 'active'
                      CHECK (status IN ('active', 'archived')),
  owner_character_id  uuid        NOT NULL REFERENCES character (character_id) ON DELETE RESTRICT,
  idempotency_key     text        NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 128),
  version             bigint      NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT player_institution_world_slug_key UNIQUE (world_id, slug),
  CONSTRAINT player_institution_world_id_key UNIQUE (world_id, institution_id),
  CONSTRAINT player_institution_creation_key UNIQUE (world_id, owner_character_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS player_institution_directory_idx
  ON player_institution (world_id, status, kind, name);

CREATE INDEX IF NOT EXISTS player_institution_owner_idx
  ON player_institution (world_id, owner_character_id, status);

CREATE TABLE IF NOT EXISTS player_institution_membership (
  world_id        text        NOT NULL CHECK (length(world_id) BETWEEN 1 AND 64),
  institution_id  uuid        NOT NULL,
  character_id    uuid        NOT NULL REFERENCES character (character_id) ON DELETE CASCADE,
  role_key        text        NOT NULL CHECK (length(role_key) BETWEEN 1 AND 32),
  status          text        NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active', 'removed')),
  institution_slot smallint,
  character_slot smallint,
  CHECK ((status = 'active' AND institution_slot IS NOT NULL AND institution_slot BETWEEN 1 AND 200
                            AND character_slot IS NOT NULL AND character_slot BETWEEN 1 AND 10)
      OR (status = 'removed' AND institution_slot IS NULL AND character_slot IS NULL)),
  UNIQUE (world_id,institution_id,institution_slot),
  UNIQUE (world_id,character_id,character_slot),
  joined_at       timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  version         bigint      NOT NULL DEFAULT 1 CHECK (version >= 1),
  PRIMARY KEY (world_id, institution_id, character_id),
  CONSTRAINT player_institution_membership_institution_fk
    FOREIGN KEY (world_id, institution_id)
    REFERENCES player_institution (world_id, institution_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS player_institution_membership_character_idx
  ON player_institution_membership (world_id, character_id, status);

CREATE INDEX IF NOT EXISTS player_institution_membership_institution_idx
  ON player_institution_membership (world_id, institution_id, status, role_key);

CREATE TABLE IF NOT EXISTS player_institution_invitation (
  invitation_id             uuid        PRIMARY KEY,
  world_id                  text        NOT NULL CHECK (length(world_id) BETWEEN 1 AND 64),
  institution_id            uuid        NOT NULL,
  invitee_character_id      uuid        NOT NULL REFERENCES character (character_id) ON DELETE CASCADE,
  invited_by_character_id   uuid        NOT NULL REFERENCES character (character_id) ON DELETE RESTRICT,
  role_key                  text        NOT NULL CHECK (length(role_key) BETWEEN 1 AND 32),
  status                    text        NOT NULL DEFAULT 'pending'
                            CHECK (status IN ('pending', 'accepted', 'declined', 'expired', 'revoked')),
  idempotency_key           text        NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 128),
  expires_at                timestamptz NOT NULL,
  created_at                timestamptz NOT NULL DEFAULT now(),
  responded_at              timestamptz,
  CONSTRAINT player_institution_invitation_institution_fk
    FOREIGN KEY (world_id, institution_id)
    REFERENCES player_institution (world_id, institution_id) ON DELETE CASCADE,
  CONSTRAINT player_institution_invitation_idempotency_key
    UNIQUE (world_id, invited_by_character_id, idempotency_key),
  CHECK (responded_at IS NULL OR status <> 'pending')
);

CREATE UNIQUE INDEX IF NOT EXISTS player_institution_invitation_pending_idx
  ON player_institution_invitation (world_id, institution_id, invitee_character_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS player_institution_invitation_invitee_idx
  ON player_institution_invitation (world_id, invitee_character_id, status, expires_at);

CREATE INDEX IF NOT EXISTS player_institution_invitation_institution_idx
  ON player_institution_invitation (world_id, institution_id, status, created_at DESC);

ALTER TABLE player_institution ADD FOREIGN KEY (owner_character_id,world_id) REFERENCES character(character_id,world_id);

ALTER TABLE player_institution_membership ADD FOREIGN KEY (character_id,world_id) REFERENCES character(character_id,world_id);

ALTER TABLE player_institution_invitation ADD FOREIGN KEY (invitee_character_id,world_id) REFERENCES character(character_id,world_id);

ALTER TABLE player_institution_invitation ADD FOREIGN KEY (invited_by_character_id,world_id) REFERENCES character(character_id,world_id);

-- Unique bounded slots enforce both caps even for concurrent direct SQL writers.
CREATE FUNCTION allocate_institution_slots() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.world_id,NEW.institution_id,NEW.character_id) IS DISTINCT FROM (OLD.world_id,OLD.institution_id,OLD.character_id) THEN
    RAISE EXCEPTION 'immutable membership identity' USING ERRCODE='23514';
  END IF;
  IF NEW.status = 'removed' THEN
    NEW.institution_slot := NULL;
    NEW.character_slot := NULL;
  ELSIF TG_OP = 'INSERT' OR OLD.status = 'removed' THEN
    PERFORM 1 FROM player_institution WHERE institution_id = NEW.institution_id AND world_id = NEW.world_id AND status='active' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'inactive institution' USING ERRCODE='23514'; END IF;
    PERFORM 1 FROM character WHERE character_id = NEW.character_id AND world_id = NEW.world_id FOR NO KEY UPDATE;
    SELECT min(n) INTO NEW.institution_slot FROM generate_series(1,200) n WHERE NOT EXISTS
      (SELECT 1 FROM player_institution_membership WHERE world_id=NEW.world_id AND institution_id=NEW.institution_id AND institution_slot=n);
    SELECT min(n) INTO NEW.character_slot FROM generate_series(1,10) n WHERE NOT EXISTS
      (SELECT 1 FROM player_institution_membership WHERE world_id=NEW.world_id AND character_id=NEW.character_id AND character_slot=n);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER institution_slots BEFORE INSERT OR UPDATE ON player_institution_membership
FOR EACH ROW EXECUTE FUNCTION allocate_institution_slots();

ALTER TABLE player_institution_invitation ADD COLUMN renewed_by uuid,
  ADD FOREIGN KEY(renewed_by,world_id) REFERENCES character(character_id,world_id);

CREATE TABLE player_institution_receipt (
  world_id text NOT NULL, actor_id uuid NOT NULL, operation text NOT NULL,
  idempotency_key text NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 128),
  request_hash char(64) NOT NULL, result jsonb,
  PRIMARY KEY(world_id,actor_id,operation,idempotency_key),
  FOREIGN KEY(actor_id,world_id) REFERENCES character(character_id,world_id)
);
