# 64 — Laboratorio causal del World Kernel

## Objetivo y alcance

Este incremento implementa únicamente un adaptador de laboratorio `TEST_ONLY` para demostrar una cadena causal mínima y reproducible:

`energy → factory → inventory → market → home → indicators → government`

No representa estados de producción, tarifas, inventario real, política pública ni datos de Cuba. No añade otro reloj, scheduler, broker, outbox o inbox. Usa el `EventBus` del Kernel y conserva la autoridad futura del runtime existente.

## Implementado

- `runTestOnlyCausalScenario()` registra schemas versionados y publica siete eventos encadenados.
- Cada evento conserva `correlationId` y referencia el `eventId` causal anterior mediante `causationId`.
- La demostración produce un estado determinista: producción reducida, stock 1, precio de laboratorio 12, confort 80, un apagón territorial contado y respuesta gubernamental abierta.
- `TestOnlyConsumerQueue` modela una cola acotada para probar saturación, consumidor caído y recuperación sin presentarla como infraestructura de producción.

## Verificado

- Typecheck de `@nemesis/kernel`: PASS.
- Pruebas de `@nemesis/kernel`: **8/8 PASS**.
- La prueba causal verifica el orden exacto de los siete dominios y todos los enlaces causales.
- La prueba de evento inválido confirma rechazo por schema.
- La prueba de consumidor caído confirma que no se marca entrega cuando el handler falla.
- La prueba de cola acotada confirma saturación, caída, recuperación y drenaje.
- La prueba heredada del orquestador confirma reanudación tras operación parcial.

El Event Bus también separa ahora el historial inmutable del recibo de entrega por consumidor. Un consumidor fallido queda en `FAILED`, puede reintentarse al republicar el mismo evento y no impide que otros consumidores reciban y queden en `PROCESSED`. El contrato asíncrono y el adaptador PostgreSQL durable están documentados en [65 — Persistencia del Event Bus](65_EVENT_BUS_PERSISTENCE.md).

## No probado en este incremento

- Persistencia PostgreSQL específica del registro de módulos y workflows.
- Integración automática del laboratorio causal con el adaptador PostgreSQL durable.
- Transacción única entre publicación del Event Bus y el outbox durable de `@nemesis/runtime`.
- Pruebas multiinstancia, fencing real, benchmark, carga sostenida y CI remota.
- Semántica de reintentos y dead-letter persistente para consumidores fallidos.

## Riesgos y límites

La función causal de este documento mantiene un escenario en memoria. La persistencia durable del Event Bus se verifica por separado en PGlite y no sustituye todavía la integración transaccional con el outbox/inbox. La cola acotada es un adaptador pedagógico del laboratorio y los valores numéricos están fuera de producción.

## Criterio de aceptación

- **IMPLEMENTED:** adaptador causal TEST_ONLY, estados de entrega por consumidor y reintentos locales.
- **VERIFIED:** nueve pruebas del paquete Kernel y typecheck del paquete.
- **NOT TESTED:** integración causal completa sobre PostgreSQL, integración transaccional completa y rendimiento.
- **BLOCKED:** Neon está bloqueado en esta ejecución por ausencia de las variables autorizadas de conexión.

## Recomendación única

Implementar el adapter persistente de registry/workflows sobre PostgreSQL y el outbox/inbox ya existente, empezando por expand/contract y pruebas de reinicio, sin iniciar todavía microsistemas productivos.
