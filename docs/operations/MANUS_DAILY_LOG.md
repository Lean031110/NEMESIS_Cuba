# Diario operativo de NÉMESIS CUBA

## 2026-12-07 — Auditoría e inicio del NÉMESIS WORLD KERNEL

Se inspeccionaron `AGENT_GUIDE.md`, `MASTER_PROMPT.md`, los documentos 03, 32, 45 y 44, el roadmap, la checklist, el índice documental, las decisiones, paquetes, servicios, migraciones, apps, ramas y PRs. El documento 57 no está presente como archivo numerado en esta base; la misión adjunta y los documentos 58–62 contienen su evidencia operativa verificable.

Se creó `feature/world-kernel-foundation` desde `hardening/outbox-durable-lease-pg17`, reutilizando `@nemesis/runtime`, las migraciones 0001/0002 y el outbox con fencing. Las PR existentes y `main` no fueron modificadas.

El paquete nuevo `@nemesis/kernel` implementa el primer incremento: Module Registry, Event Bus versionado y causal, Command/Query Bus, World Orchestrator con store y reanudación, Time Coordinator sobre el reloj existente y Health Manager.

Typecheck, pruebas y build de todos los workspaces pasaron. Resultado: 97 pruebas PASS en el monorepo, incluidas 5 del Kernel y 60 del runtime; todas las aplicaciones, servicios y paquetes compilaron.

**Siguiente recomendación única:** implementar el laboratorio causal `TEST_ONLY` energía→fábrica→inventario→mercado→hogar→indicadores→gobierno, con persistencia/reanudación y pruebas de fallos, antes de iniciar microsistemas de producción.

## 2026-12-07 — Laboratorio causal TEST_ONLY

Se añadió `packages/kernel/src/causalLab.ts`, un adaptador determinista que reutiliza el Event Bus versionado y encadena los siete dominios sin crear otro reloj, scheduler, broker, outbox o inbox. También se añadió una cola acotada únicamente para demostrar saturación, caída y recuperación de un consumidor.

La validación del paquete Kernel quedó en 8/8 pruebas PASS y typecheck PASS. La evidencia está en `docs/implementation/64_WORLD_KERNEL_CAUSAL_LAB.md`. La persistencia PostgreSQL específica, el enlace transaccional con outbox y los reintentos durables permanecen NOT TESTED.

**Siguiente recomendación única:** implementar persistencia/reanudación del registry y workflows sobre PostgreSQL y el outbox/inbox existentes, empezando por pruebas de reinicio.

## 2026-12-07 — Corrección de entregas del Event Bus

Se corrigió el defecto por el que un evento ya presente en el historial no podía reintentarse después de fallar un consumidor. El Kernel conserva ahora el hecho y registra estados independientes por consumidor (`PENDING`, `CLAIMED`, `PROCESSED`, `FAILED`, `DEAD_LETTER`); una entrega fallida puede recuperarse sin bloquear a los demás consumidores. La interfaz de almacenamiento queda preparada para PostgreSQL, pero esta microtarea sigue usando memoria.

La validación del paquete Kernel quedó en 9/9 pruebas PASS y typecheck PASS. Estados: IMPLEMENTED/VERIFIED localmente; persistencia durable de entregas, deduplicación PostgreSQL, dead-letter persistente y transacción con outbox permanecen NOT TESTED.

**Siguiente recomendación única:** añadir la migración PostgreSQL aditiva y el adaptador durable de entregas por mundo/evento/consumidor, verificándolo primero contra la base de pruebas autorizada.

## 2026-12-08 — Entregas durables del Event Bus

Se añadió la migración aditiva `0003_kernel_event_deliveries.sql`, el contrato asíncrono `EventDeliveryStore` y `PostgresEventDeliveryStore`. El historial canónico sigue siendo `runtime_events`; las entregas se aíslan por mundo, evento y consumidor, con intentos, leases, fencing, recuperación de vencimientos y estados de fallo.

El laboratorio PGlite aplicó las migraciones 0001–0003 y obtuvo 2/2 pruebas PASS. El Kernel obtuvo 9/9 pruebas PASS y el formato TypeScript pasó. Neon no se ejecutó porque faltan `DATABASE_URL_TEST` y `DATABASE_URL_TEST_MIGRATIONS`; por tanto, esa verificación queda BLOCKED.

**Siguiente recomendación única:** integrar el adaptador con una transacción del runtime que confirme conjuntamente estado de dominio, `runtime_events`, `runtime_outbox` y el efecto idempotente del consumidor.
