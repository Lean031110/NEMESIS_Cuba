# 63 — Auditoría inicial y baseline del NÉMESIS WORLD KERNEL

**Fecha:** 2026-12-07. **Rama:** `feature/world-kernel-foundation`.
**Estado:** auditoría ejecutada; primer incremento IMPLEMENTED localmente, todavía no VERIFIED en CI ni PostgreSQL real.

## Diagnóstico

El árbol heredado de UI-002 no contiene `packages/runtime` ni `services/worker` reales. Esos componentes existen en PRs Draft no fusionadas. La base técnica elegida para este trabajo es `origin/hardening/outbox-durable-lease-pg17` (PR #9), que incluye la implementación de PR #6 y el lease durable del outbox. PR #11 y PR #14 permanecen intactas; `main` no se modifica.

El documento 57 solicitado por la misión no existe como archivo numerado en este checkout. Su contenido operativo verificable está distribuido en el prompt adjunto y en los documentos 58–62 de las ramas de runtime. No se inventa un documento 57 ni se declara fusionada ninguna PR.

## Reutilización confirmada

- `@nemesis/runtime`: reloj UTC/Havana, scheduler, event log, RNG, checkpoints/replay, persistencia PostgreSQL y `DurableWorker`.
- Migraciones `0001_runtime_core.sql` y `0002_outbox_durable_lease.sql`.
- Outbox/inbox con idempotencia; lease con token de fencing y dead-letter.
- Contrato de evento existente: se mantiene para la integración de runtime; el Kernel añade validación y causalidad a nivel de buses sin duplicar el reloj ni el worker.

## Primer incremento implementado

`@nemesis/kernel` añade:

- `ModuleRegistry`: manifiestos, grafo, ciclos, dependencias ausentes, compatibilidad mayor y estados.
- `EventBus`: schemas versionados, validación, envelope causal, historial y deduplicación por consumidor.
- `CommandBus`/`QueryBus`: autorización por permiso e idempotencia de comandos.
- `WorldOrchestrator`: process manager con store y reanudación de workflow.
- `TimeCoordinator`: wrapper del reloj de `@nemesis/runtime`, no un segundo reloj.
- `HealthManager`: estados de salud inspeccionables.

La causalidad energía→fábrica→inventario→mercado→hogar→indicadores→gobierno y los adaptadores TEST_ONLY se implementarán en el siguiente incremento, junto con persistencia del registry/workflows, límites de payload y pruebas de saturación/consumidor caído.

## Estado honesto

- IMPLEMENTED local: núcleo de contratos y pruebas unitarias del primer incremento.
- NOT YET VERIFIED: CI de esta rama, PostgreSQL real para persistencia del Kernel, outbox transaccional específico de eventos Kernel, causal demo completa y benchmark.
- BLOCKED/pendiente: activación del workflow GitHub por permisos, integración de migración Kernel y revisión de la discrepancia documental del documento 57.
