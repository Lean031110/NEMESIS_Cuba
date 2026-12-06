# Laboratorio de endurecimiento del runtime — PostgreSQL 17 y 18 reales

Pruebas reproducibles del núcleo de ejecución (`@nemesis/runtime`) contra
**PostgreSQL real** (17 o 18), sin PGlite y sin privilegios de root.

## Qué prueba

| Módulo | Cobertura |
|---|---|
| `a-installation` | versión real (17/18, según `NEMESIS_PG_MAJOR`), migración `0001`, idempotencia, índices, FKs, constraints |
| `b-persistence` | checkpoint, reinicio de proceso, restauración, hashes y secuencias |
| `c-scheduler` | orden determinista, `SKIP LOCKED` entre conexiones, leases vencidos, dead-letter, intentos |
| `d-transactions` | rollback atómico de estado+eventos+outbox; confirmación atómica |
| `e-idempotency` | eventos/outbox duplicados idénticos, contenido distinto, aislamiento entre mundos |
| `f-concurrency` | dos workers en el mismo mundo serializados por un bloqueo real de PostgreSQL (`FOR UPDATE` + `pg_sleep`); mundos distintos en paralelo |
| `g-crash` | **SIGKILL** dentro de la transacción → rollback total, lease persistente, replay |
| `h-outbox-crash` | publicador **sin lease**: caída tras enviar y antes de confirmar; reentrega at-least-once + dedupe del consumidor (simulación de límite de entrega, no broker real) |
| `i-outbox-lease` | **lease durable** (13 pruebas): migración 0002, contención real, vencimiento con el mismo token, fencing, validación, backoff, dead-letter, caída antes del ack, heartbeat, pérdida de lease, fallo de BD en heartbeat, aislamiento y carrera de publicador lento |

Total actual: **41 pruebas**.

## Requisitos

- Node ≥ 20 con acceso a npm.
- **No** requiere Docker, Podman ni root para el modo local.

En modo local, los binarios de PostgreSQL los descarga el paquete
`embedded-postgres` (`@embedded-postgres/linux-x64`, PG 17) y se ejecutan como
usuario normal. Con `PGBIN=/ruta/a/postgres/bin` se puede usar cualquier otra
instalación (por ejemplo PostgreSQL 18).

## Ejecución local

```bash
# 1. compilar el runtime que se va a probar
cd ../../packages/runtime
npm install
npm run build

# 2. ejecutar el laboratorio
cd ../../tools/runtime-hardening-pg17
npm install
node run.mjs
```

Salida esperada (el parche exacto depende del binario):

```
PostgreSQL: PostgreSQL 17.7 ...
Origen del servidor: embedded
fsync: off
RESULTADO: 41 passed, 0 failed, 41 total
```

Para PostgreSQL 18 con binarios locales:

```bash
PGBIN=/opt/pg18/bin NEMESIS_PG_MAJOR=18 node run.mjs
```

## Modo CI / servidor externo

`NEMESIS_TEST_PG_URL` apunta a un PostgreSQL ya arrancado (el servicio
`postgres:17`/`postgres:18` de GitHub Actions). El laboratorio **recrea** las
bases `nemesis` y `nemesis_migration`, y las borra al terminar. Son bases
desechables: **nunca** apuntar a Neon ni a producción.

```bash
NEMESIS_TEST_PG_URL=postgres://postgres:ci_local_only@127.0.0.1:5432/postgres \
NEMESIS_PG_MAJOR=18 \
NEMESIS_EVIDENCE_FILE=evidence-pg18.json \
node run.mjs
```

## Variables

| Variable | Efecto |
|---|---|
| `PGBIN` | directorio `bin` de PostgreSQL para el modo local |
| `NEMESIS_TEST_PG_URL` | servidor externo (modo CI); tiene prioridad |
| `NEMESIS_PG_MAJOR` | versión mayor esperada (`17`/`18`); la prueba A falla si no coincide |
| `NEMESIS_PG_FSYNC` | `on` activa `fsync` y `full_page_writes` en el modo local |
| `NEMESIS_EVIDENCE_FILE` | ruta del JSON de evidencia (por defecto `./evidence-local.json`) |

## Estructura

```
lib/pg.mjs               arranque/parada del servidor real, modo externo y adaptador SqlClient
lib/harness.mjs          micro-harness de pruebas
lib/harness-imports.mjs  reexporta helpers + runtime compilado
lib/child.mjs            spawn/SIGKILL de procesos hijo de caída
tests/*.test.mjs         módulos de prueba (A–I)
workers/crash-worker.mjs procesos que se matan a mitad de transacción (incluye
                         publisher_lease_crash: reclama con lease, envía y
                         muere antes del ack)
run.mjs                  orquestador: arranca PG, aplica migraciones, corre módulos, reporta
```

La limpieza se garantiza aunque falle `initdb`, `pg_ctl` o la conexión inicial:
el directorio temporal y el proceso se eliminan dentro de `startPostgres()`.

## Notas de honestidad

- El servidor local se arranca con `fsync=off` por velocidad (configurable con
  `NEMESIS_PG_FSYNC=on`). Esto no cambia el comportamiento lógico de
  transacciones, rollback ni bloqueos, pero **no** demuestra durabilidad ante
  corte de energía del host.
- `drainOutboxLeased` usa lease durable con token de fencing, heartbeat y
  `SKIP LOCKED` (migración `0002`). `drainOutbox` se conserva sin lease para
  comparar el comportamiento anterior en el módulo H.
- Los leases **no** garantizan entrega exactamente-una-vez: un envío más lento
  que el lease sin heartbeat, o una caída entre el envío y el ack, produce
  reentrega. El efecto único lo da el inbox del consumidor.
- El "envío" es un callback/marcador de archivo: **no** hay broker real.
- El fallo de base de datos durante el heartbeat se simula en el límite del
  cliente SQL (una consulta de renovación que lanza), no cortando la red.
