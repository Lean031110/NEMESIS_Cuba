# Diario operativo de NÉMESIS CUBA

## 2026-12-08 — Esquema durable de entregas del World Kernel

Se continuó desde `feature/world-kernel-foundation` sin modificar `main` ni las PR existentes. Se añadió la migración expand-only `0003_kernel_event_deliveries.sql` con `kernel_events` y `kernel_event_deliveries`, aislando el envelope del Kernel de `runtime_events` y usando la clave compuesta mundo/evento/consumidor. Se añadió una prueba PGlite que aplica 0001–0003, inserta un evento y verifica el rechazo de una entrega `PROCESSED` sin `processed_at`.

La prueba focalizada de runtime quedó en 28/28 PASS. El Kernel quedó en 9/9 PASS y su typecheck pasó después de construir `@nemesis/runtime`. El test de workspace completo quedó en 61/61 PASS para runtime; la corrida global falla antes de probar el Kernel si no se construye runtime primero. El typecheck global tiene el mismo problema de orden y `lint`/`format:check` ya reportan incidencias preexistentes en archivos no tocados de esta microtarea.

**Estado:** IMPLEMENTED/VERIFIED localmente; el adaptador TypeScript durable, la transacción con outbox y las pruebas multiinstancia permanecen NOT TESTED.

**Siguiente recomendación única:** implementar el adaptador `EventDeliveryStore` sobre `kernel_event_deliveries`, empezando por `get/save/list` y una prueba de reanudación después de reinicio.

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
