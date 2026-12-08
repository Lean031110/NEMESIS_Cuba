-- 0007_game_core.sql
-- Núcleo lúdico persistente: reloj del mundo, vida/siesta y auditoría general.
--
-- El reloj guarda el tiempo del mundo en `epoch_ms` y el instante real de la
-- última sincronización en `last_real_ms`. Mientras no está pausado, el tiempo
-- del mundo es `epoch_ms + (ahora - last_real_ms)`. Pausar sincroniza primero,
-- de modo que una pausa no pierde ni regala tiempo.
--
-- La siesta es una ventana de 30 s del personaje. La vista de tiempo del
-- personaje excluye esa ventana; el reloj global no se detiene para todos.
--
-- Sin BEGIN/COMMIT: la transacción y el checksum los controla runMigrations().

CREATE TABLE IF NOT EXISTS game_world_clock (
  world_id       text        PRIMARY KEY CHECK (length(world_id) BETWEEN 1 AND 64),
  epoch_ms       bigint      NOT NULL CHECK (epoch_ms >= 0),
  last_real_ms   bigint      NOT NULL CHECK (last_real_ms >= 0),
  tick_ms        bigint      NOT NULL DEFAULT 60000 CHECK (tick_ms > 0),
  paused_at_ms   bigint      CHECK (paused_at_ms IS NULL OR paused_at_ms >= 0),
  pause_reason   text        CHECK (pause_reason IS NULL OR length(pause_reason) BETWEEN 1 AND 120),
  version        bigint      NOT NULL DEFAULT 1 CHECK (version >= 1),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CHECK ((paused_at_ms IS NULL) = (pause_reason IS NULL))
);

CREATE TABLE IF NOT EXISTS game_character_life (
  world_id           text        NOT NULL CHECK (length(world_id) BETWEEN 1 AND 64),
  character_id       uuid        NOT NULL REFERENCES character (character_id) ON DELETE CASCADE,
  energy             numeric(6,3) NOT NULL DEFAULT 100 CHECK (energy >= 0 AND energy <= 100),
  hunger             numeric(6,3) NOT NULL DEFAULT 100 CHECK (hunger >= 0 AND hunger <= 100),
  mood               text        NOT NULL DEFAULT 'neutral'
                     CHECK (mood IN ('neutral', 'bien', 'cansado', 'hambriento', 'mal')),
  siesta_started_ms  bigint      CHECK (siesta_started_ms IS NULL OR siesta_started_ms >= 0),
  siesta_ends_ms     bigint      CHECK (siesta_ends_ms IS NULL OR siesta_ends_ms >= 0),
  last_applied_ms    bigint      NOT NULL CHECK (last_applied_ms >= 0),
  version            bigint      NOT NULL DEFAULT 1 CHECK (version >= 1),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, character_id),
  CHECK ((siesta_started_ms IS NULL) = (siesta_ends_ms IS NULL)),
  CHECK (siesta_ends_ms IS NULL OR siesta_ends_ms = siesta_started_ms + 30000)
);

CREATE TABLE IF NOT EXISTS game_audit_log (
  id             uuid        PRIMARY KEY,
  world_id       text        NOT NULL CHECK (length(world_id) BETWEEN 1 AND 64),
  actor_id       text        NOT NULL CHECK (length(actor_id) BETWEEN 1 AND 128),
  actor_kind     text        NOT NULL CHECK (actor_kind IN ('player', 'admin', 'system', 'npc')),
  action         text        NOT NULL CHECK (length(action) BETWEEN 3 AND 80),
  subject        text        CHECK (subject IS NULL OR length(subject) BETWEEN 1 AND 128),
  details        jsonb       NOT NULL DEFAULT '{}'::jsonb,
  correlation_id text        CHECK (correlation_id IS NULL OR length(correlation_id) BETWEEN 1 AND 128),
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS game_audit_log_recent_idx
  ON game_audit_log (world_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS game_audit_log_actor_idx
  ON game_audit_log (world_id, actor_id, created_at DESC);
