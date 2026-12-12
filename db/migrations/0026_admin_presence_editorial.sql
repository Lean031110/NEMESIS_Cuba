-- 0026_admin_presence_editorial.sql
-- Presencia real, administración con MFA y CMS editorial.
--
-- Aditiva sobre 0025. No reescribe migraciones publicadas.
--
-- - La presencia se persiste en PostgreSQL: una fila por conexión y un
--   `expires_at` explícito. Las estadísticas cuentan personajes distintos, no
--   sesiones ni pestañas.
-- - Las cuentas administrativas son una identidad separada de la cuenta de
--   jugador. El secreto TOTP se guarda cifrado por la aplicación; aquí solo se
--   almacena el sobre cifrado.
-- - El contenido editorial comparte una tabla para noticias, anuncios, eventos
--   y notas de versión. Los campos propios de cada tipo viven en `metadata`.
-- - Las revisiones permiten detectar escrituras concurrentes y recuperar una
--   versión anterior.

CREATE TABLE IF NOT EXISTS player_presence (
  presence_id        uuid        PRIMARY KEY,
  character_id       uuid        NOT NULL REFERENCES character (character_id) ON DELETE CASCADE,
  session_id         uuid        REFERENCES player_session (session_id) ON DELETE CASCADE,
  connected_at       timestamptz NOT NULL DEFAULT now(),
  last_heartbeat_at  timestamptz NOT NULL DEFAULT now(),
  expires_at         timestamptz NOT NULL,
  disconnected_at    timestamptz,
  CHECK (expires_at > connected_at)
);

CREATE INDEX IF NOT EXISTS player_presence_online_idx
  ON player_presence (expires_at)
  WHERE disconnected_at IS NULL;

CREATE INDEX IF NOT EXISTS player_presence_character_idx
  ON player_presence (character_id, last_heartbeat_at DESC);

CREATE INDEX IF NOT EXISTS player_presence_session_idx
  ON player_presence (session_id)
  WHERE disconnected_at IS NULL;

CREATE TABLE IF NOT EXISTS admin_account (
  admin_id              uuid        PRIMARY KEY,
  username              text        NOT NULL CHECK (length(username) BETWEEN 3 AND 64),
  username_normalized   text        NOT NULL UNIQUE,
  password_hash         text        NOT NULL,
  role                  text        NOT NULL
                        CHECK (role IN ('superadmin', 'moderator', 'editor', 'auditor')),
  totp_secret_encrypted text        NOT NULL,
  totp_confirmed_at     timestamptz,
  recovery_code_hashes  text[]      NOT NULL DEFAULT '{}',
  disabled_at           timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS admin_session (
  session_id        uuid        PRIMARY KEY,
  admin_id          uuid        NOT NULL REFERENCES admin_account (admin_id) ON DELETE CASCADE,
  token_hash        char(64)    NOT NULL UNIQUE,
  csrf_token_hash   char(64)    NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  last_seen_at      timestamptz NOT NULL DEFAULT now(),
  expires_at        timestamptz NOT NULL,
  revoked_at        timestamptz,
  CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS admin_session_active_idx
  ON admin_session (admin_id, expires_at)
  WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS admin_audit (
  audit_id      bigserial   PRIMARY KEY,
  actor_id      text        NOT NULL,
  actor_role    text        NOT NULL,
  action        text        NOT NULL,
  target_type   text        NOT NULL,
  target_id     text        NOT NULL,
  reason        text,
  before_state  jsonb,
  after_state   jsonb,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS admin_audit_created_idx
  ON admin_audit (created_at DESC);

CREATE INDEX IF NOT EXISTS admin_audit_target_idx
  ON admin_audit (target_type, target_id, created_at DESC);

CREATE TABLE IF NOT EXISTS editorial_entry (
  entry_id        uuid        PRIMARY KEY,
  kind            text        NOT NULL
                  CHECK (kind IN ('news', 'announcement', 'event', 'release')),
  slug            text        NOT NULL
                  CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) BETWEEN 3 AND 120),
  title           text        NOT NULL CHECK (length(title) BETWEEN 3 AND 200),
  summary         text        NOT NULL CHECK (length(summary) BETWEEN 3 AND 500),
  body_markdown   text        NOT NULL CHECK (length(body_markdown) BETWEEN 1 AND 60000),
  category        text        NOT NULL CHECK (length(category) BETWEEN 1 AND 40),
  tags            text[]      NOT NULL DEFAULT '{}',
  cover_image_url text        CHECK (cover_image_url IS NULL OR length(cover_image_url) <= 500),
  author          text        NOT NULL CHECK (length(author) BETWEEN 1 AND 120),
  status          text        NOT NULL DEFAULT 'draft'
                  CHECK (status IN ('draft', 'scheduled', 'published', 'archived')),
  published_at    timestamptz,
  metadata        jsonb       NOT NULL DEFAULT '{}'::jsonb,
  version         integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  created_by      text        NOT NULL,
  updated_by      text        NOT NULL,
  UNIQUE (kind, slug)
);

CREATE INDEX IF NOT EXISTS editorial_public_idx
  ON editorial_entry (kind, status, published_at DESC);

CREATE INDEX IF NOT EXISTS editorial_due_idx
  ON editorial_entry (status, published_at)
  WHERE status = 'scheduled';

CREATE TABLE IF NOT EXISTS editorial_revision (
  revision_id   bigserial   PRIMARY KEY,
  entry_id      uuid        NOT NULL REFERENCES editorial_entry (entry_id) ON DELETE CASCADE,
  version       integer     NOT NULL,
  snapshot      jsonb       NOT NULL,
  author_id     text        NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (entry_id, version)
);

CREATE INDEX IF NOT EXISTS editorial_revision_entry_idx
  ON editorial_revision (entry_id, version DESC);

-- Notas internas y resolución de reportes. Nunca se publican.
ALTER TABLE public_report
  ADD COLUMN IF NOT EXISTS resolution text CHECK (resolution IS NULL OR length(resolution) <= 4000);

CREATE TABLE IF NOT EXISTS public_report_note (
  note_id      uuid        PRIMARY KEY,
  report_id    uuid        NOT NULL REFERENCES public_report (report_id) ON DELETE CASCADE,
  author_id    text        NOT NULL,
  body         text        NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS public_report_note_report_idx
  ON public_report_note (report_id, created_at DESC);
