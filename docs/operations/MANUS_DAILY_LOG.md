# Registro diario de operación

> **Estado documental:** REGISTRO HISTÓRICO. El estado vigente está en `docs/status/CURRENT_STATUS.md`.

## 2026-12-06 — P1.1 y P2

**Rama P1:** `feat/p1-api-migrations-worker` (PR #15, Draft).
**Rama P2:** `feature/p2-authoritative-player-movement` (PR Draft propia, pendiente de publicación).

### Correcciones P1.1

- El migrador es la única autoridad transaccional: `0001` y `0002` ya no contienen
  `BEGIN/COMMIT`, y el parseo rechaza control de transacciones.
- El reloj avanza 1:1 con el tiempo real desde el epoch persistido, con
  recuperación acotada, concurrencia serializada y `world.tick` durable.
- `/ready` compara versión, nombre y checksum contra los mismos archivos que
  ejecuta el migrador; producción no arranca con una lista vacía.
- Dockerfile restaura `COPY apps ./apps` (regresión de build no publicada).

### P2

- Movimiento autoritativo con intención, versión optimista, secuencia,
  idempotencia y registro de eventos en una transacción PostgreSQL.
- Identidad: `PlayerPrincipalResolver`; producción rechaza todo movimiento (401)
  hasta integrar autenticación real. Sin puerta trasera de desarrollo.
- Phaser 4 dibuja la zona TEST_ONLY; React mantiene el HUD y los controles.
- Migración `0003_player_state.sql`.

### Evidencia local

- P1: 18/18 en PostgreSQL 17.7 y 18/18 en 18.0.
- P2: 15/15 en PostgreSQL 17.7 y 15/15 en 18.0.
- `npm run build`, `typecheck`, `lint`, `npm test`, escáner de secretos: verdes.
- Benchmark: ≈494 operaciones/s secuenciales, p95 2,81 ms, 1 × 200 y 19 × 409
  con 20 clientes y la misma versión. Base desechable con `fsync=off`.

### Pendiente

- Corrida de CI en GitHub sobre los HEAD publicados.
- Revisión visual del cliente Phaser (sin navegador en el entorno del agente).
- Proveedor de identidad real antes de habilitar movimiento en producción.
- Aprobación de parámetros de mapa/velocidad (`GEO-001` sigue PENDING).

No se fusionó ni desplegó nada.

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
