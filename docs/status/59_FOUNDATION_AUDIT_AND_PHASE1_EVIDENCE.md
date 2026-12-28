# 59 — Auditoría de Fase 1 y evidencia del runtime

> **HISTORICAL_SNAPSHOT — EVIDENCIA FECHADA.** Las ramas, SHA, PR, migraciones, checks y resultados descritos corresponden al corte de este informe. No son el estado actual ni instrucciones de integración activas. Consulta [CURRENT_STATUS](CURRENT_STATUS.md) y `docs/DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md` antes de actuar.


**Rama revisada:** `feature/foundation-phase1-runtime`
**HEAD:** `408b4d5a6c3b5c898e63961a56f4117e64ff779b` (último commit de correcciones P0)
**Base:** `feature/phase-a-foundation` (PR #1)
**PR:** #6 (Draft, base `feature/phase-a-foundation`)
**Fecha de auditoría:** 2026-12-05

**Discrepancia conocida:** el informe posterior `60_RUNTIME_HARDENING_BASELINE.md` documenta que `408b4d5a` contenía `PLACEHOLDER` en `engine.ts` y `events.ts`. El resultado de 60 pruebas se refiere al árbol ejecutado en esta auditoría, no necesariamente a ese SHA; no se atribuye a otro commit sin evidencia.

---

## 1. Resumen ejecutivo

Fase 1 implementa el núcleo de ejecución determinista (reloj, scheduler, eventos,
RNG, checkpoints, outbox/inbox, persistencia PostgreSQL, worker durable).
El código compila sin errores (`tsc --noEmit`, exit 0) y la suite completa
pasa (60 pruebas, 4 archivos, 0 fallos). Las pruebas se ejecutan contra PGlite
(PostgreSQL compilado a WASM), no contra PostgreSQL 17 real.

**Defectos P0 corregidos en esta tanda:**

| P0 | Defecto | Archivo | Prueba |
|---|---|---|---|
| P0.1 | Trabajo con lease válido marcado dead | `postgres.ts` claimNextJob | durability.test.ts "lease válido no se invalida" |
| P0.2 | processIncoming no transaccional | `worker.ts` processIncoming | durability.test.ts "rollback de inbox" |
| P0.3 | Outbox no verifica contenido duplicado | `postgres.ts` appendOutbox | durability.test.ts "clave duplicada con contenido distinto" |
| P0.4 | Concurrencia entre workers del mismo mundo | `worker.ts` runOnce + `postgres.ts` loadWorldForUpdate | durability.test.ts "dos workers concurrentes" |
| P0.5 | Sin protección frente a workers obsoletos | `postgres.ts` finishJob/deferJob | durability.test.ts "worker obsoleto rechazado" |
| P0.6 | Contador de intentos duplicado | `scheduler.ts` claimJob + `postgres.ts` claimNextJob | durability.test.ts "intentos unificados" |

## 2. Inventario de módulos

| Módulo | Archivo | Estado |
|---|---|---|
| Reloj | `src/clock.ts` | Implementado y verificado (memoria) |
| RNG por streams | `src/rng.ts` | Implementado y verificado (memoria) |
| Scheduler en memoria | `src/scheduler.ts` | Implementado y verificado (memoria) |
| Event log | `src/events.ts` | Implementado y verificado (memoria + PGlite) |
| Outbox/inbox en memoria | `src/events.ts` | Implementado y verificado (memoria) |
| Motor | `src/engine.ts` | Implementado y verificado (memoria) |
| Persistencia PostgreSQL | `src/postgres.ts` | Implementado y verificado (PGlite) |
| Worker durable | `src/worker.ts` | Implementado y verificado (PGlite) |
| Hashing canónico | `src/hash.ts` | Implementado y verificado (memoria) |
| Errores de dominio | `src/errors.ts` | Implementado |

## 3. Pruebas ejecutadas

```
npx tsc -p tsconfig.json --noEmit      → exit 0 (sin errores)
npx vitest run                          → 4 archivos, 60 pruebas, 60 pass, 0 fail
node scripts/benchmark.mjs              → exit 0
```

Desglose:
- `runtime.test.ts`: 27 pruebas (reloj, scheduler, eventos, motor, RNG, checkpoints)
- `validation.test.ts`: 15 pruebas (validación de argumentos, errores)
- `durability.test.ts`: 11 pruebas (aislamiento entre mundos, reintentos, rollback, outbox, inbox)
- `failure-paths.test.ts`: 7 pruebas (transacciones fallidas, errores, inbox, ensureWorld, dead-letter)

**Cobertura**: recalcular con `npx vitest run --coverage` sobre este árbol.
No se declara un valor sin medir.

## 4. Complejidad

Las operaciones de los montículos (inserción y extracción de trabajos) son
**O(N log N)** en el escenario de N trabajos. El rollback toca solo lo que
el trabajo modificó (acotado). No se describe como lineal.

## 5. Diferencias memoria / PGlite / PostgreSQL real

| Verificado en | Qué se prueba |
|---|---|
| Memoria | Determinismo, checkpoint/restore, RNG, scheduler, eventos, outbox/inbox |
| PGlite | Esquema, constraints, idempotencia de eventos, concurrencia optimista, reclamo con SKIP LOCKED, worker transaccional, processIncoming transaccional, lease ownership, dead-letter |
| PostgreSQL 17 real | **NO PROBADO** (sin servidor real en este entorno) |
| Caída real del proceso | **NO PROBADO** (solo memoria + PGlite, no kill -9) |
| CI | **NO PROBADO** (sin workflow asociado al HEAD) |

## 6. Concurrencia y aislamiento entre mundos

- Secuencias de eventos independientes por mundo (probado).
- Misma clave de idempotencia en mundos distintos: identificadores distintos (probado).
- Mismo id de trabajo en dos mundos no se pisa (probado).
- Dos workers concurrentes sobre el mismo mundo: ambos terminan correctamente (probado con PGlite).
- Lease válido nunca invalidado por llamada de otro worker (probado).

## 7. Inbox y Outbox

- Outbox: publicación al-menos-una-vez, deduplicación por clave, reintento con backoff.
- Outbox verifica contenido duplicado: misma clave con topic/payload distinto produce error.
- Inbox: consumo idempotente, transaccional con apply.
- Transporte es al-menos-una-vez; el consumidor deduplica usando identidad estable del mensaje.
- El publicador no usa lease durable; dos procesos pueden publicar el mismo mensaje (el consumidor deduplica).

## 8. Worker transaccional

- `DurableWorker.runOnce` ejecuta un trabajo por transacción.
- Estado + eventos + outbox + cierre del trabajo se guardan atómicamente.
- Si el handler falla, se revierte estado/eventos/outbox; el trabajo se reprograma.
- Serialización entre workers del mismo mundo mediante bloqueo de fila.
- `processIncoming` transaccional: si apply falla, la fila del inbox se revierte.

## 9. Recuperación tras caída

- Probado en memoria: checkpoint/restore equivalente a ejecución continua.
- Probado con PGlite: lease vencido se recupera, reintento tras reinicio del worker.
- **No probado**: caída real del proceso (kill -9) seguida de replay desde DB.

## 10. Migraciones y compatibilidad

- Esquema: `0001_runtime_core.sql`, idempotente (IF NOT EXISTS).
- Expand-only: no se modifican tablas existentes, solo se añaden.
- Tablas: runtime_world, runtime_events, runtime_jobs, runtime_outbox, runtime_inbox.
- Índices: runtime_events_world_tick_idx, runtime_jobs_live_dedupe_idx, runtime_jobs_due_idx, runtime_outbox_pending_idx.

## 11. CI y despliegue

- **Sin CI**: no hay ejecuciones de GitHub Actions asociadas al HEAD.
- **Sin despliegue**: la rama no se ha desplegado.
- PR #6 sigue en Draft.

## 12. Matriz requisito → implementación → prueba → evidencia → estado

| Requisito | Implementación | Prueba | Evidencia | Estado |
|---|---|---|---|---|
| Secuencia por mundo | `events.ts` + `postgres.ts` | durability.test.ts | 60/60 pass | VERIFIED (PGlite) |
| Ids/idempotencia multi-mundo | `postgres.ts` upsertJob | durability.test.ts | 60/60 pass | VERIFIED (PGlite) |
| Intentos al reclamar + dead-letter | `scheduler.ts` + `postgres.ts` | durability.test.ts, failure-paths.test.ts | 60/60 pass | VERIFIED (PGlite) |
| Colisión upsertJob entre mundos | `postgres.ts` WHERE en ON CONFLICT | durability.test.ts | 60/60 pass | VERIFIED (PGlite) |
| Clave idempotente con contenido distinto | `events.ts` + `postgres.ts` | durability.test.ts, validation.test.ts | 60/60 pass | VERIFIED (PGlite) |
| Orden global pendientes vs leases vencidos | `postgres.ts` claimNextJob | durability.test.ts | 60/60 pass | VERIFIED (PGlite) |
| Worker transaccional | `worker.ts` runOnce | durability.test.ts | 60/60 pass | VERIFIED (PGlite) |
| processIncoming transaccional | `worker.ts` processIncoming | durability.test.ts | 60/60 pass | VERIFIED (PGlite) |
| Outbox verifica contenido | `postgres.ts` appendOutbox | durability.test.ts | 60/60 pass | VERIFIED (PGlite) |
| Concurrencia mismo mundo | `worker.ts` + `postgres.ts` | durability.test.ts | 60/60 pass | VERIFIED (PGlite) |
| Protección workers obsoletos | `postgres.ts` finishJob/deferJob | durability.test.ts | 60/60 pass | VERIFIED (PGlite) |
| Intentos unificados | `scheduler.ts` + `postgres.ts` | durability.test.ts | 60/60 pass | VERIFIED (PGlite) |
| PostgreSQL 17 real | — | — | — | NOT TESTED |
| Caída real del proceso | — | — | — | NOT TESTED |
| CI verde | — | — | — | NOT TESTED |
