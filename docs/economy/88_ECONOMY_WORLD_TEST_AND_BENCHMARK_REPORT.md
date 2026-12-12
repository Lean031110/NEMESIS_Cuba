<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:21823b3d1545a5b802475f3f2960e9f22e360cac6d12f2976bdad2c91b53ad7c -->

# 88 — Informe de pruebas y benchmark de la economía viva

> Evidencia histórica de la rama #72. El número 0027 de este informe no se aplica al árbol consolidado: OMEGA ocupa 0030 tras metabolismo e instituciones. No usar el SQL antiguo para actualizar bases.

<!-- /coderabbit-ai-generated:v1 -->

**Fecha de ejecución:** 2026-12-12 (America/Havana).
**Entorno:** Node.js 24.22.3; PostgreSQL 17 embebido; migraciones 0001–0027.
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
✓ el jugador compra en el comercio y solicita empleo
✓ idempotencia: misma clave con cuerpo distinto es conflicto
✓ compras públicas usan presupuesto y ledger
✓ comercio exterior simulado paga y entrega
✓ crisis y recuperación: instalación averiada
✓ reinicio: una instancia nueva continúa sin duplicar
✓ concurrencia: dos nóminas simultáneas no duplican pagos
✓ benchmark: ciclos diarios en PostgreSQL real

economía nacional viva: 18/18 pruebas
```

## 2. Conciliación

Tras 12 ciclos diarios, adquisición de empresa, compra minorista, empleo,
compra pública, importación, avería, recuperación y reinicio:

- `economy_ledger_reconciliation.drift_minor = 0` en todas las cuentas.
- `economy_inventory_lot_reconciliation.drift_units = 0` en todos los lotes.
- Sin producción, salario, consumo o entrega duplicados en los reintentos.

## 3. Benchmark observado

Cuatro ciclos diarios completos (producción, reposición, nómina, hogares,
precios e indicadores) sobre PostgreSQL real:

```
benchmark: 4 ciclos en ~1.900 ms
empresas activas: 12
producción acumulada: ~59.000 unidades
consumo acumulado: ~1.765 unidades
envíos entregados: ~146
deriva contable/inventario: 0/0
```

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

6/6 pruebas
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

`packages/economy-world/tests/domain.test.ts`: 8/8 pruebas de catálogo y
planificadores puros.

`apps/web/src/phone/EconomyApp.test.tsx`: 2/2 pruebas de la pestaña `negocios`
(empresas, tablero y recepción de envíos). `phoneApi.test.ts`: 1/1 prueba de
rutas e idempotencia de las mutaciones económicas.

## 5. Pruebas globales

`npm test` en todos los workspaces: OK. `npm run typecheck`: OK.
`npm run lint`: OK.

## 6. Pruebas de migración

La migración `0027_economy_production.sql` se aplica sobre base limpia y sobre
bases con migraciones anteriores. Las tablas nuevas son aditivas y llevan
`world_id`; no se reescriben migraciones históricas.

```
npm run test:migrations
RESULTADO: MIGRACIONES OK — 0016 → 0027
```

## 7. Evidencia reproducible

- Laboratorio: `tools/economy-world/run.mjs`.
- Migración: `db/migrations/0027_economy_production.sql`.
- Implementación: `packages/economy-world/src/store.ts`.
- Rutas: `services/api/src/economy-world.ts`.
- Ciclos: `services/worker/src/economy.ts`.

## 8. Advertencia

Los valores económicos del catálogo, reglas y semillas son `TEST_ONLY`. Las
pruebas demuestran el mecanismo, no que las cifras sean las definitivas del
producto.
