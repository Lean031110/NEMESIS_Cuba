# 87 — Logística, precios, comercio exterior e indicadores

**Estado:** IMPLEMENTADO. Parámetros en `TEST_ONLY`.

## 1. Suministro

Una empresa compra a otra mediante `economy_supplier_order`. El pedido:

1. verifica empresas activas y existencias del proveedor;
2. calcula precio, flete y total;
3. mueve el total a escrow;
4. consume lotes del proveedor;
5. crea un lote `in_transit`;
6. crea el envío con distancia y tránsito lógicos.

El pedido y el envío tienen claves idempotentes. Un pedido repetido devuelve el
mismo resultado.

## 2. Transporte

`planShipment` calcula distancia lógica, coste base, coste por kilómetro,
combustible, clase de mercancía, tick de llegada y probabilidad de pérdida.
Las rutas son datos (`DEFAULT_ROUTE_KM`), no geografía real.

La entrega puede ser automática (ciclo logístico) o manual (jugador con
permiso). Al entregar, el lote cambia de almacén y propietario, y escrow paga
al proveedor y al transportista. La pérdida o el rechazo reembolsan al
comprador.

## 3. Precios

`nextPrice` combina:

- coste de producción,
- precio de referencia,
- oferta disponible,
- demanda del ciclo,
- competencia y banda,
- suavizado y límites por paso.

El resultado se guarda en `economy_price_state` y se fotografía en
`economy_price_history`. No hay reprecio por compra individual. La política es
versionada y puede cambiarse sin tocar cada producto.

## 4. Comercio exterior

`economy_foreign_trade_order` representa importaciones y exportaciones
simuladas. Cada operación tiene cuota, precio, total, tránsito, estado y
asiento contra `EXTERNAL_SECTOR`.

El ciclo automático importa combustible cuando el almacén de importación baja
del objetivo. La importadora paga con su propia caja; no se crea dinero. Las
exportaciones consumen inventario real y acreditan a la empresa.

## 5. Indicadores

`economy_indicator_snapshot` guarda por ciclo:

- masa monetaria por emisión,
- inflación ponderada,
- producción,
- consumo,
- desempleo,
- salario medio,
- demanda insatisfecha,
- importaciones y exportaciones,
- caja de Tesorería.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:690a6168175f95c82ce07f21c7f77fff349042108f6415456749a5ce6c3a9585 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:8098d0552f06de93edf2e2f8cd7e3df85be08f9cafdf7e268e55b79b6de1ec12 -->

`computeIndicators` es determinista y se prueba con datos sintéticos. El desempleo compara las plazas activas de NPC y hogares con la población de las cohortes activas, sin duplicarla por contrato. El salario medio usa las plazas de NPC y hogares. Los personajes cobran nómina, pero no forman parte de esos dos indicadores. Las instantáneas ya registradas se conservan.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

## 6. Presupuesto público

`economy_budget_line` tiene partidas por período: personal, compras, salud,
educación y subsidios. Una compra pública:

- valida partida y límite;
- valida caja de Tesorería;
- consume inventario real de la empresa;
- crea lote estatal;
- paga a la empresa;
- actualiza el gasto de la partida.

No se puede gastar por encima del límite ni de la caja.

## 7. Observabilidad

`EconomyWorldStore.adminOverview` agrega masa monetaria, Tesorería, empresas,
producción, consumo, empleo, logística, comercio exterior, precios, ciclos e
integridad. Las vistas de conciliación permiten detectar deriva contable o de
inventario sin escribir saldos.

## 8. Límites actuales

- No hay mapas nacionales ni geometría jugable.
- Las rutas son abstractas.
- No hay deuda pública ni remesas en esta misión.
- Los precios, salarios, impuestos, cuotas y presupuestos son `TEST_ONLY`.
- La pestaña `negocios` del teléfono permite recibir o rechazar envíos; las pantallas avanzadas de logística quedan pendientes.
