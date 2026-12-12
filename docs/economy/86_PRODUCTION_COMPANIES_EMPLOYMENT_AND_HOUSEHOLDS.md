# 86 — Producción, empresas, empleo y hogares

**Estado:** IMPLEMENTADO. Valores económicos en `TEST_ONLY`.

## 1. Catálogo

`packages/economy-world/src/catalog.ts` contiene el catálogo versionado
(`CATALOG_VERSION`). Cada bien define identificador, nombre, categoría,
subcategoría, unidad, descripción, almacenamiento, caducidad, coste y precio de
referencia, clase económica, transporte, sustitutos y restricciones.

Categorías incluidas: alimentos, agricultura, ganadería, pesca, materias
primas, industria, construcción, energía, combustibles, textiles,
electrodomésticos, muebles, domésticos, servicios y transporte.

Añadir un bien o una receta no requiere cambiar el motor: el catálogo se
inserta en PostgreSQL y el planificador lo lee como datos.

## 2. Recetas

Cada receta define salida, unidades, insumos con pérdida, tiempo, trabajo,
energía, coste de operación, capacidad mínima, merma, subproductos y versión.
La receta es la única fuente de la transformación; no hay condiciones
codificadas por producto.

## 3. Planificación y ejecución

`planProduction` decide lotes posibles. La ejecución en `EconomyWorldStore`
consume insumos, crea lotes, paga costes y registra la corrida en una sola
transacción. Los reintentos usan claves idempotentes por orden, ciclo, insumo y
salida. Una orden fallida no consume insumos ni crea producto.

La planificación recurrente crea una orden nueva por instalación operativa sin
orden activa. Esto mantiene la producción cuando no hay jugadores.

## 4. Empresas

Formas: estatal, privada, cooperativa, individual, NPC y de jugador. Cada
empresa tiene identidad, titularidad, sector, estado, cartera, instalaciones,
almacenes, trabajadores, proveedores, inventario, órdenes, ventas, gastos,
obligaciones e historial contable.

Estados: `active`, `suspended`, `bankrupt`, `liquidated`. La quiebra se activa
tras impagos repetidos de nómina. La empresa puede tener administradores con
roles `owner`, `manager`, `accountant`.

Un jugador puede adquirir una empresa privada/cooperativa/individual sin
titular, pagando el precio de adquisición a Tesorería. No puede adquirir una
empresa estatal.

## 5. Instalaciones y almacenes

Cada instalación tiene capacidad, tipo, maquinaria (implícita en la receta),
personal, almacén de insumos, almacén de salida, estado, mantenimiento,
eficiencia energética y costes. Cada almacén tiene tipo (`raw`, `finished`,
`retail`, `state`, `transit`), capacidad y empresa.

## 5.1 Inventario, pérdidas y reservas

La producción consume las unidades brutas que declara la receta: si una receta
define 3 unidades con `lossBp = 1.000`, el lote debe tener 4 y se consumen 4.
El planificador expone `netUnits` (necesidad neta) y `units` (consumo bruto)
para que la interfaz y la auditoría no confundan ambas cifras.

Las reservas de inventario son una capa sobre el lote, no un segundo
inventario. `reserveInventory` incrementa `reserved_units` y `releaseInventory`
lo reduce. Mientras una reserva está activa, el stock disponible es
`quantity_units - reserved_units`; las ventas, compras, exportaciones y
producción no pueden usar esas unidades. El consumo de un lote también exige
que `quantity_units - reserved_units` cubra la cantidad solicitada.

## 6. Empleo

`economy_job` define empresa, instalación, profesión, plazas, salario, turno y
estado. `economy_employment` vincula trabajadores NPC o jugadores. Un jugador
solo puede tener un empleo activo. El bootstrap deja una vacante en el comercio
para permitir la incorporación de jugadores.

## 7. Nómina

La nómina diaria calcula bruto, impuesto y neto, verifica caja, paga líneas
cubiertas y registra recibos. Es única por empresa y día. Los impagos aumentan
`distress_days`; al superar el umbral la empresa pasa a `suspended` o
`bankrupt`.

## 8. Hogares

Las cohortes tienen población, territorio lógico, empleo, saldo y perfil de
necesidades. El consumo prioriza alimentos y servicios básicos, respeta
existencias y presupuesto, y registra demanda insatisfecha. Los hogares reciben
nómina como trabajadores NPC y compran en el comercio minorista.

La simulación es agregada para población lejana. El nivel individual se reserva
a personajes y actividades que requieren detalle, evitando simular cada vecino
cada segundo.

## 9. Invariantes

- La cantidad física de un lote coincide con sus movimientos.
- Un lote caducado no se vende ni se consume si la regla lo prohíbe.
- Una orden no consume dos veces los mismos insumos.
- Un trabajador no cobra dos veces el mismo período.
- Una empresa no paga más que su caja.
- Ninguna producción aparece sin insumos, capacidad y coste contable.
