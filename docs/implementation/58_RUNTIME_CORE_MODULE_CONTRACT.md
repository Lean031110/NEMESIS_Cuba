# 58 — Núcleo de ejecución: contrato de módulo y evidencia (doc 57, Fase 1)

**ID:** `RT-01` **Nombre:** Runtime Core (reloj, scheduler, eventos, RNG, checkpoints)
**Versión de módulo:** 0.1.0 **Versión de esquema:** `0001_runtime_core`
**Owner funcional:** Plataforma / Simulación **Criticidad:** Alta (fundacional)
**Estado:** `IMPLEMENTED` + verificado en memoria y PGlite (2026-12-05). PostgreSQL 17 real pendiente. No fusionado, no desplegado.
**Base:** rama `feature/foundation-phase1-runtime` (PR #6, draft). No toca `main`.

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
- **Worker transaccional durable** (`DurableWorker`): ejecuta un trabajo por transacción, persiste estado+eventos+outbox+cierra el trabajo de forma atómica, serializa workers del mismo mundo mediante bloqueo de fila.

### No-alcance de esta fase

- No implementa dominio económico (ledger, inventario, producción, mercados): Fases 2–9.
- No expone HTTP/WebSocket: Fase 13.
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
- **Intento consumido al reclamar**: `claimJob` incrementa `attempts`; `completeJob`/`failJob` no lo incrementan. Una muerte del proceso cuenta como intento.

### 3.3 Eventos y mensajería

```ts
new EventLog().append(draft): { record, duplicate }
log.load(records) / log.verify() / log.since(sequence)
new Outbox().enqueue({ topic, payload, createdAtMs, dedupeKey })
new Inbox().accept(messageId): boolean
```

Envelope actual: `sequence, id, type, version, producer, subject?, tick, payload,
idempotencyKey, previousHash, hash`. La clave de idempotencia es única; repetirla
devuelve el registro existente y **no** avanza la secuencia. Reutilizarla con
contenido distinto (tipo, versión, productor, subject, tick, payload, previousHash,
hash o id) produce error.

> Deuda declarada: el envelope de doc 45 §5 pide además `aggregate_id`,
> `aggregate_version`, `correlation_id`, `causation_id` y clasificación. Se
> añadirán en la Fase 2, cuando existan agregados y actores. No se declara
> cumplido ese punto.

### 3.4 Motor

```ts
RuntimeEngine.create({ seed, epochMs?, tickMs?, owner?, leaseMs?, worldId? })
engine.schedule(input)
engine.advance(ticks, handlers): AdvanceReport
engine.advanceTime(ticks): void
engine.runJob(job, handlers): { events, outbox, state, stateHash }
engine.checkpoint(): RuntimeCheckpoint
RuntimeEngine.restore(checkpoint): RuntimeEngine
engine.stateHash(): string
engine.persistedState(): PersistedRuntimeState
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

### 3.5 Worker durable

```ts
new DurableWorker({ store, worldId, owner, handlers, leaseMs? })
worker.ensureWorld(seed, epochMs?, tickMs?)
worker.loadEngine(): { engine, version }
worker.advanceTime(ticks): Promise<number>
worker.runOnce(nowMs): Promise<RunOutcome>   // 'idle' | 'executed' | 'failed' | 'dead'
worker.drainOutbox(nowMs, publish): Promise<{ published, failed }>
worker.processIncoming(messageId, apply): Promise<T | null>
worker.persistedState(): Promise<PersistedRuntimeState | null>
```

- `runOnce` reclama un trabajo, lo ejecuta dentro de una transacción que guarda estado + eventos + outbox + cierra el trabajo. Si falla, revierte todo excepto el registro de fallo del trabajo.
- Serializa workers del mismo mundo mediante bloqueo de fila (`FOR UPDATE` sobre `runtime_world`).
- `processIncoming` es transaccional: si `apply` falla, la fila del inbox se revierte.

## 4. Persistencia

`db/migrations/0001_runtime_core.sql` (expand-only, idempotente con `IF NOT EXISTS`):

| Tabla | Función | Restricciones clave |
|---|---|---|
| `runtime_world` | estado + versión optimista | `version > 0`, `tick_ms > 0`, `seed <> ''` |
| `runtime_events` | log append-only | `id UNIQUE`, `idempotency_key UNIQUE`, FK al mundo |
| `runtime_jobs` | cola durable | CHECK de estado, lease coherente, **índice único parcial** `(world_id, dedupe_key) WHERE status IN ('pending','leased')` |
| `runtime_outbox` | efectos pendientes | `UNIQUE (world_id, dedupe_key)` |
| `runtime_inbox` | consumo idempotente | PK `message_id` |

`PostgresRuntimeStore` implementa: `loadWorld`, `loadWorldForUpdate`, `saveWorld` (optimista),
`appendEvents` (verifica idempotencia por contenido), `loadEvents`, `upsertJob` (campos inmutables verificados),
`claimNextJob` (`FOR UPDATE SKIP LOCKED` + leases vencidos + dead-letter solo con lease vencido),
`finishJob`/`deferJob` (verifican propiedad del lease), `appendOutbox` (verifica contenido en conflicto),
`loadOutbox`, `markOutboxPublished`, `failOutbox`, `recordInbox`, `hasInbox`, `transaction`.

### Concurrencia y atomicidad

- Dos workers del mismo mundo se serializan mediante bloqueo de fila sobre `runtime_world`: ambos trabajos terminan correctamente sin conflicto de versión.
- Dos workers concurrentes nunca reciben el mismo trabajo: `SKIP LOCKED`.
- Un trabajo `leased` con lease válido nunca se marca `dead` por una llamada de otro worker.
- Un lease vencido con intentos agotados pasa a `dead`.
- El cierre/reprogramación de un trabajo requiere ser el dueño legítimo del lease (protección contra workers obsoletos).

### Idempotencia y consistencia

- Eventos: clave repetida solo es legítima si todos los campos coinciden (incluyendo tick, id, hash, previousHash).
- Outbox: clave repetida solo es legítima si topic y payload coinciden.
- Trabajos: `upsertJob` rechaza reutilizar un id para describir otra operación (campos inmutables: subsystem, handler, dedupe_key).
- Misma clave en mundos distintos son operaciones distintas (identificadores distintos).

## 5. Permisos

Ninguno público todavía. Regla de diseño fijada: ningún cliente podrá escribir
reloj, trabajos, eventos, semilla ni estado; solo comandos de dominio
autorizados (Fase 2/13). El paquete no acepta entrada de red.

## 6. Rendimiento medido

Entorno: Linux x64, Node v22, sin PostgreSQL (motor en memoria).

Complejidad documentada: las operaciones de los montículos (inserción y extracción)
son **O(N log N)** en el escenario de N trabajos, no O(N). El rollback toca solo
lo que el trabajo modificó.

| Medición | Resultado |
|---|---|
| 20.000 ticks con 1 trabajo + evento + outbox por tick | 821 ms (24.358 ticks/s; 41,05 µs/tick) |
| 50.000 trabajos pendientes (cola grande) | 996 ms (19,92 µs/trabajo) |
| 8 streams RNG independientes, 5.000 ticks | 163 ms (245.459 draws/s) |
| 2.000 trabajos con reintentos (2 fallos c/u) | 187 ms |
| Checkpoint de 10.000 trabajos | 146,56 ms; estado 1,77 MB |
| Restore del mismo checkpoint | 107,41 ms |
| Determinismo (500 ticks, misma semilla) | hash idéntico entre ejecuciones |

No es un SLO de producción: medición de una máquina concreta, reproducible con
`npm run build && node scripts/benchmark.mjs`.

## 7. Errores de dominio

`ClockError`, `CanonicalJsonError`, `RngError`, `EventError`, `SchedulerError`,
`RuntimeError`, `PersistenceError`, `OptimisticConcurrencyError`,
`JobExecutionError`. Todos con mensaje estable en español y sin filtrar secretos.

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

Ejecutado en el entorno del agente (2026-12-05), sobre el árbol exacto de la rama:

```
npx tsc -p tsconfig.json --noEmit      → exit 0
npx vitest run                          → 4 archivos, 60 pruebas, 60 pass, 0 fail
npx vitest run --coverage               → (recalcular sobre este árbol)
node scripts/benchmark.mjs              → exit 0, resultados en §6
```

Desglose: `engine.ts` 27 pruebas, `validation.test.ts` 15, `durability.test.ts` 11,
`failure-paths.test.ts` 7. Cobertura de líneas/ramas/funciones sobre `src`:
recalcular con `--coverage` sobre este árbol (no se declara un valor sin medir).

Pruebas PostgreSQL: se ejecutan contra **PGlite** (PostgreSQL compilado a WASM),
no contra un servidor `postgres` real: en esta máquina no hay Docker ni permisos
de root para instalar el servidor. Aíslan esquema, constraints, idempotencia de
eventos, concurrencia optimista y reclamo con `SKIP LOCKED`, pero **no** sustituyen
una prueba de integración contra PostgreSQL 17 en CI (pendiente, doc 57 §4).

**Recuperación de proceso real**: probada en memoria (checkpoint/restore) y con
PGlite (reclamo de lease vencido, reintento tras reinicio del worker). No se ha
simulado una caída real del proceso (kill -9) seguida de replay desde DB.

## 11. Riesgos y deuda abierta

1. **Sin prueba con PostgreSQL 17 real** (solo PGlite).
2. **Sin recuperación de proceso real** (caída del worker, replay desde DB): el restore está probado en memoria y con PGlite.
3. **Sin CI** en la rama (NC-079: la integración no puede crear workflows). Las pruebas son locales y reproducibles.
4. **Envelope incompleto** frente a doc 45 §5 (correlation/causation/aggregate).
5. **Sin límites de tamaño por payload** ni cuotas por mundo.
6. Outbox es al-menos-una-vez; el consumidor debe deduplicar usando la identidad estable del mensaje (`out_<hash>`). El publicador no usa lease durable; si dos procesos drenan simultáneamente, el mismo mensaje puede publicarse dos veces (el consumidor deduplica vía inbox).

## 12. Criterios de aceptación (estado honesto)

| Criterio doc 57 Fase 1 | Estado |
|---|---|
| Reloj persistente UTC / Havana presentación | VERIFIED (memoria) |
| Scheduler durable sin duplicados ni ejecución prematura | VERIFIED (memoria + PGlite) |
| Event queue versionada | VERIFIED (envelope mínimo) |
| Outbox/inbox | VERIFIED en memoria + PGlite; publicación al-menos-una-vez |
| RNG por subsistema reproducible | VERIFIED (memoria) |
| Snapshots/checkpoints y replay | VERIFIED (memoria) |
| Worker transaccional durable | VERIFIED (PGlite) |
| Concurrencia entre workers del mismo mundo | VERIFIED (PGlite) |
| Protección contra workers obsoletos | VERIFIED (PGlite) |
| Recuperación tras caída real | NOT TESTED (solo memoria + PGlite) |
| Misma versión/estado/seed ⇒ mismo hash | VERIFIED |
| Restaurar checkpoint ≡ ejecución continua | VERIFIED |
| Retry/reinicio sin duplicar | VERIFIED (memoria + PGlite) |
| PostgreSQL 17 real | NOT TESTED (solo PGlite) |
| CI verde | NOT TESTED (sin workflow) |
