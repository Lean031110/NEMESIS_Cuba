# 62 — Evidencia de endurecimiento contra PostgreSQL 17 real

> **HISTORICAL_SNAPSHOT — EVIDENCIA FECHADA.** Las ramas, SHA, PR, migraciones, checks y resultados descritos corresponden al corte de este informe. No son el estado actual ni instrucciones de integración activas. Consulta [CURRENT_STATUS](CURRENT_STATUS.md) y `docs/DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md` antes de actuar.


**Misión:** demostrar que el runtime sobrevive a errores, reinicios, concurrencia y pérdida abrupta de procesos sin corromper el mundo.
**Fecha:** 2026-12-05.
**Base probada:** código del HEAD `ef698109866044e97b32db63d71e8b2b23cc1746` (`feature/foundation-phase1-runtime`), reconstruido con `npm run build`.
**Laboratorio:** `tools/runtime-hardening-pg17/` (archivos nuevos; no modifica nada existente).

**Atribución:** el SHA de la entrega 2 es la base desde la que se creó la rama, no el árbol exacto probado. El resultado 36/36 no registra un SHA verificable y se conserva como evidencia de fecha, no como PASS atribuible a un commit.

**Entrega 2 (misma fecha):** rama `hardening/outbox-durable-lease-pg17`, desde `487928cd48862f875edff8948a42a3dfe59677ca`. Añade la migración `0002_outbox_durable_lease.sql`, el lease durable del outbox en `postgres.ts`/`worker.ts` y el módulo `i-outbox-lease`. El laboratorio pasa a **36 pruebas**. Ver §10.

---

## 1. Entorno real

| Dato | Valor |
|---|---|
| Servidor | **PostgreSQL 17.12** (`PostgreSQL 17.12 on x86_64-pc-linux-gnu, compiled by gcc (Ubuntu 7.5.0-3ubuntu1~18.04)`) |
| Cómo se ejecuta | Binarios reales `initdb`/`postgres` de `@embedded-postgres/linux-x64` (paquete `embedded-postgres@17.12.0-beta.19`), sin Docker y sin root |
| Node | v24.22.1 |
| SO | Ubuntu 24.04.5 LTS, sin `sudo` |
| Cliente | `pg@8` |
| Aislamiento | cluster en directorio temporal (`mkdtemp`), puerto aleatorio, base `nemesis`, destuido al terminar |

**Nota de durabilidad:** el laboratorio arranca PostgreSQL con `fsync=off -c full_page_writes=off` para velocidad. Esto **no** afecta la corrección lógica de transacciones, rollback ni bloqueos (los rollback por desconexión funcionan igual), pero un corte de energía del *host* podría perder las últimas confirmaciones. Para una prueba de durabilidad física estricta, arrancar con `fsync=on` (ver §7). No se declara durabilidad ante corte de energía: no se probó.

**Esto no es PGlite.** Es el ejecutable `postgres` de verdad. Las pruebas de PGlite existentes (60) se mantienen separadas y no se mezclan con estos resultados.

## 2. Comandos ejecutados

```bash
# build del runtime probado (mismo código que el HEAD remoto)
cd packages/runtime && npm install && npm run build

# laboratorio PostgreSQL 17 real
cd tools/runtime-hardening-pg17 && npm install && node run.mjs
```

## 3. Resultado global

```
RESULTADO: 36 passed, 0 failed, 36 total
```

| Módulo | Pruebas | Resultado |
|---|---|---|
| A. Instalación | 6 | 6/6 pass |
| B. Persistencia | 4 | 4/4 pass |
| C. Scheduler / leases | 5 | 5/5 pass |
| D. Transacciones | 2 | 2/2 pass |
| E. Idempotencia | 5 | 5/5 pass |
| F. Concurrencia | 2 | 2/2 pass |
| G. Caída SIGKILL | 2 | 2/2 pass |
| H. Outbox / caída del publicador (sin lease) | 2 | 2/2 pass |
| I. Outbox con lease durable | 8 | 8/8 pass |

## 4. Detalle por requisito

### A. Instalación (VERIFIED)
- `SELECT version()` devuelve PostgreSQL 17.12 real.
- Migración `0001_runtime_core.sql` aplicada en base limpia; las 5 tablas existen.
- Reaplicación idempotente sin error.
- Índices `runtime_jobs_live_dedupe_idx`, `runtime_jobs_due_idx` y ≥ 4 FK a `runtime_world` presentes.
- `CHECK attempts <= max_attempts` y la FK de eventos rechazan datos inválidos.

### B. Persistencia / reinicio (VERIFIED)
- Crear mundo, avanzar, guardar checkpoint; nueva conexión restaura estado, versión y `stateHash` idénticos.
- Secuencia de eventos por mundo y encadenado de hashes coherente.
- `RuntimeEngine.restore` reproduce el `stateHash` persistido.

### C. Scheduler (VERIFIED)
- Orden determinista `runAtTick asc, priority desc, id asc`.
- Dos conexiones independientes reclaman 12 trabajos sin repetir ninguno (`SKIP LOCKED`).
- Lease vencido recuperado por otro worker (`attempts` 1→2).
- Dead-letter: lease vencido con intentos agotados → `dead`; pending agotado → `dead`.

### D. Transacciones reales (VERIFIED)
- Handler que falla tras emitir/publicar: **0 eventos, 0 outbox, versión y hash del mundo sin cambio**, trabajo `pending`, `attempts=1`, `runAtTick = runAtTick+attempts`, `lastError` registrado.
- Ejecución correcta: estado+1 versión, 1 evento, 1 outbox, trabajo `done` atómicamente.

### E. Idempotencia (VERIFIED)
- Evento idéntico repetido: inserta 1, el segundo no duplica.
- Misma clave de evento con contenido distinto: `PersistenceError`.
- Outbox idéntico repetido: 1 registro. Misma clave con payload distinto: `PersistenceError`.
- Mismo mensaje en dos mundos: independiente.

### F. Concurrencia (VERIFIED)
- Dos workers (conexiones distintas) en el **mismo mundo**: ambos `executed`, 2 eventos únicos, ambos trabajos `done`, sin conflicto de versión, con retraso controlado en el handler.
- Dos **mundos distintos**: concurren sin bloquearse; secuencias independientes (ambas empiezan en 1).

### G. Caída abrupta SIGKILL (VERIFIED)
- Proceso hijo independiente reclama un trabajo, entra en el handler y es **SIGKILL** dentro de la transacción.
- Resultado observado: **0 eventos, 0 outbox, versión y hash del mundo sin cambio**, trabajo `leased`, `attempts=1`, `lease_owner` y `lease_until_ms` presentes.
- Nuevo worker con lease vencido: recupera y ejecuta; **1 evento, 1 outbox, `done`, `attempts=2`**, versión +1. El efecto se aplica una sola vez.
- Segundo escenario: escrituras parciales directas (evento+outbox) en transacción abierta y SIGKILL antes de `COMMIT` → rollback total (0 filas, mundo intacto).

### H. Outbox: caída del publicador + duplicación (VERIFIED con matiz)
- Publicador hijo "envía" (escribe marcador) y es SIGKILL **antes** de `markOutboxPublished`.
- Resultado: `published_at_ms` sigue `NULL`, `attempts=0`; el mensaje sigue pendiente.
- Nuevo publicador lo reenvía (at-least-once) y lo confirma; un tercer drenaje no lo reenvía.
- Consumidor: `processIncoming(messageId)` dos veces → efecto aplicado **una vez** (inbox dedupe).
- Fallo de transporte: `drainOutbox` incrementa `attempts` y reintenta con éxito en la segunda pasada.

**Matiz honesto:** el `drainOutbox` histórico **no usa lease durable** (no reclama con `SKIP LOCKED`); por eso este módulo conserva ese camino para documentar el límite. Dos publicadores pueden *enviar simultáneamente* el mismo mensaje y la corrección de "una vez" la da el **dedupe del consumidor**, no el publicador. El camino nuevo, `drainOutboxLeased()` (migración `0002`), reclama con lease y token de fencing, pero sigue siendo al-menos-una-vez (§10). No se declara entrega exactamente-una-vez en el publicador.

## 5. Tabla de estados por criterio

| Criterio | Estado |
|---|---|
| Auditoría del HEAD y rama | VERIFIED |
| Laboratorio PostgreSQL 17 independiente | VERIFIED |
| Migración 0001 probada en PostgreSQL real | VERIFIED |
| Scheduler y concurrencia | VERIFIED |
| Transacciones reales (rollback atómico) | VERIFIED |
| Caída abrupta SIGKILL + rollback | VERIFIED |
| Recuperación y replay tras crash | VERIFIED |
| Duplicación de outbox (caída del publicador + dedupe) | VERIFIED (publicador at-least-once) |
| Diseño de leases durables de outbox | PROPOSED |
| Auditoría del plan de identidad | VERIFIED (revisión documental) |
| Auditoría contable del ledger | VERIFIED (revisión documental; errores corregidos) |
| Lease durable de outbox | VERIFIED en PostgreSQL 17.12 local (implementado y probado; no desplegado) |
| Despliegue del lease en un entorno real | BLOCKED (no autorizado; fuera de esta tarea) |
| CI verde | BLOCKED (sin workflow; NC-079) |
| Durabilidad ante corte de energía (`fsync=on`) | BLOCKED (no probado; laboratorio usa `fsync=off`) |
| Recuperación multi-proceso con PostgreSQL en modo durabilidad total | BLOCKED (fuera de alcance de esta misión) |

## 6. Reproducción (máquina compatible)

```bash
# Requisitos: Node ≥ 20 con acceso a npm (descarga binarios PG 17)
cd tools/runtime-hardening-pg17
npm install            # instala pg + embedded-postgres (binarios PG 17)
cd ../../packages/runtime && npm install && npm run build
cd ../../tools/runtime-hardening-pg17 && node run.mjs
# salida esperada: "RESULTADO: 36 passed, 0 failed, 36 total"
```

No requiere Docker ni root. El cluster se crea en `/tmp` y se destruye al terminar.

## 7. Prueba de durabilidad física (opcional, no ejecutada)

Para validar `fsync=on` (corte de energía real), en `lib/pg.mjs` quitar `-c fsync=off -c full_page_writes=off` del arranque y ejecutar en un host con corte controlado. **No realizado**: este entorno no permite simular pérdida de energía. Se declara BLOCKED.

## 8. Riesgos que continúan pendientes

1. **Outbox sin lease en el camino antiguo**: `drainOutbox()` sigue sin lease (compatibilidad). El camino recomendado, `drainOutboxLeased()`, ya reclama con `SKIP LOCKED` + token; la reentrega sigue siendo posible (at-least-once).
2. **Sin CI** (BLOCKED): las pruebas son locales y reproducibles, no automáticas.
3. **Durabilidad física no probada** (`fsync=off`): no se declara supervivencia a corte de energía.
4. **Envelope incompleto** frente a doc 45 §5.
5. **Sin límites de tamaño de payload/cuotas por mundo.**
6. **Fase 2 bloqueada**: identidad y ledger son diseño; no se implementan hasta aprobar Fase 1.

## 9. Conclusión

El corazón del runtime **supera** las pruebas reales de persistencia, concurrencia, transacciones y caída abrupta (SIGKILL) contra PostgreSQL 17.12: no se observaron eventos/outbox parcialmente confirmados, ni actualizaciones parciales del mundo, ni pérdida de trabajos, ni duplicación de efectos internos confirmados. Queda como deuda principal el lease durable del outbox y la ausencia de CI.

## 10. Entrega 2 — lease durable del outbox (implementado y probado)

**Rama:** `hardening/outbox-durable-lease-pg17`, creada desde `487928cd48862f875edff8948a42a3dfe59677ca`.
**Alcance:** migración aditiva `0002`, claim con `FOR UPDATE SKIP LOCKED`, token de fencing por reclamación, renovación, ack condicionado, liberación con backoff, dead-letter y aislamiento por mundo. Diseño actualizado en `docs/planning/OUTBOX_DURABLE_LEASE_DESIGN.md` (ahora `IMPLEMENTED`).

### 10.1 Entorno y comandos

Mismo entorno que §1 (PostgreSQL 17.12 real, Node v24.22.1, Ubuntu 24.04.5, sin Docker ni root):

```bash
cd packages/runtime && npm install && npm run build     # tsc exit 0
npx tsc -p tsconfig.json --noEmit                      # exit 0
npx vitest run                                         # 60/60 pass (PGlite, suite existente)
cd tools/runtime-hardening-pg17 && npm install && node run.mjs
```

El runner aplica `0001` y después `0002` a la base `nemesis`, y crea
`nemesis_migration` vacía para el escenario de migración. El servidor se detiene
en `finally`, también si un módulo falla.

### 10.2 Resultado

```
PostgreSQL 17.12 ... (binarios reales, cluster temporal)
RESULTADO: 36 passed, 0 failed, 36 total
```

| Módulo | Pruebas | Resultado |
|---|---|---|
| A–H (base anterior) | 28 | 28/28 pass |
| I. Outbox con lease durable | 8 | 8/8 pass |
| **Total** | **36** | **36/36 pass** |

### 10.3 Qué demuestra cada prueba nueva

1. **Migración 0002**: se aplica sobre base vacía y como actualización de `0001` con mensajes pendientes; ningún mensaje se pierde ni cambia (`id, topic, payload, dedupe_key, created_at_ms, attempts, published_at_ms` idénticos), defaults `next_attempt_ms = 0` / `max_attempts = 10`, CHECK de coherencia del lease, índices parciales y reaplicación idempotente.
2. **Claim concurrente**: dos publicadores con conexiones independientes reclaman 5 mensajes sin repetir ninguno; `attempts = 1` en cada uno.
3. **Lease vigente / vencido**: con lease vigente (1000–1500 ms) otro publicador no obtiene el mensaje; al vencer en 1500 ms lo obtiene con `attempts = 2`, nuevo owner y nuevo token.
4. **Fencing**: tras una nueva reclamación con el **mismo** `lease_owner` y otro token, el token viejo no renueva, no confirma (`published_at_ms` sigue `NULL`) y la liberación devuelve `lost`. El token vigente sí renueva y confirma.
5. **Fallo de transporte**: `next_attempt_ms = nowMs + base * 2^(attempts-1)` exacto (2000 ms), no se reclama antes, se reintenta con éxito después. Con `max_attempts = 2` el segundo fallo deja el mensaje en dead-letter (`dead_lettered_at_ms`), fuera del claim e inspeccionable.
6. **Caída del publicador con lease**: proceso hijo reclama (token, lease 5000 ms desde 1000 ms), escribe el marcador de envío, señaliza `SENT` y muere con **SIGKILL** antes del ack. Estado: `published_at_ms NULL`, `attempts = 1`, `lease_owner` del proceso muerto y `lease_until_ms = 6000`. Otro publicador lo reclama al vencer y confirma; el consumidor aplica el efecto **una sola vez** (`processIncoming` dos veces → segundo `null`).
7. **Aislamiento, orden y rollback**: el mismo `id`/`dedupe_key` en dos mundos es independiente; el claim respeta `created_at_ms, id`; un ack con token incorrecto no marca nada.
8. **Carrera de publicador lento**: el lease vence mientras el publicador lento publica; otro publicador reclama y confirma. Reporte `{ published: 0, failed: 0, dead: 0, leasesLost: 1 }`, `attempts = 2`, `published_at_ms` del token vigente. Se documenta **al-menos-una-vez**, no exactamente-una-vez.

### 10.4 Correcciones a debilidades de la suite anterior

- `run.mjs`: base `nemesis_migration` separada (la migración ya no se prueba contra un esquema pre-aplicado), `try/finally` para el servidor y sin `waitFor(async () => true)`.
- `b-persistence`: ahora ejecuta un trabajo real que emite dos eventos y verifica la cadena (`previousHash`, `EventLog.verify()`, `headHash`), no una lista vacía.
- `f-concurrency`: se eliminó el bucle ocupado `busy()`; el solapamiento se demuestra con un bloqueo real del servidor (`BEGIN; SELECT … FOR UPDATE; SELECT pg_sleep(0.25); COMMIT`) y se mide la espera del segundo worker (≥ 150 ms observados).
- `h-outbox-crash`: el nombre y el comentario dejan claro que simula el límite de entrega con un marcador de archivo, no un broker real.

### 10.5 Limitaciones de esta entrega

- **No desplegado**: la migración solo se aplicó en el cluster temporal del laboratorio; no se ejecutó en Neon ni en producción.
- **CI**: sigue BLOCKED (NC-079, sin permiso para crear workflows). Las pruebas son locales y reproducibles, no automáticas.
- **Durabilidad física**: el cluster usa `fsync=off`; no se declara supervivencia a corte de energía.
- **Sin broker real**: el envío es un callback/marcador; no hay confirmación de un tercero.
- **Sin heartbeat de renovación**: `renewOutboxLease` existe y está probado, pero `drainOutboxLeased` no renueva durante un envío largo; por diseño, un envío que exceda el lease se solapa (at-least-once).
- **Ningún resultado local equivale a `APPROVED_FOR_RELEASE`.**
