# 69 — P1.1: corrección de atomicidad, reloj y readiness

> **HISTORICAL_SNAPSHOT — EVIDENCIA FECHADA.** Las ramas, SHA, PR, migraciones, checks y resultados descritos corresponden al corte de este informe. No son el estado actual ni instrucciones de integración activas. Consulta [CURRENT_STATUS](CURRENT_STATUS.md) y `docs/DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md` antes de actuar.


**Fecha:** 2026-12-06
**Rama:** `feat/p1-api-migrations-worker` (PR #15, Draft)
**Base:** `hardening/outbox-lease-expiry-heartbeat` (P0, PR #12)
**Estado:** IMPLEMENTED y VERIFIED en local contra PostgreSQL 17.7 y 18.0. La corrida de CI se registra en el PR #15; este documento no declara nada fusionado ni desplegado.

---

## 1. Defectos encontrados

| # | Defecto | Consecuencia real |
|---|---|---|
| D1 | `runMigrations()` abría `BEGIN` y los archivos `0001`/`0002` también contenían `BEGIN; … COMMIT;` | El `COMMIT` del archivo cerraba la transacción externa **antes** de insertar la fila en `schema_migrations`. Un fallo entre el DDL y el historial podía dejar esquema aplicado sin registro, o registro sin garantía de atomicidad |
| D2 | El bucle del worker llamaba a `advanceTime(1)` en **cada iteración** (sondeo de 1 s) | El mundo avanzaba 1 tick (60 s simulados) por segundo real: hasta 60× más rápido que la especificación 1:1 del doc 07 |
| D3 | `server.ts` construía la API sin `expectedMigrations`; `buildApp` usaba `[]` por defecto | `/ready` podía responder 200 con el esquema incompleto |
| D4 | `/ready` solo comparaba versiones | No detectaba nombre/checksum alterados ni migraciones aplicadas desconocidas |
| D5 | El handler `world.tick` existía pero nada lo programaba | La capacidad se documentaba como si se ejecutara; en realidad nunca corría |
| D6 | El Dockerfile local de la rama había perdido `COPY apps ./apps` | `npm run build --workspaces` dentro de la imagen fallaría: regresión introducida tras la última corrida verde |

## 2. Correcciones

### 2.1 Una sola autoridad transaccional

- `0001_runtime_core.sql` y `0002_outbox_durable_lease.sql` ya **no** contienen `BEGIN`/`COMMIT`.
- `parseMigrations()` rechaza cualquier archivo con control de transacciones de nivel superior. El escáner ignora comentarios, literales y bloques `DO $$ … $$`, de modo que no produce falsos positivos.
- `runMigrations()` sigue siendo el único que abre, confirma o revierte. El `INSERT` del historial ocurre en la misma transacción que el SQL.
- El dry-run no escribe nada (ni la tabla de historial).
- Los checksums alterados se siguen detectando; ahora también el **nombre**.
- **Política de versiones (huecos):** `parseMigrations()` exige una secuencia contigua desde `0001`.
  Un salto como `0001` → `0003` se rechaza (`secuencia de migraciones incompleta`) en lugar de
  aplicarse: un hueco casi siempre significa un archivo perdido y deja el historial ambiguo. La
  política se prueba en `packages/runtime` y en el laboratorio P1.

**Comprobación de aplicación previa:** ninguno de los entornos conocidos (CI y laboratorios locales) es persistente: cada corrida crea bases desechables y el despliegue no está autorizado. El cambio de checksum de `0001`/`0002` es seguro **solo** porque no existe una base compartida con historial. Si el propietario tuviera una base persistente con P1 aplicado, debe recrearla o aplicar un plan compatible antes de usar esta rama; no se conectó ninguna base real para comprobarlo.

### 2.2 Reloj 1:1 con recuperación acotada

- `PostgresRuntimeStore.advanceWorldClock(worldId, targetTick, maxAdvanceTicks)` bloquea la fila (`FOR UPDATE`), calcula el delta, actualiza `tick`, el estado JSONB, el hash y la versión en la misma transacción.
- `DurableWorker.advanceWorldToNow(nowMs, {maxCatchUpTicks})` calcula `targetTick = floor((nowMs − epochMs) / tickMs)` con el epoch y `tick_ms` **persistidos**. No hay contador interno ni reloj del cliente.
- El bucle ya no avanza por iteración: sondea, sincroniza con el tiempo real y, si queda avance pendiente, repite sin dormir hasta alcanzarlo. El límite por bloque evita transacciones enormes; no introduce deriva porque el objetivo se recalcula.
- Un fallo de PostgreSQL revierte la transacción: no se confirma un avance que no se persistió.
- Dos workers del mismo mundo se serializan por fila; el segundo ve el tick ya avanzado.
- `world.tick` se programa de forma durable con id determinista `world-tick-<tick>` y clave `world.tick:<tick>`; `insertJobIfAbsent` nunca resucita un trabajo `done`/`dead`.

### 2.3 `/ready` verifica el esquema real

- `BuildAppOptions.expectedMigrations` es obligatorio y contiene `{version, name, checksum}`.
- `server.ts` los obtiene de `loadMigrations()` (`MIGRATIONS_DIR` o `db/migrations`): la misma fuente que el migrador.
- Motivos: `database_unavailable`, `migrations_missing`, `migrations_pending`, `migrations_unknown`, `migrations_incoherent`, `migrations_not_configured`.
- En `production`, una lista vacía impide arrancar (`buildApp` lanza). Nunca se responde “listo” por accidente.
- La respuesta no incluye SQL, cadenas de conexión ni detalles internos.

## 3. Archivos modificados

| Archivo | Cambio |
|---|---|
| `packages/runtime/src/migrations.ts` | Detección de control transaccional, nombre en el historial, `migrationIdentities()` |
| `packages/runtime/src/postgres.ts` | `loadClock`, `advanceWorldClock`, `insertJobIfAbsent` |
| `packages/runtime/src/worker.ts` | `advanceWorldToNow`, `scheduleWorldTick`, epoch por defecto |
| `packages/runtime/src/index.ts` | Exportaciones nuevas |
| `db/migrations/0001_runtime_core.sql`, `0002_outbox_durable_lease.sql` | Sin `BEGIN`/`COMMIT` |
| `services/worker/src/{loop,env,main}.ts` | Reloj por tiempo real, presupuestos y programación de `world.tick` |
| `services/api/src/{app,server}.ts` | Readiness exacta, lista obligatoria |
| `services/api/src/{identity,movement,player-store}.ts` | P2 (ver doc 70) |
| `tools/p1-foundation/run.mjs` | Regresiones nuevas |
| `Dockerfile` | Restaurado `COPY apps ./apps` |

## 4. Pruebas de regresión (PostgreSQL real)

`tools/p1-foundation/run.mjs` — **19/19 en PostgreSQL 17.7 y 19/19 en PostgreSQL 18.0**:

- Esquema desde cero e idempotencia.
- Dry-run sin escrituras.
- Checksum alterado.
- Dos migradores concurrentes.
- Un archivo con `BEGIN/COMMIT` se rechaza antes de tocar la base.
- Una secuencia con hueco (`0001` sin `0002`) se rechaza, y las migraciones reales son contiguas.
- Fallo a mitad: se revierte el DDL, no queda fila de historial, las migraciones anteriores siguen intactas y el reintento funciona.
- Fallo al insertar el historial: el DDL se revierte.
- Reloj: 1 s y 30 s no producen tick; 60 s produce uno; 120 s producen dos; 120,999 s no adelanta.
- Reinicio sin duplicar; dos workers simultáneos avanzan exactamente lo que falta.
- Retraso recuperado sin deriva, con bloques acotados.
- Fallo de PostgreSQL no confirma avance.
- `world.tick` se ejecuta una sola vez.
- `/ready` en base vacía y con pendientes.
- `server.ts` real arranca, `/ready` responde 200 y el movimiento sin identidad responde 401.
- Apagado ordenado con `SIGTERM` (código 0).

Pruebas unitarias: `packages/runtime` (incluye 14 de migraciones: duplicados, huecos, secuencia contigua,
control transaccional, checksum y nombre), API 26/26, worker 8/8.

## 5. Estado

- **IMPLEMENTED:** correcciones anteriores.
- **VERIFIED:** laboratorios locales PG 17.7 y 18.0, build, tipos, lint y pruebas unitarias.
- **PENDING:** resultado de GitHub Actions sobre el HEAD publicado; se refleja en el PR #15.
- No fusionado, no desplegado.

## 6. Publicación y validación remota (2026-12-07)

- **Publicado**: `e514118515f89838ffffeadf4145f7970b630458` en `feat/p1-api-migrations-worker`
  (PR #15, Draft, abierta). Su árbol es `4eab1ab5de97034e20c054a581817f2f31e6ae34`, exactamente el
  del commit local validado `dd7b04e`.
- **GitHub Actions sobre `e514118`**: `CI` (formato, lint, tipos, pruebas, build y escaneo de
  secretos), `P1 — servicios con PostgreSQL real` (PG17, PG18, imagen y Compose) y
  `PostgreSQL 17/18 — laboratorio del runtime`: **success**.
- **Política de versiones**: se añadió el rechazo de secuencias incompletas (`0001` → `0003`) y su
  prueba; el laboratorio P1 pasa a 19 pruebas.
- Detalle completo y estados separados en `docs/status/72_DELIVERY_REPORT_P1_P2.md`.
