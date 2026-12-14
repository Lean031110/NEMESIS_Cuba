# OMEGA ECONOMY — informe final de integración

**Fecha:** 2026-12-13
**Rama integrada:** `main`
**Commit funcional:** `4cb8d63`
**PR:** #72, fusionado
**Merge commit:** `7b508edba7b1a51f104c4dfd8c57cb59362b49bc`
**Estado:** integrado en `main`; checks obligatorios y pruebas posteriores verificados.
**Seguimiento:** PR #77 añade el laboratorio de economía viva a CI; `main`
queda en `9e05080`.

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
`2,036 s`, 11 empresas activas, 58.451 unidades producidas, 1.712 consumidas,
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
- La integración se verificó sobre `7b508ed`; cualquier cambio posterior debe
  repetir los checks obligatorios.

## 9. Veredicto

Implementado y validado en local: economía productiva, empresas, empleo,
hogares, inventario con reservas, proveedores, logística, precios, Estado,
comercio exterior, ciclos, API, interfaz y observabilidad.

Integrado en `main` mediante el PR #72, merge `7b508ed`. Los checks
obligatorios y las pruebas posteriores al merge pasaron.
