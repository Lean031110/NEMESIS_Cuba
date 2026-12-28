# 60 — Baseline de endurecimiento del runtime (auditoría del estado real)

> **HISTORICAL_SNAPSHOT — EVIDENCIA FECHADA.** Las ramas, SHA, PR, migraciones, checks y resultados descritos corresponden al corte de este informe. No son el estado actual ni instrucciones de integración activas. Consulta [CURRENT_STATUS](CURRENT_STATUS.md) y `docs/DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md` antes de actuar.


**Misión:** endurecimiento de Fase 1 contra PostgreSQL 17 real, concurrencia y caídas abruptas.
**Fecha:** 2026-12-05.
**Naturaleza:** informe de auditoría. No modifica archivos existentes.

---

## 1. HEAD verificado

| Dato | Valor |
|---|---|
| Rama | `feature/foundation-phase1-runtime` |
| **HEAD real** | `ef698109866044e97b32db63d71e8b2b23cc1746` |
| HEAD comunicado por el usuario | `b3001cd1c8edc7b288cb36c47485286cb335c33f` (ancestro del real) |
| Base de la rama | `feature/phase-a-foundation` @ `3d48639fe8e629ed34a9fbd763df4d9cb8d6bacb` |
| `main` | `62fd86a22a70a3a8210b2ae1dc832f7e9b7e6e4d` (sin tocar) |

**Discrepancia de HEAD:** entre `b3001cd1` y `ef698109` hay 3 commits nuevos, todos **solo de documentación**:

- `08e8a95b06` — docs: document isolated Neon test database
- `a7a114cc21` — docs: require isolated Neon test database for agents
- `ef69810986` — docs: index Neon test database environment

Ninguno toca `packages/runtime/src/`, `db/migrations/` ni las pruebas. El código probado es el mismo que en `b3001cd1`. La rama de esta misión se crea desde el HEAD real `ef698109`.

## 2. Estado de ramas

| Rama | SHA | Estado |
|---|---|---|
| `feature/phase-a-foundation` | `3d48639f…` | base, intacta |
| `feature/foundation-phase1-runtime` | `ef698109…` | PR #6, intacta |
| `main` | `62fd86a2…` | intacta |
| `governance/nc-reconciliation` | (de la misión anterior) | documental, intacta |

## 3. Estado de PR #6

- `state = open`, `draft = true`, `base = feature/phase-a-foundation`.
- 32 commits, 23 archivos cambiados.
- El `head` de la PR sigue la punta de la rama; ahora `ef698109`.
- No se cerró, no se cambió la base, no se fusionó, no hubo force-push.

## 4. Árbol de trabajo (sandbox)

El directorio `.work/` de este entorno **no es un clon git** (HEAD `70c2096`, todo untracked): es una materialización del contenido de la rama. La autoridad es el remoto; por eso la verificación de archivos se hizo contra la API de GitHub. `node_modules` y `dist` no están versionados y se regeneran (`npm install && npm run build`).

## 5. Archivos presentes en el HEAD remoto

| Archivo | Tamaño | SHA (blob, 10) | Estado |
|---|---|---|---|
| `packages/runtime/src/engine.ts` | 22 824 B | `325edd11d8` | código real |
| `packages/runtime/src/events.ts` | 10 741 B | `797f43d8ad` | código real |
| `packages/runtime/src/postgres.ts` | 20 744 B | `f0edbb9fa6` | código real |
| `packages/runtime/src/worker.ts` | 8 132 B | `0400f4fd51` | código real |
| `packages/runtime/src/scheduler.ts` | 5 771 B | `7ac8543ea4` | código real |
| `db/migrations/0001_runtime_core.sql` | (presente) | — | esquema |
| `packages/runtime/scripts/benchmark.mjs` | (presente) | — | benchmark |

Ninguno de los cinco módulos críticos está en estado placeholder (todos > 5 KB).

## 6. Incidente de PLACEHOLDER y su restauración (histórico)

Durante la misión anterior se subieron por error dos archivos con el literal `PLACEHOLDER` (11 bytes). El historial documenta la recuperación:

1. `408b4d5a6c` — `fix(runtime): P0 defects…` introdujo los cambios P0 **pero** escribió `PLACEHOLDER` en `engine.ts` y `events.ts` (el segundo archivo del lote de esa llamada).
2. `0f0e0cecc8` — `fix(runtime): restore engine.ts real content` restauró `engine.ts`.
3. `7b15f7e6f8` — restauró `engine.ts` de nuevo junto con el lote completo de fuentes.
4. `3595f3453e` — restauró `events.ts` real; `e63fabd361` `postgres.ts`; `b87d4d60b7` `worker.ts`; `4ad257619f` `scheduler.ts`.
5. `ae7329694f`, `f1edaa3095`, `f2486ac5f2`, `4aa01e3695`, `15da229bbe` — pruebas, benchmark y migración.
6. `f600fe193c`, `7b3d0ad6bc`, `b3001cd1c8` — docs 58/59 y plan de Fase 2.

**Estado actual:** los cinco módulos contienen código completo (tamaños y blobs de §5). El contenido fue verificado byte a byte contra el árbol probado en la misión anterior (SHA-256 idénticos local/remoto). El incidente queda **cerrado**; se recomienda no repetir el patrón de subir contenido "de relleno".

## 7. Pruebas existentes (re-ejecutadas sobre el árbol actual)

```
npx tsc -p tsconfig.json --noEmit   → exit 0
npx vitest run                      → 4 archivos, 60 pruebas, 60 pass, 0 fail (PGlite)
npx vitest run --coverage           → src 93,54 % stmts/líneas · 89,84 % ramas · 93,70 % funciones
```

Cobertura por archivo (src): `hash.ts` 100/100/100, `clock.ts` 97,61 %, `rng.ts` 98,14 %, `scheduler.ts` 95,79 %, `worker.ts` 95,09 %, `events.ts` 93,93 %, `engine.ts` 92,58 %, `postgres.ts` 90,15 %. `scripts/benchmark.mjs` 0 % (no es código de producción; hunde el total a 83,5 %).

Estas pruebas usan **PGlite**, no PostgreSQL real. No cuentan como verificación de servidor.

## 8. Nuevas pruebas contra PostgreSQL 17 real (esta misión)

Laboratorio aislado `tools/runtime-hardening-pg17/` con **27 pruebas**, todas contra **PostgreSQL 17.12 real** (binarios `initdb/postgres`, sin Docker, sin root). Resultado: **27/27 pass, 0 fail**. Detalle y evidencia en `docs/status/62_RUNTIME_HARDENING_EVIDENCE.md`.

## 9. Discrepancias entre la descripción de PR #6 y la implementación actual

| Afirmación en PR #6 | Realidad en `ef698109` |
|---|---|
| «42 pruebas» | 60 pruebas |
| «93,79 % líneas · 87,74 % ramas · 92,85 % funciones» | 93,54 % · 89,84 % · 93,70 % |
| «pasó a lineal» | O(N log N) para heaps; no lineal |
| «20.000 ticks: 0,55 s (36.310 ticks/s)» | Medición reproducible actual ≈ 0,82 s (24.358 ticks/s) en este entorno; depende de máquina |
| No menciona worker transaccional | Existe `DurableWorker` (runOnce transaccional, drainOutbox, processIncoming) |
| «recuperación de leases vencidos» sin matiz de crash | Verificado con SIGKILL real en esta misión |
| «PostgreSQL» sin aclarar PGlite | Las 60 pruebas existentes son PGlite; solo el laboratorio nuevo usa PG 17 real |

La descripción de la PR debe corregirse (no se hizo en esta misión para no modificar la PR más allá de lo autorizado; se recomienda actualizarla).

## 10. Riesgos pendientes (heredados)

1. Outbox sin lease durable (dos publicadores pueden duplicar; mitigado por dedupe de consumidor). Diseño en `docs/planning/OUTBOX_DURABLE_LEASE_DESIGN.md`.
2. Sin CI en la rama (NC-079 bloquea la creación de workflows).
3. Envelope incompleto frente a doc 45 §5 (aggregate/correlation/causation).
4. Sin límites de tamaño de payload ni cuotas por mundo.
5. Sin prueba de caída con PostgreSQL en modo durabilidad completo (`fsync=on`); el laboratorio usa `fsync=off` para velocidad (ver §nota en doc 62).

## 11. Conclusión del baseline

El código del HEAD real es íntegro y coherente con lo probado. La suite existente (PGlite) sigue verde. La descripción de PR #6 y los números citados están desactualizados y deben corregirse. La verificación contra PostgreSQL 17 real, concurrencia y caída abrupta se realizó en esta misión con resultados positivos (doc 62).

---

## 12. Adenda 2026-12-05 — entrega 2 (lease durable del outbox)

Este documento es una fotografía del baseline en `ef698109` y no se reescribe. La entrega posterior (rama `hardening/outbox-durable-lease-pg17`, desde `487928cd`) cambia estos puntos:

- El riesgo 1 de §10 («outbox sin lease durable») queda **mitigado en el camino nuevo**: `drainOutboxLeased()` reclama con `FOR UPDATE SKIP LOCKED`, token de fencing por reclamación, renovación, ack condicionado, backoff y dead-letter. `drainOutbox()` se conserva sin lease por compatibilidad. La entrega sigue siendo al-menos-una-vez.
- El laboratorio PostgreSQL 17 pasa de **27 a 36 pruebas** (nuevo módulo `i-outbox-lease` y una prueba adicional de cadena de hashes en `b-persistence`). Resultado: **36/36 pass**.
- Se corrigieron las debilidades de la suite señaladas en revisión: base de migración separada, cadena de hashes real en `b-persistence`, concurrencia con bloqueo real de PostgreSQL en `f-concurrency`, parada del servidor en `finally` y aclaración del alcance del módulo `h`.
- Siguen abiertos: CI (NC-079), durabilidad física con `fsync=on`, envelope incompleto, cuotas por mundo.
- Los números de la descripción de PR #6 (§9) siguen sin corregirse: no se modificó la PR #6 en esta tarea.

Evidencia y detalle: `docs/status/62_RUNTIME_HARDENING_EVIDENCE.md` §10; diseño implementado: `docs/planning/OUTBOX_DURABLE_LEASE_DESIGN.md`.
