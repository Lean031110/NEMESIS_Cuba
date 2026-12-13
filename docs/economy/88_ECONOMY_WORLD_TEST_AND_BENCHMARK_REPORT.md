<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:21823b3d1545a5b802475f3f2960e9f22e360cac6d12f2976bdad2c91b53ad7c -->

# 88 — Informe de pruebas y benchmark de la economía viva

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:1291e9df9b3b1e9d18d0cb1f787d68a898d09e569011b54ceb54828a5535c99b -->

> Evidencia histórica de #72 tras la renumeración. OMEGA ocupa 0030; 0027 corresponde al metabolismo. El candidato añade 0031 para misiones.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

**Fecha de ejecución:** 2026-12-12 (America/Havana).
**Entorno:** Node.js 24.22.3; PostgreSQL 17 embebido; migraciones 0001–0030.
**Comando:**

```bash
LD_LIBRARY_PATH=/tmp/pglibs:$PWD/tools/runtime-hardening-pg17/node_modules/@embedded-postgres/linux-x64/native/lib \
  node tools/economy-world/run.mjs
```

## 1. Resultado del laboratorio

```
✓ bootstrap es idempotente y conciliado
✓ dominio: producción exige insumos, capacidad y caja
✓ dominio: precios suavizados y acotados
✓ dominio: hogares priorizan necesidades y respetan presupuesto
✓ dominio: logística calcula tránsito y coste
✓ dominio: indicadores agregados
✓ cinco ciclos producen, consumen y concilian
✓ repetir un ciclo no duplica producción
✓ la nómina es única por empresa y día
✓ el jugador adquiere una cooperativa y gestiona producción
✓ reservas: bloquean existencias y se liberan sin deriva
✓ el jugador compra en el comercio y solicita empleo
✓ idempotencia: misma clave con cuerpo distinto es conflicto
✓ compras públicas usan presupuesto y ledger
✓ comercio exterior simulado paga y entrega
✓ crisis y recuperación: instalación averiada
✓ reinicio: una instancia nueva continúa sin duplicar
✓ concurrencia: dos nóminas simultáneas no duplican pagos
✓ benchmark: ciclos diarios en PostgreSQL real

economía nacional viva: 20/20 pruebas
```

## 2. Conciliación

Tras 12 ciclos diarios, adquisición de empresa, compra minorista, empleo,
compra pública, importación, avería, recuperación y reinicio:

- `economy_ledger_reconciliation.drift_minor = 0` en todas las cuentas.
- `economy_inventory_lot_reconciliation.drift_units = 0` en todos los lotes.
- Sin producción, salario, consumo o entrega duplicados en los reintentos.
- Una reserva de 2 unidades reduce el stock disponible, impide reservar más de
  lo disponible y al liberarse restaura `reserved_units` sin mover la cantidad
  física ni crear deriva.

## 3. Benchmark observado

Cuatro ciclos diarios completos (producción, reposición, nómina, hogares,
precios e indicadores) sobre PostgreSQL real:

```
benchmark: 4 ciclos en 2.007 ms
empresas activas: 11
producción acumulada: 58.451 unidades
consumo acumulado: 1.712 unidades
envíos entregados: 146
deriva contable/inventario: 0/0
```

En la corrida, `taller_privado` queda suspendida tras acumular compras de
insumos sin un canal de venta suficiente. Es un resultado de solvencia
reproducible del motor, no un fallo del bootstrap: la empresa conserva su
historial y puede reactivarse con capital o demanda. Las demás empresas siguen
activas.

El benchmark es una medición del laboratorio, no una promesa de concurrencia
de jugadores. No se declara capacidad de usuarios concurrentes sin una prueba
de carga específica.

## 4. Pruebas HTTP y de worker

`services/api/src/economy-world.test.ts`:

```
✓ expone catálogo y precios sin sesión
✓ exige sesión para la cartera de empresas
✓ rechaza mutaciones sin Idempotency-Key
✓ crea una orden de producción con clave idempotente
✓ protege la observabilidad administrativa
✓ rechaza mundos inválidos
✓ reserva y libera existencias con idempotencia

7/7 pruebas
```

`services/worker/src/economy.test.ts`:

```
✓ programa la ventana actual y la siguiente de cada ciclo
✓ al avanzar el tick programa ciclos futuros sin perder la ventana actual
✓ ignora ticks inválidos
✓ aplica el ciclo diario en orden y sin duplicar
✓ el ciclo logístico solo mueve llegadas

13/13 pruebas de worker (incluye worker.test.ts)
```

`packages/economy-world/tests/domain.test.ts`: 9/9 pruebas de catálogo y
planificadores puros, incluida la pérdida de insumos declarada por receta.

`apps/web/src/phone/EconomyApp.test.tsx`: 2/2 pruebas de la pestaña `negocios`
(empresas, tablero, inventario y recepción de envíos). La suite web completa
queda en 293/293 pruebas, incluidas las rutas e idempotencia de las mutaciones
económicas.

## 5. Pruebas globales

`npm test` en todos los workspaces: OK. `npm run typecheck`: OK.
`npm run lint`: OK. `npm run design:check`: OK. `npm run build`: OK.

Suites de integración relacionadas:

```
npm run test:economy-core  → 46/46
npm run test:ledger        → 17/17
npm run test:e2e           → E2E OK en 360×640, 390×844, 768×1024,
                              1280×720 y 1366×768 (axe, desbordamiento y consola)
npm run test:portal        → 18/18
npm run test:admin         → 17/17
```

La API completa queda en 147/147 pruebas; `@nemesis/web` en 293/293; el
worker en 13/13.

## 6. Pruebas de migración

La secuencia incluye `0027_metabolism_food.sql`, `0028_food_catalog_base.sql`,
`0029_player_institutions.sql` y la migración aditiva
`0030_economy_production.sql`. Se aplica sobre base limpia y sobre bases con
migraciones anteriores. Las tablas nuevas son aditivas y llevan `world_id`; no
se reescriben migraciones históricas. La prueba verifica también las tablas de
metabolismo e instituciones y la actualización desde 0021 con datos
preservados.

```
npm run test:migrations
RESULTADO: MIGRACIONES OK — 0016 → 0030, origen cerrado por FK, portal sobre 0024, economía viva y actualización desde 0021 con datos preservados
```

## 7. Evidencia reproducible

- Laboratorio: `tools/economy-world/run.mjs`.
- Migración: `db/migrations/0030_economy_production.sql`.
- Implementación: `packages/economy-world/src/store.ts`.
- Rutas: `services/api/src/economy-world.ts`.
- Ciclos: `services/worker/src/economy.ts`.

## 8. Advertencia

Los valores económicos del catálogo, reglas y semillas son `TEST_ONLY`. Las
pruebas demuestran el mecanismo, no que las cifras sean las definitivas del
producto.
