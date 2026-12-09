-- 0025_player_institutions.sql
--
-- Instituciones y membresías. Aditiva sobre 0024: no altera tablas, columnas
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
