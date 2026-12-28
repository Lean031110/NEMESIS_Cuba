# 70 — P2: movimiento autoritativo y cliente Phaser 4

> **HISTORICAL_SNAPSHOT — EVIDENCIA FECHADA.** Las ramas, SHA, PR, migraciones, checks y resultados descritos corresponden al corte de este informe. No son el estado actual ni instrucciones de integración activas. Consulta [CURRENT_STATUS](CURRENT_STATUS.md) y `docs/DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md` antes de actuar.


**Fecha:** 2026-12-06
**Rama:** `feature/p2-authoritative-player-movement` (desde el HEAD corregido de P1)
**Estado:** IMPLEMENTED y VERIFIED en laboratorio PostgreSQL 17.7/18.0 para el servidor. El cliente Phaser compila y su controlador tiene pruebas; **no hubo inspección visual real** (el entorno no tiene navegador).

---

## 1. Arquitectura final

```
React (HUD, controles táctiles)
  └─ AuthoritativeMovementClient  ← solo intenciones y estado confirmado
       └─ HttpMovementApi  (POST intención + If-Match + Idempotency-Key)
            └─ Fastify: identidad → validación → PlayerStateStore
                 └─ PostgreSQL: world_player_state + evento + idempotencia (una transacción)
Phaser 4: dibuja e interpola hacia la última posición confirmada
```

Una sola autoridad: la transacción de la API. El movimiento no depende del worker ni de un segundo estado en React. No se encola un comando durable porque una operación transaccional directa cumple el contrato sin latencia añadida.

## 2. Modelo de movimiento

- El cliente envía `{direction, sequence}`. **Nunca** posición, velocidad ni tiempo.
- Direcciones cardinales (`north/south/east/west`); unidades enteras en miliunidades (1 unidad = 1000).
- `elapsedMs = max(0, nowMs − last_move_at_ms)` con reloj del servidor, recortado a `maxStepMs = 1000`.
- `distance = floor(speedPerSecond × elapsedMs / 1000)`.
- Se valida límite del mapa y la **ruta completa** por muestreo; no solo el destino.
- Versión optimista (`If-Match`) y secuencia exacta (`last_sequence + 1`).
- Idempotencia por clave: hash de `{direction, sequence}` y respuesta almacenada en la misma transacción.

### Zona TEST_ONLY

`TEST_ZONE` (`packages/domain/src/movement.ts`): 24 × 16 unidades, velocidad 3 unidades/s, dos obstáculos rectangulares, aparición en (2, 2). **No es el mapa de Cuba**: `GEO-001` sigue PENDING_SOURCE_VALIDATION en el registro 44 y no existen velocidades ni geometría aprobadas. Estos valores son sintéticos y deben sustituirse por parámetros aprobados antes de producción.

## 3. Migración

`0003_player_state.sql` (aditiva, sin control de transacciones):

| Tabla | Clave | Propósito |
|---|---|---|
| `world_player_state` | `(world_id, player_id)` | posición, orientación, versión, última secuencia y último instante del servidor |
| `player_movement_event` | `(world_id, player_id, sequence)` | registro versionado de cada movimiento confirmado |
| `player_movement_command` | `(world_id, player_id, idempotency_key)` | hash de intención y respuesta para repeticiones seguras |

Sin foreign key a usuarios (la identidad real no existe todavía). Aislamiento por mundo en todas las claves.

## 4. API

| Método | Ruta | Respuesta |
|---|---|---|
| GET | `/worlds/:worldId/players/me/position` | Estado confirmado; crea la aparición si falta. `ETag: "vN"`, `Cache-Control: no-store` |
| POST | `/worlds/:worldId/players/me/movement` | 200 con posición confirmada; 400, 401, 403, 409, 422, 428 según el caso |

El jugador se deriva **siempre** del principal autenticado. Un `playerId` en el body es rechazado por validación estricta. Contrato detallado en `docs/architecture/71_MOVEMENT_API_CONTRACT.md`.

## 5. Identidad (BLOCKED para producción)

- `PlayerPrincipalResolver` es la frontera.
- Producción usa `DenyAllPrincipalResolver`: toda petición de movimiento responde 401 y `/ready` sigue siendo independiente.
- `StaticTokenPrincipalResolver` solo se construye en pruebas; no hay variable de entorno, bandera ni `NODE_ENV` que active un modo de desarrollo en el servidor.
- **BLOCKED:** falta el proveedor de autenticación real. Mientras no exista, la ruta permanece protegida y el cliente muestra el rechazo; no se simula una sesión.

## 6. Cliente Phaser + React

- `TestZoneScene` (Phaser 4) dibuja rejilla, obstáculos y personaje; teclado WASD/flechas.
- HUD React: estado, versión, secuencia y coordenadas; botones táctiles.
- `AuthoritativeMovementClient` no predice posición: aplica la respuesta del servidor, reconcilia conflictos con `GET`, descarta secuencias obsoletas y no confirma una posición rechazada.
- `dispose()` cancela peticiones en vuelo y vacía la cola; el `useEffect` destruye el juego de Phaser al desmontar (incluido StrictMode).
- **No verificado visualmente:** no hay navegador ni GPU en este entorno. El build de Vite y el typecheck pasan; la comprobación visual queda pendiente del propietario.

## 7. Pruebas

`tools/p2-movement/run.mjs` — **15/15 en PostgreSQL 17.7 y 15/15 en 18.0**:

- Aparición, movimiento válido, tiempo insuficiente, tope de velocidad, límites.
- Colisión al entrar/atravesar un obstáculo.
- Sin identidad (401), mundo no autorizado (403), datos manipulados (400).
- Versión obsoleta y secuencia desordenada (409).
- Repetición idéntica (misma respuesta, sin segundo evento), misma clave con otro cuerpo (409).
- Dos sesiones con la misma versión: 1 × 200 y 1 × 409.
- Dos jugadores y dos mundos independientes.
- Recuperación de posición en una instancia nueva.
- 0003 desde cero y upgrade 0001/0002 → 0003.
- Movimiento inválido sin estado ni evento.

Pruebas del cliente: 8/8 (`apps/web/src/game/movementClient.test.ts`) sobre identidad, rechazo, conflicto, transporte y `dispose`. Montaje/desmontaje de Phaser no se prueba en Node.

## 8. Benchmark medido

`node tools/p2-movement/bench.mjs` (200 operaciones, PostgreSQL 17.7 embebido, `fsync=off`, 2 CPU, Node 24.22.1, un proceso):

| Métrica | Valor |
|---|---|
| Latencia p50 / p95 / p99 / máx | 1,89 / 2,81 / 4,33 / 5,75 ms |
| Operaciones/s (secuencial) | ≈ 494 |
| Sentencias por operación | 2 SELECT, 4 escrituras, 2 de control transaccional |
| Payload de intención / respuesta | 33 B / 137 B |
| 20 clientes con la misma versión | 1 × 200 y 19 × 409 en 54 ms |

No es una promesa de capacidad: `SERVER-001` sigue PENDING_BENCHMARK y el laboratorio usa una base desechable con `fsync=off`.

## 9. Limitaciones

- Sin autenticación real, el flujo completo no puede usarse desde el navegador (401). Es una decisión de seguridad, no un defecto.
- Sin mapa aprobado ni parámetros de velocidad: todo el vertical slice es TEST_ONLY.
- El transporte del outbox sigue siendo JSON Lines de demostración; el movimiento no usa ese transporte.
- No hay WebSocket ni predicción cliente; la posición se confirma por HTTP.
- Sin revisión visual ni prueba en dispositivo móvil real.
- No fusionado ni desplegado.

## 10. Trazabilidad

Implementa el primer vertical slice de REQ-SYS-001/REQ-SYS-002 (fundamento de colisiones server-side) y el requisito del doc 16 §1: el cliente envía intención, el servidor valida posición, velocidad, obstáculos, zona y tiempo.

## Publicación y validación remota (2026-12-07)

- **Publicado**: `6df31b004e4e81db731792fa6d6d9f8adb641305` en
  `feature/p2-authoritative-player-movement`, con el árbol validado
  `5ded56676ea290e51d3737ff943c9eb91e16fec1` (idéntico al commit local `a1249d9`).
- **PR**: [#17](https://github.com/Lean031110/NEMESIS_Cuba/pull/17), **Draft**, base
  `feat/p1-api-migrations-worker` (no `main`).
- **GitHub Actions sobre `6df31b0`**: `CI`, `P1 — servicios con PostgreSQL real` (PG17 y PG18),
  `P2 — movimiento autoritativo con PostgreSQL real` (PG17 y PG18) y `PostgreSQL 17/18 — laboratorio
  del runtime`: **success**.
- **Autenticación de jugador**: sigue **bloqueada** en producción (401). El mecanismo mínimo seguro
  está diseñado en `docs/architecture/73_PLAYER_SESSION_IDENTITY.md`; no se implementó ningún bypass.
- **Verificación visual en navegador**: **no realizada**; plan y criterios de evidencia en
  `docs/status/74_BROWSER_VISUAL_STATUS.md`. El cliente Phaser está compilado y sus pruebas de
  controlador pasan, pero no se declara «validado visualmente».

---

## P2.1 — Correcciones del contrato, idempotencia y cola (2026-12-07)

Esta sección sustituye lo que el documento decía antes sobre códigos e idempotencia.

### Contrato HTTP definitivo

| Situación | Código |
|---|---|
| Movimiento correcto | 200 |
| Falta `If-Match` | 428 `precondition_required` |
| `If-Match` inválido o ETag débil (`W/"1"`, `1`, `"1"junk`) | 400 `invalid_request` |
| Versión obsoleta | **412** `version_conflict` (RFC 9110 §15.5.13) |
| Secuencia desordenada | 409 `sequence_conflict` |
| Clave de idempotencia conflictiva | 409 `idempotency_conflict` |
| Movimiento físicamente inválido | 422 `invalid_move` |
| Sin identidad | 401 |
| Mundo no autorizado | 403 |

Solo se aceptan ETags **fuertes** con el formato exacto `"<versión>"`. La respuesta 412 incluye
`current` y `ETag` para que el cliente reconcilie.

### Idempotencia

La huella cubre `{format, direction, sequence, expectedVersion}`; `format` es
`movement-intent-v2`. Consecuencias probadas contra PostgreSQL real:

1. Misma clave + mismo cuerpo + mismo `If-Match` → respuesta original con
   `Idempotency-Replayed: true`, sin mover ni insertar evento.
2. Misma clave + otra dirección → 409.
3. Misma clave + otra secuencia → 409.
4. Misma clave + otro `If-Match` → 409.
5. Clave nueva + versión obsoleta → 412.
6. La repetición tardía conserva el significado original aunque la posición ya haya avanzado.

### Cola del cliente

`AuthoritativeMovementClient` guarda solo dirección y clave; la secuencia y la versión esperada se
derivan al procesar cada comando desde el último estado confirmado. La clave se genera al crear la
intención y se conserva en los reintentos. Un timeout posterior a la confirmación del servidor se
resuelve con la respuesta guardada. Un conflicto reconcilia y reintenta la misma intención (número
acotado); al agotarse se informa `conflict_unresolved`, nunca se descarta en silencio. Las pruebas
cubren cinco pulsaciones rápidas con la primera pendiente, latencia, timeout tras confirmación,
conflicto durante la cola, dos sesiones simultáneas y recuperación tras resincronizar
(`apps/web/src/game/movementClient.test.ts`, 14 pruebas).

### Colisiones

`pathIsClear` deriva el número de muestras del lado menor de los obstáculos (mitad como máximo), no
de un valor fijo. Antes, reducir las dimensiones de una zona permitía atravesar una pared fina;
ahora se detecta y se rechaza. `TEST_ZONE` sigue marcada `testOnly: true`.
