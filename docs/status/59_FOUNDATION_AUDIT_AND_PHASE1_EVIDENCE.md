# 59 — Auditoría de la fundación y evidencia de la Fase 1

**Fecha:** 2026-12-04 (America/Havana) · **Repositorio:** `Lean031110/NEMESIS_Cuba` (privado)
**Alcance:** doc 57 §2 (auditoría) y §5 Fase 1 (núcleo de ejecución). Nada fusionado, nada desplegado.

## 1. Estado remoto verificado

| Ref | SHA | Estado | Contenido real |
|---|---|---|---|
| `main` | `272cd91` | Base por defecto | Corpus documental 01–50, sin código |
| `feature/phase-a-foundation` (PR #1, draft) | `3d48639` | Abierta | Monorepo npm, `apps/web`, `apps/admin`, `services/api` (Fastify `/health`), `services/worker` (esqueleto), `packages/{domain,contracts,config}`, lint/format/test, docs 51–53 |
| `art/visual-foundation-pack-2026-12-04` (PR #2, draft) | `1d9666a` | Abierta, apilada sobre PR #1 | `brand/`, `assets/`, `docs/art/`, 630 recursos, hoja maestra de revisión |
| `feature/economy-simulation-lab` (PR #4, draft) | `92695e2` | Abierta desde `main` | `tools/economy-lab/` (motor 1.1.0, 66 pruebas, campaña), docs 54/55 y gobernanza |
| `docs/national-economy-world-foundation` (PR #5, draft) | `a51e317` | Abierta, apilada sobre PR #4 | Docs 56/57 y armonización documental; **sin código productivo** |

**No se ha reescrito ni reemplazado trabajo remoto válido.** Esta rama se crea
desde `feature/phase-a-foundation` y **no** incluye el laboratorio 1.0.0 del
repositorio público; el laboratorio 1.1.0 sigue donde estaba (PR #4).

## 2. Hallazgos de la auditoría

1. **La Fase A existe y es usable, pero no está fusionada.** El código de PR #1
   compila y tiene 31 pruebas propias; se reutiliza como base en lugar de recrear
   el esqueleto (doc 57 §2.8).
2. **La documentación canónica 56/57 vive en PR #5**, no en `main` ni en PR #1.
   Por eso esta rama parte de la base de código (PR #1) y referencia los docs por
   PR #5; no se duplican 35 documentos ni se crea un merge artificial entre dos
   pilas distintas.
3. **La numeración de decisiones estaba desalineada**: el laboratorio usó
   NC-074/075 y PR #5 los reasigna a NC-091/092. Se respeta la numeración
   definitiva (074–081 Fase A, 082–090 economía/fundación, 091–092 laboratorio) y
   las decisiones nuevas empiezan en **NC-093**.
4. **Discrepancia de cobertura del laboratorio (93,33 % vs 93,48 %):** no se
   reproduce en esta rama porque `tools/economy-lab` no está aquí. Queda
   registrada como pendiente del PR #4; **no se declara resuelta**.
5. **PR #1 no tiene CI activa** (NC-079: la integración GitHub no puede crear
   workflows). Esta rama tampoco la tiene; toda la evidencia es local y
   reproducible con los comandos del §4.
6. **La Fase 1 no existía.** `services/worker` era un esqueleto sin scheduler,
   reloj persistente, eventos, outbox ni checkpoints. Se implementa de cero en
   `packages/runtime`.

## 3. Matriz de integración

| Módulo | Depende de | Estado | Integración aquí |
|---|---|---|---|
| `packages/domain` (dinero, reloj de presentación) | — | Existe (PR #1) | No se modifica; `runtime` no lo importa para no acoplarse a tipos aún en revisión |
| `packages/contracts` (envelope) | — | Existe (PR #1) | No se modifica; el envelope de `runtime` es propio y mínimo (deuda declarada) |
| `packages/runtime` (nuevo) | Node 22+, `pg` | **Implementado** | Esta rama |
| `services/worker` | `runtime` | Esqueleto | Siguiente paso: conectar el bucle durable |
| `db/migrations` | PostgreSQL 17 | Solo README | `0001_runtime_core.sql` |
| APIs HTTP/WS | runtime + dominio | No existen | Fase 13 |

## 4. Evidencia ejecutada (reproducible)

```bash
cd packages/runtime
npm install          # 70 paquetes (workspace de verificación)
npx tsc -p tsconfig.json --noEmit   # exit 0
npx vitest run                      # 42 pass / 0 fail
npx vitest run --coverage           # src: 93,79 % líneas · 87,74 % ramas · 92,85 % funciones
npx tsc -p tsconfig.json && node scripts/benchmark.mjs
```

Benchmark (Linux x64, Node 24.22.1, motor en memoria):

```json
{"advance":{"ticks":20000,"executed":20000,"events":20000,"elapsedMs":550.81,
 "ticksPerSecond":36310,"microsecondsPerTick":27.54},
 "checkpoint":{"jobs":10000,"checkpointMs":80.37,"restoreMs":64.25,"stateBytes":1785814}}
```

## 5. Matriz requisito → código → prueba

| Requisito (doc 57 Fase 1) | Código | Prueba |
|---|---|---|
| Reloj persistente UTC/Havana | `clock.ts` | `runtime.test.ts` reloj; `validation.test.ts` DST |
| Sin ejecución prematura | `scheduler.ts` | `no ejecuta antes del tick programado` |
| Orden determinista | `scheduler.ts`, `engine.ts` | `ordena por tick, prioridad y id`; igualdad de hash |
| Sin duplicados entre workers | `postgres.ts`, `scheduler.ts` | `reclama trabajos sin duplicarlos`; `un lease vigente bloquea` |
| Recuperación de lease vencido | `postgres.ts`, `scheduler.ts` | `recupera leases vencidos`; `un lease vencido recupera` |
| Reintentos acotados / dead-letter | `scheduler.ts` | `reintenta con retraso determinista`; `marca dead` |
| Eventos versionados e idempotentes | `events.ts` | `deduplica por clave`; `inserta eventos de forma idempotente` |
| Cadena de hashes verificable | `events.ts` | `encadena hashes y detecta manipulación` |
| Outbox/inbox | `events.ts` | `el inbox aplica una sola vez`; `el outbox deduplica` |
| RNG por subsistema reproducible | `rng.ts`, `engine.ts` | 4 pruebas de RNG + determinismo del motor |
| Checkpoint/restore | `engine.ts` | `restaurar un checkpoint equivale a ejecución continua` |
| Rollback atómico del trabajo | `engine.ts` | `revierte eventos, RNG y outbox`; `un reintento no duplica` |
| Mundo con cero jugadores | `engine.ts` | `el país avanza sin jugadores conectados` |
| Estado íntegro y verificable | `hash.ts`, `engine.ts` | `rechaza un checkpoint manipulado` |

## 6. Decisiones de esta fase (pendientes del registro central)

Se respeta la numeración reservada (NC-074…092) y **no** se renumera nada. Estas
propuestas deben incorporarse al `DECISION_LOG.md` central en la PR de gobierno;
no se ha editado ese archivo aquí para no provocar conflictos entre las dos pilas
de PRs (PR #1 y PR #4/#5).

| ID propuesto | Decisión |
|---|---|
| NC-093 | El núcleo `@nemesis/runtime` se implementa como paquete puro, sin HTTP ni motor gráfico, con dos índices de trabajos y rollback acotado por trabajo. |
| NC-094 | El tiempo de simulación es un tick entero persistido; UTC interno y America/Havana solo de presentación; prohibido `Date.now()` en motores. |
| NC-095 | La idempotencia se ancla en claves por trabajo/evento, no en comparación de payloads; repetir clave devuelve el resultado previo. |
| NC-096 | Los parámetros técnicos RUNTIME-001…004 quedan TEST_ONLY hasta su alta en doc 44. |
| NC-097 | Esta rama parte de la base de código de PR #1 y referencia docs 56/57 de PR #5; no se duplica documentación ni se crea una fusión artificial. |

## 7. Limitaciones declaradas

- PostgreSQL real (17) **no probado**; la verificación SQL usa PGlite (WASM).
- Sin worker transaccional, sin publicación efectiva del outbox, sin caída/restauración real de proceso.
- Envelope de eventos incompleto frente a doc 45 §5.
- Sin CI en la rama (bloqueo NC-079 heredado).
- Cobertura de ramas en `postgres.ts` 63,33 %: caminos de error sin ejercitar.
- Cifras de benchmark de una sola máquina; no son un SLO.

## 8. Siguiente fase (doc 57 Fase 2)

1. `packages/identity`: cuentas, sesiones, RBAC/ABAC y autorización por objeto.
2. `packages/ledger`: doble partida append-only, CUP/NEM/CUP-R separados, reversos,
   conciliación, préstamo = activo por cobrar + depósito en una operación atómica.
3. Envelope de eventos completo (correlation/causation/aggregate) y su migración.
4. Worker durable que conecte `runtime` + PostgreSQL con transacción por trabajo.
5. Pruebas de integración contra PostgreSQL 17 y prueba de caída/restauración.
