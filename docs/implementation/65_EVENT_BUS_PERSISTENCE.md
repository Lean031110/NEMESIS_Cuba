# 65 — Persistencia del Event Bus

## Alcance de esta entrega

El Kernel incorpora un contrato asíncrono para las entregas y un adaptador PostgreSQL que reutiliza `SqlClient` y el historial `runtime_events` del runtime. La migración `0003_kernel_event_deliveries.sql` añade metadatos del `KernelEvent` a `runtime_events` y crea registros independientes por `world_id`, `event_id` y `consumer_id`.

La tabla de entregas conserva el estado, los intentos, el propietario del lease, el token de fencing, el vencimiento, el próximo intento, el último error y las fechas de ciclo de vida. `FOR UPDATE SKIP LOCKED` queda reservado para la reclamación concurrente del adaptador SQL. La confirmación y el fallo exigen el token vigente, por lo que una reclamación antigua no puede cerrar una entrega recuperada por otro worker.

## Contrato implementado

`EventDeliveryStore` expone operaciones asíncronas para registrar y recuperar eventos, consultar entregas, reclamar, confirmar, fallar, recuperar leases vencidos y consultar pendientes o historial. `MemoryEventDeliveryStore` permanece como adaptador de pruebas. `PostgresEventDeliveryStore` utiliza exclusivamente tablas del runtime y la nueva tabla de entregas.

El adaptador PostgreSQL exige que el evento ya exista en `runtime_events`. El método `registerEvent` completa sus metadatos de Kernel sobre esa fila. La inserción del evento, el cambio de dominio y el outbox deben ser realizados por el caller dentro de la misma transacción del runtime; esa integración transaccional completa queda para el siguiente incremento.

## Evidencia ejecutada

Las pruebas PGlite ejecutaron las migraciones `0001`, `0002` y `0003` sobre PostgreSQL embebido compatible. Verificaron dos consumidores independientes para un mismo evento, confirmación de uno sin bloquear al otro, expiración de lease, nueva reclamación con token distinto, rechazo del token antiguo y rechazo de eventos inexistentes en el historial canónico. Resultado: **2/2 pruebas PGlite PASS**.

El paquete Kernel también pasó **9/9 pruebas** existentes, incluyendo recuperación local con backoff. El typecheck específico del Kernel y el formato Prettier de los archivos TypeScript pasaron. No se ejecutó Neon porque `DATABASE_URL_TEST` y `DATABASE_URL_TEST_MIGRATIONS` no están disponibles en este entorno.

## Estados

**IMPLEMENTED:** migración aditiva, contrato asíncrono y adaptador PostgreSQL de entregas.

**VERIFIED:** migración y fencing en PGlite; aislamiento por consumidor; expiración y recuperación de leases; compatibilidad local del Kernel.

**NOT TESTED:** Neon `nemesis_cuba_test`, compatibilidad específica PostgreSQL 17, varios procesos externos concurrentes, transacción única dominio-evento-outbox-consumidor, dead-letter administrativa y recuperación tras pérdida real de conexión.

**BLOCKED:** integración Neon en esta ejecución por ausencia de las variables autorizadas de conexión.

## Recomendación única

Integrar `PostgresEventDeliveryStore` con una transacción del runtime que confirme conjuntamente el cambio de dominio, `runtime_events`, `runtime_outbox` y el efecto idempotente del consumidor, y ejecutar después el laboratorio contra `nemesis_cuba_test`.
