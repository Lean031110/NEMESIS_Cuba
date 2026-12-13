-- 0023_character_origin_territory.sql
-- Contrato de territorio de origen del personaje (doc 47).
--
-- Aditiva sobre 0022: añade una columna nullable a `character`. No modifica
-- ninguna migración ya publicada y no rompe registros existentes: el personaje
-- puede no haber elegido origen todavía.
--
-- El valor es un id estable del catálogo territorial (15 provincias y el
-- municipio especial). La validación autoritativa contra la lista cerrada la
-- hace la API con `isOriginTerritoryId`; la base de datos impone el formato y
-- rechaza ids de municipios subordinados por prefijo y longitud.
--
-- Rollback: ALTER TABLE character DROP COLUMN origin_territory_id;
--
-- Sin BEGIN/COMMIT: la transacción la controla `runMigrations()`.

ALTER TABLE character
  ADD COLUMN IF NOT EXISTS origin_territory_id text
    CHECK (
      origin_territory_id IS NULL
      OR (length(origin_territory_id) BETWEEN 3 AND 64
          AND origin_territory_id ~ '^cu-[a-z0-9-]+$')
    );

COMMENT ON COLUMN character.origin_territory_id IS
  'Territorio de origen del personaje: id del catálogo nacional (primer nivel).';
