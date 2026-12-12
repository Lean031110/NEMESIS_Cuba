-- Defaults for new worlds. Runtime reads the persisted per-world effect.
CREATE TABLE IF NOT EXISTS game_food_default (
  product_id text PRIMARY KEY,
  satiety integer NOT NULL CHECK (satiety BETWEEN 0 AND 100),
  energy integer NOT NULL CHECK (energy BETWEEN -100 AND 100),
  description text NOT NULL
);
INSERT INTO game_food_default VALUES
  ('pan', 12, 2, 'Pan de la bodega (una unidad): saciedad moderada y energía ligera.'),
  ('arroz', 30, 6, 'Libra de arroz: alta saciedad por porción cocinada.'),
  ('frijol', 28, 5, 'Libra de frijol negro: saciedad alta y energía sostenida.'),
  ('aceite', 20, 15, 'Litro de aceite: muy denso en energía, sacia poco por unidad.') ON CONFLICT DO NOTHING;
CREATE OR REPLACE FUNCTION initialize_game_food_effect() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO game_food_effect(world_id,product_id,satiety_per_unit,energy_per_unit,description,test_only)
  SELECT NEW.world_id,product_id,satiety,energy,description,false FROM game_food_default
  WHERE length(NEW.world_id) BETWEEN 1 AND 64 AND product_id = NEW.product_id ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER economy_product_food_effect AFTER INSERT ON economy_state_product
FOR EACH ROW EXECUTE FUNCTION initialize_game_food_effect();

-- Mark only rows this migration actually inserts. The first subsequent
-- write takes ownership, even when an operator writes the same value.
ALTER TABLE economy_state_product ADD COLUMN IF NOT EXISTS initial_food_seed boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION release_initial_food_seed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.initial_food_seed := false;
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER release_initial_food_seed BEFORE UPDATE ON economy_state_product
FOR EACH ROW WHEN (OLD.initial_food_seed) EXECUTE FUNCTION release_initial_food_seed();

-- Install the default world even before its first service starts. Other worlds
-- already present in the economy or character store receive missing products.
WITH worlds AS (
  SELECT 'nemesis-cuba' AS world_id UNION SELECT world_id FROM economy_state_product WHERE length(world_id) BETWEEN 1 AND 64
  UNION SELECT world_id FROM character WHERE length(world_id) BETWEEN 1 AND 64
), products(id,name,unit,price,stock,restock,cap) AS (VALUES
  ('pan','Pan (unidad)','u',100,500,100,5),
  ('arroz','Arroz (libra)','lb',4800,300,60,4),
  ('frijol','Frijol negro (libra)','lb',9500,200,40,3),
  ('aceite','Aceite (litro)','l',12000,150,30,2)
)
INSERT INTO economy_state_product(world_id,product_id,display_name,category,unit,price_minor,stock_units,restock_units,max_per_buyer,initial_food_seed)
SELECT world_id,id,name,'alimentos',unit,price,stock,restock,cap,true FROM worlds CROSS JOIN products
ON CONFLICT DO NOTHING;
INSERT INTO game_food_effect(world_id,product_id,satiety_per_unit,energy_per_unit,description,test_only)
SELECT p.world_id,d.product_id,d.satiety,d.energy,d.description,false
FROM economy_state_product p JOIN game_food_default d USING(product_id)
WHERE length(p.world_id) BETWEEN 1 AND 64
ON CONFLICT DO NOTHING;
