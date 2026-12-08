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

El Event Bus también separa ahora el historial inmutable del recibo de entrega por consumidor. Un consumidor fallido queda en `FAILED`, puede reintentarse al republicar el mismo evento y no impide que otros consumidores reciban y queden en `PROCESSED`. El almacenamiento de entregas usa una interfaz sustituible; esta entrega todavía utiliza el adaptador en memoria.

## No probado en este incremento

- Persistencia PostgreSQL específica del registro de módulos y workflows.
- Transacción única entre publicación del Event Bus y el outbox durable de `@nemesis/runtime`.
- Pruebas multiinstancia, fencing real, benchmark, carga sostenida y CI remota.
- Semántica de reintentos y dead-letter persistente para consumidores fallidos.

## Riesgos y límites

El Event Bus actual mantiene historial y deduplicación en memoria; no debe interpretarse como garantía de durabilidad. La cola acotada es un adaptador pedagógico del laboratorio y no sustituye el outbox/inbox PostgreSQL. Los valores numéricos del escenario son marcadores de prueba y están explícitamente fuera de producción.

## Criterio de aceptación

- **IMPLEMENTED:** adaptador causal TEST_ONLY, estados de entrega por consumidor y reintentos locales.
- **VERIFIED:** nueve pruebas del paquete Kernel y typecheck del paquete.
- **NOT TESTED:** durabilidad PostgreSQL específica, integración transaccional completa y rendimiento.
- **BLOCKED:** ninguno para este incremento; la persistencia durable queda como siguiente microtarea.

## Recomendación única

Implementar el adapter persistente de registry/workflows sobre PostgreSQL y el outbox/inbox ya existente, empezando por expand/contract y pruebas de reinicio, sin iniciar todavía microsistemas productivos.
