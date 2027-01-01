-- Antes de la apertura de interiores todas las rutas pertenecen al barrio.
ALTER TABLE player_movement_route
  ADD COLUMN IF NOT EXISTS zone_id text NOT NULL DEFAULT 'barrio-primer-encuentro'
  CHECK (length(zone_id) BETWEEN 1 AND 64);

CREATE INDEX IF NOT EXISTS player_movement_route_zone_recent_idx
  ON player_movement_route (world_id, player_id, zone_id, started_at_ms DESC, created_at DESC, route_id DESC);
