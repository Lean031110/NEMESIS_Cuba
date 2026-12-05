# 62 — Evidencia de endurecimiento contra PostgreSQL 17 real

**Misión:** demostrar que el runtime sobrevive a errores, reinicios, concurrencia y pérdida abrupta de procesos sin corromper el mundo.
**Fecha:** 2026-12-05.
**Base probada:** código del HEAD `ef698109866044e97b32db63d71e8b2b23cc1746` (`feature/foundation-phase1-runtime`), reconstruido con `npm run build`.
**Laboratorio:** `tools/runtime-hardening-pg17/` (archivos nuevos; no modifica nada existente).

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
RESULTADO: 27 passed, 0 failed, 27 total
```

| Módulo | Pruebas | Resultado |
|---|---|---|
| A. Instalación | 6 | 6/6 pass |
| B. Persistencia | 3 | 3/3 pass |
| C. Scheduler / leases | 5 | 5/5 pass |
| D. Transacciones | 2 | 2/2 pass |
| E. Idempotencia | 5 | 5/5 pass |
| F. Concurrencia | 2 | 2/2 pass |
| G. Caída SIGKILL | 2 | 2/2 pass |
| H. Outbox / caída del publicador | 2 | 2/2 pass |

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

**Matiz honesto:** el `drainOutbox` actual **no usa lease durable** (no reclama con `SKIP LOCKED`). Por eso, dos publicadores pueden *enviar simultáneamente* el mismo mensaje; la corrección de "una vez" la da el **dedupe del consumidor**, no el publicador. El diseño para cerrar esto está en `docs/planning/OUTBOX_DURABLE_LEASE_DESIGN.md` (`PROPOSED`). No se declara entrega exactamente-una-vez en el publicador.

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
| Integración productiva de leases de outbox | PROPOSED / no implementado |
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
# salida esperada: "RESULTADO: 27 passed, 0 failed, 27 total"
```

No requiere Docker ni root. El cluster se crea en `/tmp` y se destruye al terminar.

## 7. Prueba de durabilidad física (opcional, no ejecutada)

Para validar `fsync=on` (corte de energía real), en `lib/pg.mjs` quitar `-c fsync=off -c full_page_writes=off` del arranque y ejecutar en un host con corte controlado. **No realizado**: este entorno no permite simular pérdida de energía. Se declara BLOCKED.

## 8. Riesgos que continúan pendientes

1. **Outbox sin lease durable** (PROPOSED): doble envío simultáneo posible; mitigado por dedupe de consumidor.
2. **Sin CI** (BLOCKED): las pruebas son locales y reproducibles, no automáticas.
3. **Durabilidad física no probada** (`fsync=off`): no se declara supervivencia a corte de energía.
4. **Envelope incompleto** frente a doc 45 §5.
5. **Sin límites de tamaño de payload/cuotas por mundo.**
6. **Fase 2 bloqueada**: identidad y ledger son diseño; no se implementan hasta aprobar Fase 1.

## 9. Conclusión

El corazón del runtime **supera** las pruebas reales de persistencia, concurrencia, transacciones y caída abrupta (SIGKILL) contra PostgreSQL 17.12: no se observaron eventos/outbox parcialmente confirmados, ni actualizaciones parciales del mundo, ni pérdida de trabajos, ni duplicación de efectos internos confirmados. Queda como deuda principal el lease durable del outbox y la ausencia de CI.
