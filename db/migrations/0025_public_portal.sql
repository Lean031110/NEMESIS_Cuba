-- 0025_public_portal.sql
-- Portal público, configuración inicial del personaje y canales de participación.
--
-- Aditiva sobre 0024. No modifica migraciones publicadas.
--
-- Decisiones:
-- - La fuente autoritativa del origen es `character.origin_territory_id`
--   (0023/0024), un id de primer nivel del catálogo nacional. Esta migración
--   añade `character_origin` solo como detalle municipal subordinado: no repite
--   la provincia ni crea un segundo origen. El municipio se valida en la API
--   y también en PostgreSQL mediante `municipality_reference` (generada desde
--   el catálogo canónico) y un trigger que impide asignar un municipio
--   inexistente o perteneciente a otra provincia.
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

-- Referencia municipal generada desde tools/world-content (catálogo canónico).
-- Permite que PostgreSQL rechace un municipio inexistente o perteneciente a
-- otra provincia, no solo un formato inválido. La API sigue validando el
-- origen de primer nivel; esta tabla añade integridad a nivel de base de datos.
CREATE TABLE IF NOT EXISTS municipality_reference (
  municipality_id text PRIMARY KEY,
  province_id     text NOT NULL REFERENCES origin_territory_reference (territory_id)
                  ON UPDATE RESTRICT ON DELETE RESTRICT,
  name            text NOT NULL
);

INSERT INTO municipality_reference (municipality_id, province_id, name)
VALUES
('cu-pinar-del-rio-sandino', 'cu-pinar-del-rio', 'Sandino'),
('cu-pinar-del-rio-mantua', 'cu-pinar-del-rio', 'Mantua'),
('cu-pinar-del-rio-minas-de-matahambre', 'cu-pinar-del-rio', 'Minas de Matahambre'),
('cu-pinar-del-rio-vinales', 'cu-pinar-del-rio', 'Viñales'),
('cu-pinar-del-rio-la-palma', 'cu-pinar-del-rio', 'La Palma'),
('cu-pinar-del-rio-los-palacios', 'cu-pinar-del-rio', 'Los Palacios'),
('cu-pinar-del-rio-consolacion-del-sur', 'cu-pinar-del-rio', 'Consolación del Sur'),
('cu-pinar-del-rio-pinar-del-rio', 'cu-pinar-del-rio', 'Pinar del Río'),
('cu-pinar-del-rio-san-luis', 'cu-pinar-del-rio', 'San Luis'),
('cu-pinar-del-rio-san-juan-y-martinez', 'cu-pinar-del-rio', 'San Juan y Martínez'),
('cu-pinar-del-rio-guane', 'cu-pinar-del-rio', 'Guane'),
('cu-artemisa-bahia-honda', 'cu-artemisa', 'Bahía Honda'),
('cu-artemisa-mariel', 'cu-artemisa', 'Mariel'),
('cu-artemisa-guanajay', 'cu-artemisa', 'Guanajay'),
('cu-artemisa-caimito', 'cu-artemisa', 'Caimito'),
('cu-artemisa-bauta', 'cu-artemisa', 'Bauta'),
('cu-artemisa-san-antonio-de-los-banos', 'cu-artemisa', 'San Antonio de los Baños'),
('cu-artemisa-guira-de-melena', 'cu-artemisa', 'Güira de Melena'),
('cu-artemisa-alquizar', 'cu-artemisa', 'Alquízar'),
('cu-artemisa-artemisa', 'cu-artemisa', 'Artemisa'),
('cu-artemisa-candelaria', 'cu-artemisa', 'Candelaria'),
('cu-artemisa-san-cristobal', 'cu-artemisa', 'San Cristóbal'),
('cu-la-habana-playa', 'cu-la-habana', 'Playa'),
('cu-la-habana-plaza-de-la-revolucion', 'cu-la-habana', 'Plaza de la Revolución'),
('cu-la-habana-centro-habana', 'cu-la-habana', 'Centro Habana'),
('cu-la-habana-la-habana-vieja', 'cu-la-habana', 'La Habana Vieja'),
('cu-la-habana-regla', 'cu-la-habana', 'Regla'),
('cu-la-habana-la-habana-del-este', 'cu-la-habana', 'La Habana del Este'),
('cu-la-habana-guanabacoa', 'cu-la-habana', 'Guanabacoa'),
('cu-la-habana-san-miguel-del-padron', 'cu-la-habana', 'San Miguel del Padrón'),
('cu-la-habana-diez-de-octubre', 'cu-la-habana', 'Diez de Octubre'),
('cu-la-habana-cerro', 'cu-la-habana', 'Cerro'),
('cu-la-habana-marianao', 'cu-la-habana', 'Marianao'),
('cu-la-habana-la-lisa', 'cu-la-habana', 'La Lisa'),
('cu-la-habana-boyeros', 'cu-la-habana', 'Boyeros'),
('cu-la-habana-arroyo-naranjo', 'cu-la-habana', 'Arroyo Naranjo'),
('cu-la-habana-cotorro', 'cu-la-habana', 'Cotorro'),
('cu-mayabeque-bejucal', 'cu-mayabeque', 'Bejucal'),
('cu-mayabeque-san-jose-de-las-lajas', 'cu-mayabeque', 'San José de las Lajas'),
('cu-mayabeque-jaruco', 'cu-mayabeque', 'Jaruco'),
('cu-mayabeque-santa-cruz-del-norte', 'cu-mayabeque', 'Santa Cruz del Norte'),
('cu-mayabeque-madruga', 'cu-mayabeque', 'Madruga'),
('cu-mayabeque-nueva-paz', 'cu-mayabeque', 'Nueva Paz'),
('cu-mayabeque-san-nicolas', 'cu-mayabeque', 'San Nicolás'),
('cu-mayabeque-guines', 'cu-mayabeque', 'Güines'),
('cu-mayabeque-melena-del-sur', 'cu-mayabeque', 'Melena del Sur'),
('cu-mayabeque-batabano', 'cu-mayabeque', 'Batabanó'),
('cu-mayabeque-quivican', 'cu-mayabeque', 'Quivicán'),
('cu-matanzas-matanzas', 'cu-matanzas', 'Matanzas'),
('cu-matanzas-cardenas', 'cu-matanzas', 'Cárdenas'),
('cu-matanzas-marti', 'cu-matanzas', 'Martí'),
('cu-matanzas-colon', 'cu-matanzas', 'Colón'),
('cu-matanzas-perico', 'cu-matanzas', 'Perico'),
('cu-matanzas-jovellanos', 'cu-matanzas', 'Jovellanos'),
('cu-matanzas-pedro-betancourt', 'cu-matanzas', 'Pedro Betancourt'),
('cu-matanzas-limonar', 'cu-matanzas', 'Limonar'),
('cu-matanzas-union-de-reyes', 'cu-matanzas', 'Unión de Reyes'),
('cu-matanzas-cienaga-de-zapata', 'cu-matanzas', 'Ciénaga de Zapata'),
('cu-matanzas-jaguey-grande', 'cu-matanzas', 'Jagüey Grande'),
('cu-matanzas-calimete', 'cu-matanzas', 'Calimete'),
('cu-matanzas-los-arabos', 'cu-matanzas', 'Los Arabos'),
('cu-villa-clara-corralillo', 'cu-villa-clara', 'Corralillo'),
('cu-villa-clara-quemado-de-guines', 'cu-villa-clara', 'Quemado de Güines'),
('cu-villa-clara-sagua-la-grande', 'cu-villa-clara', 'Sagua la Grande'),
('cu-villa-clara-encrucijada', 'cu-villa-clara', 'Encrucijada'),
('cu-villa-clara-camajuani', 'cu-villa-clara', 'Camajuaní'),
('cu-villa-clara-caibarien', 'cu-villa-clara', 'Caibarién'),
('cu-villa-clara-remedios', 'cu-villa-clara', 'Remedios'),
('cu-villa-clara-placetas', 'cu-villa-clara', 'Placetas'),
('cu-villa-clara-santa-clara', 'cu-villa-clara', 'Santa Clara'),
('cu-villa-clara-cifuentes', 'cu-villa-clara', 'Cifuentes'),
('cu-villa-clara-santo-domingo', 'cu-villa-clara', 'Santo Domingo'),
('cu-villa-clara-ranchuelo', 'cu-villa-clara', 'Ranchuelo'),
('cu-villa-clara-manicaragua', 'cu-villa-clara', 'Manicaragua'),
('cu-cienfuegos-aguada-de-pasajeros', 'cu-cienfuegos', 'Aguada de Pasajeros'),
('cu-cienfuegos-rodas', 'cu-cienfuegos', 'Rodas'),
('cu-cienfuegos-palmira', 'cu-cienfuegos', 'Palmira'),
('cu-cienfuegos-lajas', 'cu-cienfuegos', 'Lajas'),
('cu-cienfuegos-cruces', 'cu-cienfuegos', 'Cruces'),
('cu-cienfuegos-cumanayagua', 'cu-cienfuegos', 'Cumanayagua'),
('cu-cienfuegos-cienfuegos', 'cu-cienfuegos', 'Cienfuegos'),
('cu-cienfuegos-abreus', 'cu-cienfuegos', 'Abreus'),
('cu-sancti-spiritus-yaguajay', 'cu-sancti-spiritus', 'Yaguajay'),
('cu-sancti-spiritus-jatibonico', 'cu-sancti-spiritus', 'Jatibonico'),
('cu-sancti-spiritus-taguasco', 'cu-sancti-spiritus', 'Taguasco'),
('cu-sancti-spiritus-cabaiguan', 'cu-sancti-spiritus', 'Cabaiguán'),
('cu-sancti-spiritus-fomento', 'cu-sancti-spiritus', 'Fomento'),
('cu-sancti-spiritus-trinidad', 'cu-sancti-spiritus', 'Trinidad'),
('cu-sancti-spiritus-sancti-spiritus', 'cu-sancti-spiritus', 'Sancti Spíritus'),
('cu-sancti-spiritus-la-sierpe', 'cu-sancti-spiritus', 'La Sierpe'),
('cu-ciego-de-avila-chambas', 'cu-ciego-de-avila', 'Chambas'),
('cu-ciego-de-avila-moron', 'cu-ciego-de-avila', 'Morón'),
('cu-ciego-de-avila-bolivia', 'cu-ciego-de-avila', 'Bolivia'),
('cu-ciego-de-avila-primero-de-enero', 'cu-ciego-de-avila', 'Primero de Enero'),
('cu-ciego-de-avila-ciro-redondo', 'cu-ciego-de-avila', 'Ciro Redondo'),
('cu-ciego-de-avila-florencia', 'cu-ciego-de-avila', 'Florencia'),
('cu-ciego-de-avila-majagua', 'cu-ciego-de-avila', 'Majagua'),
('cu-ciego-de-avila-ciego-de-avila', 'cu-ciego-de-avila', 'Ciego de Ávila'),
('cu-ciego-de-avila-venezuela', 'cu-ciego-de-avila', 'Venezuela'),
('cu-ciego-de-avila-baragua', 'cu-ciego-de-avila', 'Baraguá'),
('cu-camaguey-carlos-m-de-cespedes', 'cu-camaguey', 'Carlos M. de Céspedes'),
('cu-camaguey-esmeralda', 'cu-camaguey', 'Esmeralda'),
('cu-camaguey-sierra-de-cubitas', 'cu-camaguey', 'Sierra de Cubitas'),
('cu-camaguey-minas', 'cu-camaguey', 'Minas'),
('cu-camaguey-nuevitas', 'cu-camaguey', 'Nuevitas'),
('cu-camaguey-guaimaro', 'cu-camaguey', 'Guáimaro'),
('cu-camaguey-sibanicu', 'cu-camaguey', 'Sibanicú'),
('cu-camaguey-camaguey', 'cu-camaguey', 'Camagüey'),
('cu-camaguey-florida', 'cu-camaguey', 'Florida'),
('cu-camaguey-vertientes', 'cu-camaguey', 'Vertientes'),
('cu-camaguey-jimaguayu', 'cu-camaguey', 'Jimaguayú'),
('cu-camaguey-najasa', 'cu-camaguey', 'Najasa'),
('cu-camaguey-santa-cruz-del-sur', 'cu-camaguey', 'Santa Cruz del Sur'),
('cu-las-tunas-manati', 'cu-las-tunas', 'Manatí'),
('cu-las-tunas-puerto-padre', 'cu-las-tunas', 'Puerto Padre'),
('cu-las-tunas-jesus-menendez', 'cu-las-tunas', 'Jesús Menéndez'),
('cu-las-tunas-majibacoa', 'cu-las-tunas', 'Majibacoa'),
('cu-las-tunas-las-tunas', 'cu-las-tunas', 'Las Tunas'),
('cu-las-tunas-jobabo', 'cu-las-tunas', 'Jobabo'),
('cu-las-tunas-colombia', 'cu-las-tunas', 'Colombia'),
('cu-las-tunas-amancio', 'cu-las-tunas', 'Amancio'),
('cu-holguin-gibara', 'cu-holguin', 'Gibara'),
('cu-holguin-rafael-freyre', 'cu-holguin', 'Rafael Freyre'),
('cu-holguin-banes', 'cu-holguin', 'Banes'),
('cu-holguin-antilla', 'cu-holguin', 'Antilla'),
('cu-holguin-baguanos', 'cu-holguin', 'Báguanos'),
('cu-holguin-holguin', 'cu-holguin', 'Holguín'),
('cu-holguin-calixto-garcia', 'cu-holguin', 'Calixto García'),
('cu-holguin-cacocum', 'cu-holguin', 'Cacocum'),
('cu-holguin-urbano-noris', 'cu-holguin', 'Urbano Noris'),
('cu-holguin-cueto', 'cu-holguin', 'Cueto'),
('cu-holguin-mayari', 'cu-holguin', 'Mayarí'),
('cu-holguin-frank-pais', 'cu-holguin', 'Frank País'),
('cu-holguin-sagua-de-tanamo', 'cu-holguin', 'Sagua de Tánamo'),
('cu-holguin-moa', 'cu-holguin', 'Moa'),
('cu-granma-rio-cauto', 'cu-granma', 'Río Cauto'),
('cu-granma-cauto-cristo', 'cu-granma', 'Cauto Cristo'),
('cu-granma-jiguani', 'cu-granma', 'Jiguaní'),
('cu-granma-bayamo', 'cu-granma', 'Bayamo'),
('cu-granma-yara', 'cu-granma', 'Yara'),
('cu-granma-manzanillo', 'cu-granma', 'Manzanillo'),
('cu-granma-campechuela', 'cu-granma', 'Campechuela'),
('cu-granma-media-luna', 'cu-granma', 'Media Luna'),
('cu-granma-niquero', 'cu-granma', 'Niquero'),
('cu-granma-pilon', 'cu-granma', 'Pilón'),
('cu-granma-bartolome-maso', 'cu-granma', 'Bartolomé Masó'),
('cu-granma-buey-arriba', 'cu-granma', 'Buey Arriba'),
('cu-granma-guisa', 'cu-granma', 'Guisa'),
('cu-santiago-de-cuba-contramaestre', 'cu-santiago-de-cuba', 'Contramaestre'),
('cu-santiago-de-cuba-mella', 'cu-santiago-de-cuba', 'Mella'),
('cu-santiago-de-cuba-san-luis', 'cu-santiago-de-cuba', 'San Luis'),
('cu-santiago-de-cuba-segundo-frente', 'cu-santiago-de-cuba', 'Segundo Frente'),
('cu-santiago-de-cuba-songo-la-maya', 'cu-santiago-de-cuba', 'Songo–La Maya'),
('cu-santiago-de-cuba-santiago-de-cuba', 'cu-santiago-de-cuba', 'Santiago de Cuba'),
('cu-santiago-de-cuba-palma-soriano', 'cu-santiago-de-cuba', 'Palma Soriano'),
('cu-santiago-de-cuba-tercer-frente', 'cu-santiago-de-cuba', 'Tercer Frente'),
('cu-santiago-de-cuba-guama', 'cu-santiago-de-cuba', 'Guamá'),
('cu-guantanamo-el-salvador', 'cu-guantanamo', 'El Salvador'),
('cu-guantanamo-manuel-tames', 'cu-guantanamo', 'Manuel Tames'),
('cu-guantanamo-yateras', 'cu-guantanamo', 'Yateras'),
('cu-guantanamo-baracoa', 'cu-guantanamo', 'Baracoa'),
('cu-guantanamo-maisi', 'cu-guantanamo', 'Maisí'),
('cu-guantanamo-imias', 'cu-guantanamo', 'Imias'),
('cu-guantanamo-san-antonio-del-sur', 'cu-guantanamo', 'San Antonio del Sur'),
('cu-guantanamo-caimanera', 'cu-guantanamo', 'Caimanera'),
('cu-guantanamo-guantanamo', 'cu-guantanamo', 'Guantánamo'),
('cu-guantanamo-niceto-perez', 'cu-guantanamo', 'Niceto Pérez')
ON CONFLICT (municipality_id) DO NOTHING;

-- Trigger: character_origin.municipality_id debe existir y pertenecer a la
-- provincia de character.origin_territory_id. Valida también que Isla de la
-- Juventud no acepte municipio hijo (no tiene filas en municipality_reference).
CREATE OR REPLACE FUNCTION validate_character_origin_municipality()
RETURNS trigger AS $$
DECLARE
  origin_id text;
  ref_province text;
BEGIN
  IF NEW.municipality_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT origin_territory_id INTO origin_id
    FROM character WHERE world_id = NEW.world_id AND character_id = NEW.character_id FOR SHARE;
  SELECT province_id INTO ref_province
    FROM municipality_reference WHERE municipality_id = NEW.municipality_id;
  IF ref_province IS NULL THEN
    RAISE EXCEPTION 'municipio inexistente: %', NEW.municipality_id;
  END IF;
  IF origin_id IS NULL OR ref_province <> origin_id THEN
    RAISE EXCEPTION 'municipio % no pertenece a la provincia %', NEW.municipality_id, origin_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS character_origin_municipality_check ON character_origin;
CREATE TRIGGER character_origin_municipality_check
  BEFORE INSERT OR UPDATE ON character_origin
  FOR EACH ROW EXECUTE FUNCTION validate_character_origin_municipality();

-- FK de existencia a nivel de columna (además del trigger de provincia).
ALTER TABLE character_origin
  DROP CONSTRAINT IF EXISTS character_origin_municipality_fk;
ALTER TABLE character_origin
  ADD CONSTRAINT character_origin_municipality_fk
  FOREIGN KEY (municipality_id) REFERENCES municipality_reference (municipality_id)
  ON UPDATE RESTRICT ON DELETE RESTRICT;

-- Una corrección administrativa puede retirar primero el municipio y cambiar
-- después el origen en la misma transacción. La API bloquea además el origen
-- confirmado, incluso cuando no hay municipio.
CREATE FUNCTION validate_character_province_change()
RETURNS trigger AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM character_origin o
    JOIN municipality_reference m USING (municipality_id)
    WHERE o.character_id = OLD.character_id AND o.world_id = OLD.world_id
      AND (m.province_id IS DISTINCT FROM NEW.origin_territory_id OR NEW.world_id <> OLD.world_id)
  ) THEN
    RAISE EXCEPTION 'el municipio asignado no pertenece al nuevo origen';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER character_province_change_check
  BEFORE UPDATE OF origin_territory_id, world_id ON character
  FOR EACH ROW WHEN (OLD.origin_territory_id IS DISTINCT FROM NEW.origin_territory_id
                     OR OLD.world_id IS DISTINCT FROM NEW.world_id)
  EXECUTE FUNCTION validate_character_province_change();
