# 58 — Núcleo de ejecución: contrato de módulo y evidencia (doc 57, Fase 1)

**ID:** `RT-01` **Nombre:** Runtime Core (reloj, scheduler, eventos, RNG, checkpoints)
**Versión de módulo:** 0.1.0 **Versión de esquema:** `0001_runtime_core`
**Owner funcional:** Plataforma / Simulación **Criticidad:** Alta (fundacional)
**Estado:** `IMPLEMENTED` + `VERIFIED` en entorno del agente (2026-12-04). **No** fusionado, **no** desplegado.
**Base:** rama creada desde `feature/phase-a-foundation` (PR #1). No toca `main`.

---

## 1. Qué hace y para qué existe

Implementa el sustrato determinista sobre el que se ejecutarán todos los motores
del país (doc 57 §5 Fase 1):

- Reloj persistente por **ticks enteros**, UTC interno y America/Havana solo para presentación.
- **Scheduler durable** con arrendamientos (leases), reintentos acotados y dead-letter.
- **Event queue** append-only, versionada y encadenada por hash.
- **Outbox/inbox** para efectos externos con entrega al-menos-una-vez y efecto único.
- **RNG por streams** con nombre de subsistema y estado serializable.
- **Checkpoints y replay**: mismo estado + semilla ⇒ mismo hash; restaurar equivale a seguir.

### No-alcance de esta fase

- No implementa dominio económico (ledger, inventario, producción, mercados): Fases 2–9.
- No expone HTTP/WebSocket: Fase 13.
- No incluye workers de proceso ni bucle de vida real: el motor es una librería headless.
- No define parámetros económicos ni promueve ninguno a producción.

## 2. Datos que posee y clasificación

| Dato | Dónde | Clasificación |
|---|---|---|
| Estado del mundo (reloj, RNG, trabajos, outbox, claves aplicadas) | `runtime_world.state` (jsonb) + hash | Interno / operativo |
| Eventos de dominio | `runtime_events` (append-only) | Interno; el payload puede ser financiero en fases posteriores |
| Trabajos y leases | `runtime_jobs` | Operativo |
| Outbox / inbox | `runtime_outbox`, `runtime_inbox` | Operativo |
| Semilla del mundo | `runtime_world.seed` | **Sensible**: no se publica al cliente |

No contiene PII en esta fase. Cuando los eventos incluyan datos de jugador, el
filtrado por permisos ocurre antes de notificar (doc 45 §5/§6).

## 3. Contrato público (API interna del paquete)

El paquete `@nemesis/runtime` no es una API HTTP. Su superficie es la siguiente.

### 3.1 Reloj

```ts
createWorldClock({ epochMs?, tickMs? }): WorldClock
advanceClock(clock, ticks): WorldClock
clockToUtcMs(clock): number
formatUtc(clock): string          // ISO sin sufijo
formatHavana(clock): string       // presentación, tz America/Havana
havanaOffsetMinutes(clock): number
```

Invariantes: `tick` y `tickMs` enteros seguros, `tickMs > 0`, sin desbordamiento.
El motor **nunca** llama a `Date.now()`.

### 3.2 Scheduler

```ts
createJob({ id, subsystem, handler, runAtTick, priority?, payload, dedupeKey, maxAttempts? }): ScheduledJob
dueJobs(jobs, tick, nowMs): readonly ScheduledJob[]   // oráculo puro y testeable
claimJob(job, owner, nowMs, leaseMs): ScheduledJob
completeJob(job): ScheduledJob
failJob(job, error): ScheduledJob
```

- Estados: `pending → leased → done | pending (reintento) → dead`.
- Orden: `runAtTick` asc, `priority` desc, `id` asc.
- Un trabajo no se ejecuta antes de `runAtTick`.
- Dos workers no reciben el mismo trabajo: lease + `FOR UPDATE SKIP LOCKED` en PostgreSQL.
- Reintento determinista: `runAtTick + attempts` ticks; sin azar.
- `maxAttempts` agotado ⇒ `dead` (dead-letter), nunca bucle infinito.

### 3.3 Eventos y mensajería

```ts
new EventLog().append(draft): { record, duplicate }
log.load(records) / log.verify() / log.since(sequence)
new Outbox().enqueue({ topic, payload, createdAtMs, dedupeKey })
new Inbox().accept(messageId): boolean
```

Envelope actual: `sequence, id, type, version, producer, subject?, tick, payload,
idempotencyKey, previousHash, hash`. La clave de idempotencia es única; repetirla
devuelve el registro existente y **no** avanza la secuencia.

> Deuda declarada: el envelope de doc 45 §5 pide además `aggregate_id`,
> `aggregate_version`, `correlation_id`, `causation_id` y clasificación. Se
> añadirán en la Fase 2, cuando existan agregados y actores. No se declara
> cumplido ese punto.

### 3.4 Motor

```ts
RuntimeEngine.create({ seed, epochMs?, tickMs?, owner?, leaseMs? })
engine.schedule(input)
engine.advance(ticks, handlers): AdvanceReport
engine.checkpoint(): RuntimeCheckpoint
RuntimeEngine.restore(checkpoint): RuntimeEngine
engine.stateHash(): string
```

`handlers` es un mapa `handler → (job, ctx) => void`; `ctx` ofrece `clock`,
`rng(stream)`, `emit(...)` y `publish(...)`.

Garantías verificadas por prueba:

1. Determinismo: misma versión + estado + semilla ⇒ mismo `stateHash` y mismos hashes de evento.
2. Checkpoint/restore equivalente a ejecución continua (20 ticks vs 10+10).
3. Un reintento no duplica el efecto (evento único, outbox vacío).
4. Fallo del handler revierte eventos, draws de RNG, outbox y clave aplicada.
5. Handler ausente ⇒ `dead` acotado, no bloqueo.
6. Mundo avanza 30 ticks con cero jugadores conectados.

## 4. Persistencia

`db/migrations/0001_runtime_core.sql` (expand-only, idempotente con `IF NOT EXISTS`):

| Tabla | Función | Restricciones clave |
|---|---|---|
| `runtime_world` | estado + versión optimista | `version > 0`, `tick_ms > 0`, `seed <> ''` |
| `runtime_events` | log append-only | `id UNIQUE`, `idempotency_key UNIQUE`, FK al mundo |
| `runtime_jobs` | cola durable | CHECK de estado, lease coherente, **índice único parcial** `(world_id, dedupe_key) WHERE status IN ('pending','leased')` |
| `runtime_outbox` | efectos pendientes | `UNIQUE (world_id, dedupe_key)` |
| `runtime_inbox` | consumo idempotente | PK `message_id` |

`PostgresRuntimeStore` implementa: `loadWorld`, `saveWorld` (optimista),
`appendEvents` (`ON CONFLICT DO NOTHING`), `loadEvents`, `upsertJob`,
`claimNextJob` (`FOR UPDATE SKIP LOCKED` + leases vencidos).

### Concurrencia y atomicidad

- Dos workers no pueden guardar el mismo checkpoint: el segundo recibe
  `OptimisticConcurrencyError` (probado).
- El reclamo de trabajos es atómico; probado que dos reclamos no devuelven el
  mismo id y que un lease vencido se recupera.
- La atomicidad *por trabajo* en PostgreSQL se apoya en que el handler se ejecute
  dentro de la transacción que guarda estado + eventos. **Ese worker transaccional
  aún no existe** (Fase 13/14); el motor en memoria demuestra el rollback, no la
  transacción de base de datos. Se declara como pendiente explícito.

## 5. Permisos

Ninguno público todavía. Regla de diseño fijada: ningún cliente podrá escribir
reloj, trabajos, eventos, semilla ni estado; solo comandos de dominio
autorizados (Fase 2/13). El paquete no acepta entrada de red.

## 6. Rendimiento medido

Entorno: Linux x64, Node v24.22.1, sin PostgreSQL (motor en memoria).

| Medición | Resultado |
|---|---|
| 20.000 ticks con 1 trabajo + evento + outbox por tick | 0,55 s (36.310 ticks/s; 27,54 µs/tick) |
| Checkpoint de 10.000 trabajos | 80,37 ms; estado 1,79 MB |
| Restore del mismo checkpoint | 64,25 ms |
| Estado tras 20.000 ticks | 6,55 MB |

Hallazgo real durante el benchmark: la primera versión era O(N²) (copia del
conjunto de claves aplicadas y ordenación completa por trabajo). Se sustituyó
por índices (dos montículos) y rollback acotado; el coste pasó a lineal. Sin esa
corrección no se podía afirmar nada sobre rendimiento.

## 7. Errores de dominio

`ClockError`, `CanonicalJsonError`, `RngError`, `EventError`, `SchedulerError`,
`RuntimeError`, `PersistenceError`, `OptimisticConcurrencyError`. Todos con
mensaje estable en español y sin filtrar secretos.

## 8. Observabilidad

`engine.metrics` (`executed`, `failed`, `dead`) y `AdvanceReport`
(`startTick`, `endTick`, ejecutados, fallidos, muertos, eventos, `stateHash`).
El `stateHash` es el ancla de auditoría: dos ejecuciones con el mismo hash son
la misma ejecución. No hay logs, trazas ni alertas todavía (Fase 14).

## 9. Parámetros técnicos propuestos (no aprobados)

| ID propuesto | Parámetro | Valor de prueba | Estado |
|---|---|---|---|
| RUNTIME-001 | duración del tick | 60.000 ms | TEST_ONLY |
| RUNTIME-002 | lease de trabajo | 30.000 ms | TEST_ONLY |
| RUNTIME-003 | intentos por trabajo | 3 | TEST_ONLY |
| RUNTIME-004 | backoff de reintento | `runAtTick + attempts` ticks | TEST_ONLY |

No se han insertado en doc 44 para no alterar el registro canónico sin revisión;
deben promoverse allí antes de considerarse vigentes.

## 10. Pruebas y evidencia

Ejecutado en el entorno del agente (2026-12-04), sobre el árbol exacto de esta rama:

```
npx tsc -p tsconfig.json --noEmit      → exit 0
npx vitest run                          → 2 archivos, 42 pruebas, 42 pass, 0 fail
npx vitest run --coverage               → src: 93,79 % líneas · 87,74 % ramas · 92,85 % funciones
```

Desglose relevante: `hash.ts` 100 %, `rng.ts` 98,16 %, `scheduler.ts` 95,76 %,
`events.ts` 93,81 %, `engine.ts` 91,36 %, `postgres.ts` 92,51 % líneas / 63,33 %
ramas (los caminos de error del adaptador no están todos ejercitados).

Cobertura global del paquete (incluye `scripts/benchmark.mjs`): 87,63 % líneas.

Pruebas PostgreSQL: se ejecutan contra **PGlite** (PostgreSQL compilado a WASM),
no contra un servidor `postgres` real: en esta máquina no hay Docker ni permisos
de root para instalar el servidor. Aíslan esquema, constraints, idempotencia de
eventos, concurrencia optimista y reclamo con `SKIP LOCKED`, pero **no** sustituyen
una prueba de integración contra PostgreSQL 17 en CI (pendiente, doc 57 §4).

## 11. Riesgos y deuda abierta

1. **Worker transaccional ausente:** el outbox no se publica ni el estado se
   guarda junto al efecto; llega en Fase 13/14.
2. **Envelope incompleto** frente a doc 45 §5 (correlation/causation/aggregate).
3. **Sin prueba con PostgreSQL 17 real** (solo PGlite).
4. **Sin recuperación de proceso real** (caída del worker, replay desde DB):
   el restore está probado en memoria.
5. **Sin límites de tamaño por payload** ni cuotas por mundo.
6. La rama no tiene CI: el workflow sigue bloqueado por permisos de la
   integración (NC-079, PR #1). Las pruebas son locales y reproducibles con los
   comandos de §10.

## 12. Criterios de aceptación (estado honesto)

| Criterio doc 57 Fase 1 | Estado |
|---|---|
| Reloj persistente UTC / Havana presentación | VERIFIED |
| Scheduler durable sin duplicados ni ejecución prematura | VERIFIED (memoria + SQL) |
| Event queue versionada | VERIFIED (envelope mínimo) |
| Outbox/inbox | VERIFIED en memoria; publicación real pendiente |
| RNG por subsistema reproducible | VERIFIED |
| Snapshots/checkpoints y replay | VERIFIED en memoria |
| Recuperación tras caída real | **NOT TESTED** |
| Misma versión/estado/seed ⇒ mismo hash | VERIFIED |
| Restaurar checkpoint ≡ ejecución continua | VERIFIED |
| Retry/reinicio sin duplicar | VERIFIED en motor; DB pendiente |
