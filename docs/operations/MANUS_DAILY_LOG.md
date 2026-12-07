# Registro diario de operación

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
