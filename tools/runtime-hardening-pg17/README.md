# Laboratorio de endurecimiento del runtime — PostgreSQL 17 real

Pruebas reproducibles del núcleo de ejecución (`@nemesis/runtime`) contra
**PostgreSQL 17 real**, sin PGlite, sin Docker y sin privilegios de root.

No modifica archivos existentes del repositorio: es un directorio aislado con
sus propias dependencias.

## Qué prueba

| Módulo | Cobertura |
|---|---|
| `a-installation` | versión real PG17, migración `0001`, idempotencia, índices, FKs, constraints |
| `b-persistence` | checkpoint, reinicio de proceso, restauración, hashes y secuencias |
| `c-scheduler` | orden determinista, `SKIP LOCKED` entre conexiones, leases vencidos, dead-letter, intentos |
| `d-transactions` | rollback atómico de estado+eventos+outbox; confirmación atómica |
| `e-idempotency` | eventos/outbox duplicados idénticos, contenido distinto, aislamiento entre mundos |
| `f-concurrency` | dos workers en el mismo mundo serializados por un bloqueo real de PostgreSQL (`FOR UPDATE` + `pg_sleep`); mundos distintos en paralelo |
| `g-crash` | **SIGKILL** dentro de la transacción → rollback total, lease persistente, replay |
| `h-outbox-crash` | publicador **sin lease**: caída tras enviar y antes de confirmar; reentrega at-least-once + dedupe del consumidor (simulación de límite de entrega, no broker real) |
| `i-outbox-lease` | **lease durable**: migración 0002, claim concurrente `SKIP LOCKED`, vencimiento, fencing por token, backoff, dead-letter, caída antes del ack, aislamiento y carrera de publicador lento |

## Requisitos

- Node ≥ 20 con acceso a npm.
- **No** requiere Docker, Podman ni root.

Los binarios de PostgreSQL 17 los descarga el paquete `embedded-postgres`
(`@embedded-postgres/linux-x64`) y se ejecutan como usuario normal.

## Ejecución

```bash
# 1. compilar el runtime que se va a probar (código del HEAD remoto)
cd ../../packages/runtime
npm install
npm run build

# 2. ejecutar el laboratorio
cd ../../tools/runtime-hardening-pg17
npm install
node run.mjs
```

Salida esperada:

```
PostgreSQL: PostgreSQL 17.12 ...
RESULTADO: 36 passed, 0 failed, 36 total
```

El cluster se crea en un directorio temporal (`/tmp/nemesis-pg17-*`), en un
puerto aleatorio, y se destruye al terminar (`try/finally`, también si un
módulo falla). El runner aplica `0001` y `0002` a la base `nemesis` y crea
`nemesis_migration` **vacía** para probar la migración desde cero y como
actualización de `0001`.

## Estructura

```
lib/pg.mjs            arranque/parada del servidor PostgreSQL 17 real + adaptador SqlClient
lib/harness.mjs       micro-harness de pruebas
lib/harness-imports.mjs  reexporta helpers + runtime compilado
lib/child.mjs         spawn/SIGKILL de procesos hijo de caída
tests/*.test.mjs      módulos de prueba (A–I)
workers/crash-worker.mjs  procesos que se matan a mitad de transacción (incluye
                          publisher_lease_crash: reclama con lease, envía y
                          muere antes del ack)
run.mjs               orquestador: arranca PG, aplica esquema, corre módulos, reporta
```

## Notas de honestidad

- El servidor se arranca con `fsync=off` por velocidad. Esto no cambia el
  comportamiento lógico de transacciones, rollback ni bloqueos, pero **no**
  demuestra durabilidad ante corte de energía del host. Para eso, arrancar con
  `fsync=on` (quitar las opciones en `lib/pg.mjs`) en un host con corte controlado.
- `drainOutboxLeased` usa lease durable con token de fencing y `SKIP LOCKED`
  (migración `0002`). `drainOutbox` se conserva sin lease para comparar el
  comportamiento anterior en el módulo H.
- Los leases **no** garantizan entrega exactamente-una-vez: un envío más lento
  que el lease, o una caída entre el envío y el ack, produce reentrega. El
  efecto único lo da el inbox del consumidor.
- El "envío" es un callback/marcador de archivo: **no** hay broker real.
- Este laboratorio **no** sustituye a la CI: es ejecución local reproducible.

## Alternativa con Docker (opcional)

Si se prefiere un contenedor, cualquier imagen `postgres:17` sirve; basta apuntar
`pg` al host/puerto del contenedor. El laboratorio no lo requiere y no modifica
`docker-compose.yml` ni configuraciones existentes.
