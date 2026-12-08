-- 0004_account_identity.sql
-- Identidad propia de NÉMESIS CUBA: cuenta, personaje, sesión y tokens.
--
-- Aditiva sobre 0003: no modifica migraciones ya publicadas. Cuenta y personaje
-- son entidades distintas; el personaje es el `player_id` del movimiento.
--
-- Seguridad:
-- - Solo se guarda el hash SHA-256 del token de sesión, del token CSRF y de los
--   tokens de verificación/recuperación. Nunca el valor en claro.
-- - El correo y el hash de contraseña viven en `account`; los endpoints
--   públicos del jugador no los exponen.
-- - Nombre completo y teléfono son opcionales y privados
--   (`account_private_profile`), no se piden en el registro inicial.
-- - Una cuenta tiene un personaje activo (UNIQUE account_id) en la primera
--   versión.
--
-- Sin BEGIN/COMMIT: la transacción la controla `runMigrations()`.

CREATE TABLE IF NOT EXISTS account (
  account_id           uuid        PRIMARY KEY,
  username             text        NOT NULL CHECK (length(username) BETWEEN 3 AND 32),
  username_normalized  text        NOT NULL CHECK (username_normalized = lower(username_normalized)),
  email                text        NOT NULL CHECK (length(email) BETWEEN 3 AND 254),
  email_normalized     text        NOT NULL CHECK (email_normalized = lower(email_normalized)),
  password_hash        text        NOT NULL CHECK (length(password_hash) BETWEEN 20 AND 512),
  email_verified_at    timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT account_username_normalized_key UNIQUE (username_normalized),
  CONSTRAINT account_email_normalized_key UNIQUE (email_normalized)
);

CREATE TABLE IF NOT EXISTS account_private_profile (
  account_id  uuid        PRIMARY KEY REFERENCES account (account_id) ON DELETE CASCADE,
  full_name   text        CHECK (full_name IS NULL OR length(full_name) BETWEEN 1 AND 120),
  phone       text        CHECK (phone IS NULL OR length(phone) BETWEEN 3 AND 32),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS character (
  character_id  uuid        PRIMARY KEY,
  account_id    uuid        NOT NULL REFERENCES account (account_id) ON DELETE CASCADE,
  name          text        NOT NULL CHECK (length(name) BETWEEN 3 AND 32),
  world_id      text        NOT NULL CHECK (length(world_id) BETWEEN 1 AND 64),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT character_one_active_per_account UNIQUE (account_id)
);

CREATE INDEX IF NOT EXISTS character_world_idx ON character (world_id);

CREATE TABLE IF NOT EXISTS player_session (
  session_id        uuid        PRIMARY KEY,
  account_id        uuid        NOT NULL REFERENCES account (account_id) ON DELETE CASCADE,
  character_id      uuid        NOT NULL REFERENCES character (character_id) ON DELETE CASCADE,
  token_hash        char(64)    NOT NULL UNIQUE,
  csrf_token_hash   char(64)    NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  last_seen_at      timestamptz NOT NULL DEFAULT now(),
  expires_at        timestamptz NOT NULL,
  revoked_at        timestamptz,
  CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS player_session_active_idx
  ON player_session (account_id, expires_at)
  WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS email_verification_token (
  token_id    uuid        PRIMARY KEY,
  account_id  uuid        NOT NULL REFERENCES account (account_id) ON DELETE CASCADE,
  token_hash  char(64)    NOT NULL UNIQUE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS email_verification_account_idx
  ON email_verification_token (account_id)
  WHERE used_at IS NULL;

CREATE TABLE IF NOT EXISTS password_reset_token (
  token_id    uuid        PRIMARY KEY,
  account_id  uuid        NOT NULL REFERENCES account (account_id) ON DELETE CASCADE,
  token_hash  char(64)    NOT NULL UNIQUE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS password_reset_account_idx
  ON password_reset_token (account_id)
  WHERE used_at IS NULL;

-- Límite de intentos respaldado por PostgreSQL: sobrevive a reinicios y es
-- compartido por todas las instancias. Ventana fija; las filas antiguas se
-- pueden purgar sin afectar a la corrección.
CREATE TABLE IF NOT EXISTS auth_rate_limit (
  scope         text        NOT NULL CHECK (length(scope) BETWEEN 1 AND 200),
  window_start  timestamptz NOT NULL,
  attempts      integer     NOT NULL CHECK (attempts > 0),
  PRIMARY KEY (scope, window_start)
);
