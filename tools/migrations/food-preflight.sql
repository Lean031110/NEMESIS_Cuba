-- Read-only on schema 0026/0027. Mirrors exactly the world/SKU scope of 0028.
WITH worlds(world_id) AS (
  SELECT 'nemesis-cuba'
  UNION SELECT world_id FROM economy_state_product WHERE length(world_id) BETWEEN 1 AND 64
  UNION SELECT world_id FROM character WHERE length(world_id) BETWEEN 1 AND 64
), defaults(product_id, seed_price_minor, seed_stock_units) AS (
  VALUES ('pan',100,500), ('arroz',4800,300), ('frijol',9500,200), ('aceite',12000,150)
)
SELECT w.world_id, d.*, p.product_id IS NULL AS missing,
       p.price_minor, p.stock_units, b.rule_set, b.rule_version, b.checksum
FROM worlds w CROSS JOIN defaults d
LEFT JOIN economy_state_product p ON (p.world_id,p.product_id)=(w.world_id,d.product_id)
LEFT JOIN economy_world_bootstrap b ON b.world_id=w.world_id
ORDER BY w.world_id,d.product_id;
