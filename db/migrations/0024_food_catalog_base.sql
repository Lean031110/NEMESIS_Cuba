-- 0024_food_catalog_base.sql
--
-- Catálogo alimenticio base. Aditiva sobre 0023: no altera tablas, productos ni
-- precios del catálogo estatal.
--
-- Origen y significado:
-- - Los cuatro productos alimenticios que ya existen en
--   `economy_state_product` (pan, arroz, frijol, aceite) pasan de efecto
--   `TEST_ONLY` a catálogo base documentado en `BASE_FOOD_CATALOG`
--   (`packages/domain/src/life.ts`).
-- - Los valores son puntos de diseño por unidad (saciedad y energía), no
--   nutrición clínica. Cualquier ajuste futuro va en una migración nueva.
-- - `jabon` y `papel-higienico` siguen sin fila en `game_food_effect`: no son
--   consumibles como alimento.
--
-- Reversible: `UPDATE game_food_effect SET test_only = true` y restaurar las
-- descripciones de 0023.
--
-- Sin BEGIN/COMMIT: la transacción y el checksum los controla runMigrations().

UPDATE game_food_effect
   SET test_only = false,
       description = CASE product_id
         WHEN 'pan' THEN 'Pan de la bodega (una unidad): saciedad moderada y energía ligera.'
         WHEN 'arroz' THEN 'Libra de arroz: alta saciedad por porción cocinada.'
         WHEN 'frijol' THEN 'Libra de frijol negro: saciedad alta y energía sostenida.'
         WHEN 'aceite' THEN 'Litro de aceite: muy denso en energía, sacia poco por unidad.'
       END,
       updated_at = now()
 WHERE product_id IN ('pan', 'arroz', 'frijol', 'aceite');
