-- 0040_npc_activity_buying.sql
-- Amplía el estado visible de actividad para compras autónomas contextuales.

DO $$
DECLARE
  v_constraint record;
BEGIN
  FOR v_constraint IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'npc_agent'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) LIKE '%activity_kind%'
  LOOP
    EXECUTE format('ALTER TABLE npc_agent DROP CONSTRAINT %I', v_constraint.conname);
  END LOOP;
END;
$$;

ALTER TABLE npc_agent
  ADD CONSTRAINT npc_agent_activity_kind_check CHECK (activity_kind IN (
    'idle', 'waking', 'preparing', 'commuting', 'working', 'eating', 'buying',
    'visiting', 'socializing', 'returning', 'resting'
  ));
