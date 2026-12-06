# 68 — P1: servicios reales (API Fastify, migraciones y worker durable)

Estado: implementado y verificado contra PostgreSQL **17.7 real** en el
laboratorio local; pendiente de la corrida de CI y de la revisión del PR.
Este documento no declara nada desplegado.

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

1. `advanceTime(1)`: avanza y **persiste** el reloj del mundo.
2. `runOnce(now)`: reclama como mucho un trabajo y lo ejecuta dentro de su
   transacción (handler + eventos + outbox son atómicos).
3. `drainOutboxLeased`: reclama mensajes con lease, publica fuera de la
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
▶ migraciones
  ✓ aplica el esquema desde cero y es idempotente
  ✓ dry-run no escribe nada
  ✓ detecta un checksum alterado sin filtrar credenciales
  ✓ dos migradores concurrentes no duplican el historial
▶ api
  ✓ /ready responde 503 migrations_missing en base sin esquema
  ✓ /ready distingue pendientes de listo
▶ worker
  ✓ ejecuta un trabajo, persiste el evento y publica el outbox
  ✓ un proceso nuevo continúa el estado persistido

RESULTADO: 8 passed, 0 failed, 8 total
```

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
- La API todavía no expone rutas de dominio ni movimiento de jugadores: eso es
  P2 (Phaser 4 + autoridad del servidor sobre la posición).
- Nada de esta fase se ha desplegado ni fusionado.
