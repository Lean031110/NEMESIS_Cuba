-- 0021_npc_lease_fencing.sql
--
-- Cercado (fencing) de arrendamientos de la cola NPC. Aditiva sobre 0020:
-- no edita migraciones históricas.
--
-- Cada reclamación recibe un token único. La ejecución, la finalización y el
-- registro de fallos exigen que el trabajador siga siendo el propietario del
-- arrendamiento y que el token coincida. Un trabajador cuyo lease venció no
-- puede confirmar ni sobrescribir el trabajo reclamado por otro.
--
-- El token se limpia al recuperar un lease vencido, de modo que el trabajador
-- antiguo queda cercado incluso si sigue ejecutando.

ALTER TABLE npc_simulation_run
  ADD COLUMN IF NOT EXISTS lease_token uuid;

-- Los arrendamientos antiguos (previos a esta migración) no tienen token y no
-- pueden finalizar: se recuperan como vencidos en el siguiente ciclo.
CREATE INDEX IF NOT EXISTS npc_simulation_lease_token_idx
  ON npc_simulation_run (world_id, lease_token)
  WHERE lease_token IS NOT NULL;
