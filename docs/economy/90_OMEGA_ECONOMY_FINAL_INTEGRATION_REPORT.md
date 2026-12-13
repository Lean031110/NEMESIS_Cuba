# OMEGA ECONOMY — informe final de integración

**Fecha:** 2026-12-12
**Rama local:** `feat/omega-economy`
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:1155b1f1194905f1640af7ca31d6048add737d7f94283d270e260c2515821dd4 -->

**Referencia publicada:** #72, `de604dfb`. La versión original del informe precede a su publicación. La disponibilidad en una rama no supone aprobación de parámetros ni despliegue.

<!-- /coderabbit-ai-generated:v1 -->

## 1. Alcance implementado

La economía nacional viva queda compuesta por:

- Catálogo versionado de bienes, recetas, pérdidas, subproductos y cadena de
  transformación.
- Producción por instalaciones, capacidad, insumos, energía, mano de obra y
  costes; órdenes con estados y reintentos idempotentes.
- Empresas estatales, privadas, cooperativas e individuales; adquisición,
  administración, suspensión y operación.
- Empleo, vacantes, contratación, nómina diaria única por empresa y día.
- Hogares NPC por cohortes, necesidades, presupuesto, consumo y demanda
  insatisfecha.
- Inventario por lotes, caducidad, calidad, movimientos, pérdidas y reservas
  durables.
- Proveedores, órdenes de compra, escrow, envíos, tránsito, entregas,
  rechazos y pérdidas.
- Precios configurables con suavizado, límites y versión de reglas.
- Tesorería, presupuesto por partidas, compras públicas, impuestos e
  indicadores macroeconómicos.
- Comercio exterior simulado con cuota, markup, pago y llegada.
- Ciclos durables en el worker para logística y economía diaria.
- Administración y observabilidad económica de solo lectura.
- Teléfono del jugador: empresas, producción, empleo, envíos, inventario y
  reservas.

## 2. Reutilización y ampliación

Se reutilizan sin duplicar:

- `packages/economy` y `packages/economy-store` como ledger y autoridad
  financiera.
- `packages/runtime` para reloj, migraciones y persistencia.
- El scheduler y el outbox del worker existentes.
- Las rutas y el sistema de diseño compartido de `apps/web`.

Se ampliaron:

- `packages/economy-world/src/store.ts`, `production.ts`, `types.ts` y
  `catalog.ts`.
- `services/api/src/economy-world.ts` y sus pruebas.
- `services/worker/src/economy.ts` y `main.ts`.
- `apps/web/src/phone/EconomyApp.tsx` y el cliente del teléfono.
- `tools/economy-world/run.mjs` y `tools/migrations/run.mjs`.

## 3. Migraciones

- `0027_metabolism_food.sql`
- `0028_food_catalog_base.sql`
- `0029_player_institutions.sql`
- `0030_economy_production.sql` (renumerada desde `0027_economy_production`
  para no colisionar)

Todas son aditivas. La prueba de migraciones aplica `0016 → 0030` sobre una
base existente y una base limpia, con checksum y actualización desde `0021`
con datos preservados.

## 4. API e interfaz

Rutas principales en `services/api/src/economy-world.ts`:

- Catálogo, recetas, precios, hogares e indicadores.
- Empresas, dashboard, administración y empleo.
- Producción: crear y programar órdenes.
- Inventario: reservar y liberar.
- Proveedores, envíos y recepción.
- Compras públicas y comercio exterior.
- Vista general administrativa.

La interfaz del teléfono usa los componentes y tokens compartidos. No se
creó una paleta ni un layout paralelo.

## 5. Ciclos del mundo

El worker ejecuta:

- Logística y llegada de comercio exterior cada 60 ticks.
- Ciclo diario cada 1.440 ticks: producción, reposición, hogares, nómina,
  precios, impuestos, comercio exterior e indicadores.

Cada ciclo usa `(world, kind, cycle)` como clave idempotente y deja métricas
en `economy_cycle_run`.

## 6. Evidencia de pruebas

Ejecutado sobre el árbol final:

```text
npm run typecheck                         OK
npm test                                  OK
npm run lint                              OK
npm run design:check                      OK
npm run build                             OK
npm run test:migrations                   OK — 0016 → 0030
npm run test:economy-core                 46/46
npm run test:ledger                       17/17
npm run test:portal                       18/18
npm run test:admin                        17/17
npm run test:e2e                          E2E OK en 5 viewports
node tools/economy-world/run.mjs          20/20
```

Totales de `npm test`: API 147/147, web 293/293, worker 13/13,
`economy-world` 9/9.

Benchmark del laboratorio: 4 ciclos diarios en PostgreSQL 17 real,
`2,007 s`, 11 empresas activas, 58.451 unidades producidas, 1.712 consumidas,
146 envíos y deriva contable/inventario `0/0`.

## 7. Integridad y seguridad

- Todo movimiento de dinero termina en `economy_journal`.
- Toda mercancía tiene lote y movimiento.
- Las reservas no alteran la cantidad física; la disponibilidad es
  `quantity_units - reserved_units`.
- Las mismas claves de reserva concurrentes se serializan y no duplican
  existencias.
- Una entrega sin capacidad se rechaza y reembolsa sin bloquear la cola.
- Los ciclos repetidos no duplican producción, salario, consumo ni cobros.
- El desempleo y el salario medio usan la misma población NPC: el empleo de
  personajes no altera el denominador de los cohortes.
- La administración económica no expone escritura directa de saldos.
- Los parámetros no aprobados permanecen `TEST_ONLY`.

## 8. Limitaciones y deuda residual

- La reposición automática compra insumos aunque no exista demanda suficiente;
  una empresa sin canal de venta puede suspenderse por falta de caja.
- El destino de importación sin capacidad deja la orden en tránsito hasta que
  se libere espacio; no bloquea otros pedidos.
- La integración con mapas, vehículos y territorios jugables queda para la
  siguiente misión; la logística usa rutas abstractas.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:92d630ba91df40f8857608c17b01050332e84128b136c0e3c87d8a2c2799d87d -->

- La aprobación de los parámetros experimentales sigue pendiente.

<!-- /coderabbit-ai-generated:v1 -->

## 9. Veredicto

Implementado y validado en local: economía productiva, empresas, empleo,
hogares, inventario con reservas, proveedores, logística, precios, Estado,
comercio exterior, ciclos, API, interfaz y observabilidad.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:e11d7c0b597fce48679e8030d1eafd4f316e93a468b4f10355a73e17b1cf862e -->

Consultar el historial de #72 y el manifiesto de la revisión desplegada antes de actualizar. El esquema coordinado reserva 0030 para OMEGA.

<!-- /coderabbit-ai-generated:v1 -->
