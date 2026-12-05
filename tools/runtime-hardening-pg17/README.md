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
| `f-concurrency` | dos workers en el mismo mundo y en mundos distintos, con retraso controlado |
| `g-crash` | **SIGKILL** dentro de la transacción → rollback total, lease persistente, replay |
| `h-outbox-crash` | caída del publicador tras enviar y antes de confirmar; reentrega at-least-once + dedupe del consumidor |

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
RESULTADO: 27 passed, 0 failed, 27 total
```

El cluster se crea en un directorio temporal (`/tmp/nemesis-pg17-*`), en un
puerto aleatorio, y se destruye al terminar.

## Estructura

```
lib/pg.mjs            arranque/parada del servidor PostgreSQL 17 real + adaptador SqlClient
lib/harness.mjs       micro-harness de pruebas
lib/harness-imports.mjs  reexporta helpers + runtime compilado
lib/child.mjs         spawn/SIGKILL de procesos hijo de caída
tests/*.test.mjs      módulos de prueba (A–H)
workers/crash-worker.mjs  procesos que se matan a mitad de transacción
run.mjs               orquestador: arranca PG, aplica esquema, corre módulos, reporta
```

## Notas de honestidad

- El servidor se arranca con `fsync=off` por velocidad. Esto no cambia el
  comportamiento lógico de transacciones, rollback ni bloqueos, pero **no**
  demuestra durabilidad ante corte de energía del host. Para eso, arrancar con
  `fsync=on` (quitar las opciones en `lib/pg.mjs`) en un host con corte controlado.
- El `drainOutbox` actual **no** usa lease durable. La entrega es al menos una vez
  y la unicidad del efecto la garantiza el dedupe del consumidor (inbox). El
  diseño para leases durables está en
  `docs/planning/OUTBOX_DURABLE_LEASE_DESIGN.md` (`PROPOSED`).
- Este laboratorio **no** sustituye a la CI: es ejecución local reproducible.

## Alternativa con Docker (opcional)

Si se prefiere un contenedor, cualquier imagen `postgres:17` sirve; basta apuntar
`pg` al host/puerto del contenedor. El laboratorio no lo requiere y no modifica
`docker-compose.yml` ni configuraciones existentes.
