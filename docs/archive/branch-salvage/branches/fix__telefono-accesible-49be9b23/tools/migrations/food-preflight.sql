-- Read-only on schema 0026/0027. Mirrors exactly the world/SKU scope of 0028.
WITH worlds(world_id) AS (
  SELECT 'nemesis-cuba'
  UNION SELECT world_id FROM economy_state_product WHERE length(world_id) BETWEEN 1 AND 64
  UNION SELECT world_id FROM character WHERE length(world_id) BETWEEN 1 AND 64
), defaults(product_id, seed_display_name, seed_unit, seed_price_minor, seed_stock_units, seed_restock_units, seed_max_per_buyer) AS (
  VALUES ('pan','Pan (unidad)','u',100,500,100,5),
         ('arroz','Arroz (libra)','lb',4800,300,60,4),
         ('frijol','Frijol negro (libra)','lb',9500,200,40,3),
         ('aceite','Aceite (litro)','l',12000,150,30,2)
)
SELECT w.world_id, d.*, 'alimentos' AS seed_category, true AS seed_active,
       p.product_id IS NULL AS missing, p.display_name, p.category, p.unit,
       p.price_minor, p.stock_units, p.restock_units, p.max_per_buyer, p.active,
       b.rule_set, b.rule_version, b.checksum
FROM worlds w CROSS JOIN defaults d
LEFT JOIN economy_state_product p ON (p.world_id,p.product_id)=(w.world_id,d.product_id)
LEFT JOIN economy_world_bootstrap b ON b.world_id=w.world_id
ORDER BY w.world_id,d.product_id;
