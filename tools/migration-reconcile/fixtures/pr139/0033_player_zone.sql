-- 0033_player_zone.sql
-- Zona autoritativa del jugador (D/E2: navegabilidad Camagüey).
--
-- Hasta ahora `world_player_state` guardaba una única posición y el servidor
-- la validaba contra una sola zona (`FIRST_NEIGHBORHOOD`). Para abrir una
-- segunda zona jugable sin romper el piloto, cada jugador persiste la zona
-- en la que está: el servidor resuelve esa zona desde el registro cerrado
-- `AUTHORITATIVE_NEIGHBORHOODS` del dominio y valida contra ella.
--
-- Aditiva y retrocompatible: las filas existentes quedan en el piloto
-- (`barrio-primer-encuentro`), que es la zona que el servidor validaba hasta
-- esta migración. Sin BEGIN/COMMIT: la transacción y el checksum los
-- controla `runMigrations()`.

ALTER TABLE world_player_state
  ADD COLUMN IF NOT EXISTS zone_id text NOT NULL DEFAULT 'barrio-primer-encuentro'
  CHECK (length(zone_id) BETWEEN 1 AND 64);

UPDATE world_player_state
   SET zone_id = 'barrio-primer-encuentro'
 WHERE zone_id IS NULL OR zone_id = '';
