-- 0036_world_safety_heartbeat.sql
--
-- Latido operativo del worker autónomo. `game_world_clock.last_real_ms` es el
-- ancla del tiempo, no un heartbeat: se conserva aunque el worker se detenga.
-- Esta tabla permite distinguir «el reloj puede calcularse» de «alguien sigue
-- simulando el mundo».
--
-- Es aditiva. La escribe el worker al completar cada ciclo y la lee la
-- evaluación de seguridad. No participa en la cadena de eventos del runtime.

CREATE TABLE IF NOT EXISTS world_safety_heartbeat (
  world_id        text        PRIMARY KEY,
  last_worker_ms  bigint      NOT NULL CHECK (last_worker_ms >= 0),
  last_tick       bigint      NOT NULL DEFAULT 0 CHECK (last_tick >= 0),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
