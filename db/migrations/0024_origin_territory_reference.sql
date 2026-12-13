-- 0024_origin_territory_reference.sql
-- Integridad del territorio de origen (tercera pasada, A1).
--
-- 0023 solo comprobaba el formato `^cu-[a-z0-9-]+$`, así que aceptaba ids de
-- municipios subordinados. Esta migración sustituye esa comprobación por una
-- lista cerrada con clave foránea: PostgreSQL rechaza cualquier id que no sea
-- uno de los 16 territorios de primer nivel, aunque se escriba directamente sin
-- pasar por la API.
--
-- La tabla `origin_territory_reference` es una lista de autorización del
-- origen, no el catálogo administrativo completo ni contenido jugable. Solo
-- contiene los territorios que doc 47 admite como procedencia.
--
-- Aditiva: conserva la columna y los valores ya guardados (todos nulos o ids de
-- primer nivel). Rollback:
--   ALTER TABLE character DROP CONSTRAINT character_origin_territory_reference_fk;
--   ALTER TABLE character ADD CHECK (formato anterior);
--   DROP TABLE origin_territory_reference;
--
-- Sin BEGIN/COMMIT: la transacción la controla `runMigrations()`.

CREATE TABLE IF NOT EXISTS origin_territory_reference (
  territory_id text PRIMARY KEY,
  territory_type text NOT NULL CHECK (territory_type IN ('province', 'special-municipality')),
  name text NOT NULL
);

INSERT INTO origin_territory_reference (territory_id, territory_type, name)
VALUES
  ('cu-pinar-del-rio', 'province', 'Pinar del Río'),
  ('cu-artemisa', 'province', 'Artemisa'),
  ('cu-la-habana', 'province', 'La Habana'),
  ('cu-mayabeque', 'province', 'Mayabeque'),
  ('cu-matanzas', 'province', 'Matanzas'),
  ('cu-villa-clara', 'province', 'Villa Clara'),
  ('cu-cienfuegos', 'province', 'Cienfuegos'),
  ('cu-sancti-spiritus', 'province', 'Sancti Spíritus'),
  ('cu-ciego-de-avila', 'province', 'Ciego de Ávila'),
  ('cu-camaguey', 'province', 'Camagüey'),
  ('cu-las-tunas', 'province', 'Las Tunas'),
  ('cu-holguin', 'province', 'Holguín'),
  ('cu-granma', 'province', 'Granma'),
  ('cu-santiago-de-cuba', 'province', 'Santiago de Cuba'),
  ('cu-guantanamo', 'province', 'Guantánamo'),
  ('cu-isla-de-la-juventud', 'special-municipality', 'Isla de la Juventud')
ON CONFLICT (territory_id) DO NOTHING;

ALTER TABLE character
  DROP CONSTRAINT IF EXISTS character_origin_territory_id_check;

ALTER TABLE character
  DROP CONSTRAINT IF EXISTS character_origin_territory_reference_fk;

ALTER TABLE character
  ADD CONSTRAINT character_origin_territory_reference_fk
  FOREIGN KEY (origin_territory_id)
  REFERENCES origin_territory_reference (territory_id)
  ON UPDATE RESTRICT
  ON DELETE RESTRICT;

COMMENT ON TABLE origin_territory_reference IS
  'Lista cerrada de territorios de primer nivel admitidos como origen del personaje (15 provincias y el municipio especial).';
COMMENT ON COLUMN character.origin_territory_id IS
  'Territorio de origen del personaje: id autorizado de primer nivel. Inmutable salvo procedimiento administrativo auditado.';
