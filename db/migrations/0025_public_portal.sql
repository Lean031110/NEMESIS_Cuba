-- 0025_public_portal.sql
-- Portal público, configuración inicial del personaje y canales de participación.
--
-- Aditiva sobre 0024. No modifica migraciones publicadas.
--
-- Decisiones:
-- - La fuente autoritativa del origen es `character.origin_territory_id`
--   (0023/0024), un id de primer nivel del catálogo nacional. Esta migración
--   añade `character_origin` solo como detalle municipal subordinado: no repite
--   la provincia ni crea un segundo origen. La API valida que el municipio
--   pertenezca al territorio canónico antes de escribir.
-- - La apariencia se guarda como claves de un catálogo explícito y
--   recuperable; no hay claves inventadas por la interfaz.
-- - Debates, sugerencias y reportes son tablas distintas porque tienen
--   políticas de privacidad distintas: los debates son públicos, las
--   sugerencias solo se publican con consentimiento y los reportes son
--   privados.
-- - Los reportes no guardan correo ni teléfono: el seguimiento usa un código
--   opaco y la identidad se resuelve desde la sesión.
--
-- Sin BEGIN/COMMIT: la transacción la controla `runMigrations()`.

CREATE TABLE IF NOT EXISTS character_origin (
  world_id               text        NOT NULL CHECK (length(world_id) BETWEEN 1 AND 64),
  character_id           uuid        NOT NULL REFERENCES character (character_id) ON DELETE CASCADE,
  municipality_id        text        CHECK (
                           municipality_id IS NULL
                           OR municipality_id ~ '^[a-z0-9][a-z0-9-]{1,63}$'
                         ),
  catalog_version        text        NOT NULL CHECK (length(catalog_version) BETWEEN 1 AND 32),
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, character_id)
);

CREATE TABLE IF NOT EXISTS character_appearance (
  world_id        text        NOT NULL CHECK (length(world_id) BETWEEN 1 AND 64),
  character_id    uuid        NOT NULL REFERENCES character (character_id) ON DELETE CASCADE,
  skin            text        NOT NULL CHECK (skin ~ '^[a-z0-9][a-z0-9_-]{0,31}$'),
  hair_style      text        NOT NULL CHECK (hair_style ~ '^[a-z0-9][a-z0-9_-]{0,31}$'),
  hair_color      text        NOT NULL CHECK (hair_color ~ '^[a-z0-9][a-z0-9_-]{0,31}$'),
  outfit          text        NOT NULL CHECK (outfit ~ '^[a-z0-9][a-z0-9_-]{0,31}$'),
  accessory       text        NOT NULL CHECK (accessory ~ '^[a-z0-9][a-z0-9_-]{0,31}$'),
  version         bigint      NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, character_id)
);

CREATE TABLE IF NOT EXISTS community_thread (
  thread_id             uuid        PRIMARY KEY,
  slug                  text        NOT NULL UNIQUE
                        CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) BETWEEN 6 AND 120),
  category              text        NOT NULL
                        CHECK (category IN ('general', 'mundo', 'economia', 'vivienda', 'ayuda', 'tecnico')),
  title                 text        NOT NULL CHECK (length(title) BETWEEN 6 AND 120),
  body                  text        NOT NULL CHECK (length(body) BETWEEN 20 AND 8000),
  author_character_id   uuid        NOT NULL REFERENCES character (character_id) ON DELETE CASCADE,
  status                text        NOT NULL DEFAULT 'published'
                        CHECK (status IN ('published', 'hidden', 'locked')),
  pinned                boolean     NOT NULL DEFAULT false,
  reply_count           integer     NOT NULL DEFAULT 0 CHECK (reply_count >= 0),
  reaction_count        integer     NOT NULL DEFAULT 0 CHECK (reaction_count >= 0),
  last_activity_at      timestamptz NOT NULL DEFAULT now(),
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS community_thread_listing_idx
  ON community_thread (status, pinned DESC, last_activity_at DESC);

CREATE INDEX IF NOT EXISTS community_thread_category_idx
  ON community_thread (category, last_activity_at DESC);

CREATE TABLE IF NOT EXISTS community_post (
  post_id               uuid        PRIMARY KEY,
  thread_id             uuid        NOT NULL REFERENCES community_thread (thread_id) ON DELETE CASCADE,
  author_character_id   uuid        NOT NULL REFERENCES character (character_id) ON DELETE CASCADE,
  body                  text        NOT NULL CHECK (length(body) BETWEEN 2 AND 4000),
  status                text        NOT NULL DEFAULT 'published'
                        CHECK (status IN ('published', 'hidden')),
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS community_post_thread_idx
  ON community_post (thread_id, created_at);

CREATE TABLE IF NOT EXISTS community_reaction (
  thread_id      uuid        NOT NULL REFERENCES community_thread (thread_id) ON DELETE CASCADE,
  character_id   uuid        NOT NULL REFERENCES character (character_id) ON DELETE CASCADE,
  kind           text        NOT NULL DEFAULT 'support' CHECK (kind IN ('support')),
  created_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (thread_id, character_id, kind)
);

CREATE TABLE IF NOT EXISTS public_report (
  report_id               uuid        PRIMARY KEY,
  tracking_code           text        NOT NULL UNIQUE
                          CHECK (tracking_code ~ '^NC-[A-Z0-9]{8}$'),
  reporter_character_id   uuid        NOT NULL REFERENCES character (character_id) ON DELETE CASCADE,
  category                text        NOT NULL
                          CHECK (category IN ('visual', 'funcionamiento', 'acceso', 'jugabilidad',
                                              'rendimiento', 'seguridad', 'conducta')),
  title                   text        NOT NULL CHECK (length(title) BETWEEN 6 AND 140),
  description             text        NOT NULL CHECK (length(description) BETWEEN 20 AND 6000),
  steps                   text        CHECK (steps IS NULL OR length(steps) BETWEEN 1 AND 4000),
  expected                text        CHECK (expected IS NULL OR length(expected) BETWEEN 1 AND 2000),
  actual                  text        CHECK (actual IS NULL OR length(actual) BETWEEN 1 AND 2000),
  device                  text        CHECK (device IS NULL OR length(device) BETWEEN 1 AND 120),
  browser                 text        CHECK (browser IS NULL OR length(browser) BETWEEN 1 AND 120),
  status                  text        NOT NULL DEFAULT 'open'
                          CHECK (status IN ('open', 'triaged', 'resolved', 'closed')),
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS public_report_reporter_idx
  ON public_report (reporter_character_id, created_at DESC);

CREATE INDEX IF NOT EXISTS public_report_queue_idx
  ON public_report (status, created_at DESC);

CREATE TABLE IF NOT EXISTS public_suggestion (
  suggestion_id           uuid        PRIMARY KEY,
  author_character_id     uuid        NOT NULL REFERENCES character (character_id) ON DELETE CASCADE,
  category                text        NOT NULL
                          CHECK (category IN ('jugabilidad', 'mundo', 'economia', 'social', 'accesibilidad',
                                              'rendimiento', 'contenido')),
  title                   text        NOT NULL CHECK (length(title) BETWEEN 6 AND 140),
  body                    text        NOT NULL CHECK (length(body) BETWEEN 20 AND 6000),
  status                  text        NOT NULL DEFAULT 'review'
                          CHECK (status IN ('review', 'accepted', 'rejected', 'implemented')),
  consent_public          boolean     NOT NULL DEFAULT false,
  vote_count              integer     NOT NULL DEFAULT 0 CHECK (vote_count >= 0),
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS public_suggestion_public_idx
  ON public_suggestion (status, vote_count DESC, created_at DESC)
  WHERE consent_public;

CREATE INDEX IF NOT EXISTS public_suggestion_author_idx
  ON public_suggestion (author_character_id, created_at DESC);

CREATE TABLE IF NOT EXISTS suggestion_vote (
  suggestion_id   uuid        NOT NULL REFERENCES public_suggestion (suggestion_id) ON DELETE CASCADE,
  character_id    uuid        NOT NULL REFERENCES character (character_id) ON DELETE CASCADE,
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (suggestion_id, character_id)
);
