# 68 — P1: servicios reales (API Fastify, migraciones y worker durable)

> **HISTORICAL_SNAPSHOT — EVIDENCIA FECHADA.** Las ramas, SHA, PR, migraciones, checks y resultados descritos corresponden al corte de este informe. No son el estado actual ni instrucciones de integración activas. Consulta [CURRENT_STATUS](CURRENT_STATUS.md) y `docs/DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md` antes de actuar.


Estado: implementado y verificado contra PostgreSQL **17.7 y 18.0 reales**.
La corrección P1.1 (atomicidad del migrador, reloj 1:1 y readiness exacta) está
en [69](69_P1_1_CORRECTIONS.md). Este documento no declara nada desplegado.

## 1. Alcance de la fase

P0 dejó el runtime durable (reloj del mundo, scheduler, eventos encadenados,
outbox con lease) y su evidencia reproducible. P1 lo pone en procesos reales:

| Pieza | Archivo | Qué hace de verdad |
| --- | --- | --- |
| Pool y adaptadores | `packages/runtime/src/pg.ts` | Pool `pg`, sondeo de conexión, cadenas redactadas para logs |
| Runner de migraciones | `packages/runtime/src/migrations.ts` | Historial con checksum SHA-256, advisory lock, dry-run sin escrituras |
| CLI de migraciones | `packages/runtime/src/migrate-cli.ts` | Ejecución **explícita** (`npm run migrate`), códigos de salida 0/1/2 |
| API | `services/api/src/{app,env,server}.ts` | `/health` (liveness) y `/ready` (readiness real), apagado ordenado |
| Worker | `services/worker/src/{main,loop,handlers,env}.ts` | Reloj del mundo, trabajos, outbox con lease y transporte cancelable |
| Entorno local | `docker-compose.yml`, `Dockerfile` | postgres → migrate → api/worker, un solo lockfile |
| Laboratorio | `tools/p1-foundation/run.mjs` | 8 pruebas contra PostgreSQL real |

## 2. `/health` frente a `/ready`

- `GET /health` responde 200 con `{status, service, version, uptimeMs}` y **no
  toca la base**. Un reinicio de PostgreSQL no debe reiniciar la API en cascada.
- `GET /ready` comprueba dos cosas: que la conexión del pool responde y que el
  historial de migraciones contiene **todas** las versiones que el despliegue
  espera (`expectedMigrations`). Devuelve 503 con un motivo enumerado:

  | Motivo | Significado |
  | --- | --- |
  | `database_unavailable` | el pool no responde |
  | `migrations_missing` | no existe `schema_migrations` |
  | `migrations_pending` | falta alguna versión esperada |

Nunca devuelve el error interno, el SQL ejecutado ni la cadena de conexión.
El manejador de errores responde `internal_error` con el id de petición y
registra el detalle solo en el servidor.

## 3. Migraciones

- **Explícitas**: no se aplican al arrancar cada réplica. El servicio `migrate`
  de Compose o `npm run migrate` las ejecuta una vez por despliegue.
- **Historial** `schema_migrations` con versión, nombre, checksum SHA-256,
  `applied_at` y `duration_ms`. Si el archivo cambia después de aplicarse, la
  siguiente ejecución **falla** (no reescribe el esquema en silencio).
- **Advisory lock** de sesión (`MIGRATION_LOCK_KEY`): dos migradores
  concurrentes se serializan; el segundo encuentra el trabajo hecho. Probado con
  dos conexiones simultáneas.
- **Coherencia**: versión duplicada, migración aplicada que ya no existe en
  disco o versión nueva anterior a la última aplicada son errores.
- **Dry-run**: informa de lo pendiente y **no escribe nada**, ni siquiera la
  tabla de historial (defecto detectado y corregido por el laboratorio).

Los archivos `db/migrations/0001_runtime_core.sql` y
`0002_outbox_durable_lease.sql` ya existen desde P0; P1 no los modifica.

## 4. Worker

Cada iteración del bucle:

1. `advanceWorldToNow(now)`: calcula el tick que corresponde al **tiempo real
   transcurrido** desde el epoch persistido y lo avanza de forma atómica y
   serializada por fila. El sondeo no avanza el mundo; el retraso se recupera
   en bloques acotados sin deriva. (P1 usaba `advanceTime(1)` por iteración:
   defecto corregido en 69.)
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:f5bc5b9000ea451132e3236e6e767357f98f0fa41c5a0eef1d3f21d1c0b4b4ad -->

2. La candidata del 23/12 reserva el trabajo durable `world.tick` del tick alcanzado y las ventanas económicas cruzadas dentro de la transacción del cursor. La identidad procede del tick original, aunque avance el reloj. Los nuevos ticks admiten tres intentos: reclamar consume uno. No se modifican los límites de filas existentes. Si una clave de un tick vivo tiene evento o mensaje previo, detener el relevo y conciliar con las evidencias históricas. No recrear efectos ni borrar registros. Regresión: `npm run test:pg-p1`.

<!-- /coderabbit-ai-generated:v1 -->
3. `runOnce(now)`: reclama trabajos y los ejecuta dentro de su transacción
   (handler + eventos + outbox son atómicos), con presupuesto por iteración.
4. `drainOutboxLeased`: reclama mensajes con lease, publica fuera de la
   transacción y confirma con el token. Si el lease se pierde durante el envío,
   el transporte se cancela con `AbortSignal` en vez de completar un efecto que
   ya no se puede confirmar.

Un fallo de base de datos se registra y se reintenta con espera; no mata al
proceso. El apagado (`SIGTERM`/`SIGINT`) es cooperativo entre iteraciones, con
tiempo límite y sin dejar transacciones abiertas.

Handlers reales incluidos:

- `audit.echo`: evento versionado + mensaje de outbox con clave de deduplicación.
- `world.tick`: marca el avance del reloj para los consumidores.

## 5. Entorno local

`docker-compose.yml` levanta `postgres:17-alpine`, ejecuta `migrate`, y solo
después arranca `api` y `worker`. La imagen se construye **desde la raíz** con
el lockfile único: los servicios dependen de `@nemesis/runtime`, así que
instalar dentro de cada carpeta dejaría el paquete sin resolver.

Conexión: `DATABASE_URL=postgres://nemesis:nemesis_local@postgres:5432/nemesis_cuba`
es una credencial desechable de desarrollo, documentada en `.env.example`.

## 6. Pruebas ejecutadas (evidencia real)

`tools/p1-foundation/run.mjs` contra PostgreSQL 17.7 (binarios locales,
`fsync=off`, bases desechables creadas y borradas por el laboratorio):

```
RESULTADO: 18 passed, 0 failed, 18 total
```

El laboratorio incluye ahora atomicidad del migrador, reloj 1:1 con
concurrencia, `world.tick` durable y el arranque real de `server.ts`. Detalle
de cada prueba y evidencia PG 17.7/18.0 en [69](69_P1_1_CORRECTIONS.md).

Además: `npm run build`, `npm run typecheck`, `npm run lint`, `npm test`
(pruebas unitarias de API y worker incluidas), `format:check` y `scan-secrets`.

Dos defectos reales aparecieron al ejecutar el laboratorio y se corrigieron:
el dry-run escribía la tabla de historial, y una prueba liberaba el cliente
tarde dejando `pool.end()` esperando (deadlock de la propia prueba).

## 7. Límites declarados

- El laboratorio local corrió con `fsync=off`: no es evidencia de durabilidad
  física, igual que en P0.
- En este entorno no hay Docker: el `Dockerfile` y `docker-compose.yml` los
  valida el job `image` del workflow `p1-foundation.yml` (construcción real y
  ejecución del migrador), no una corrida local.
- El movimiento de jugadores es P2: ver [70](70_P2_AUTHORITATIVE_MOVEMENT.md).
  Sin proveedor de identidad real, la ruta responde 401.
- Nada de esta fase se ha desplegado ni fusionado.
