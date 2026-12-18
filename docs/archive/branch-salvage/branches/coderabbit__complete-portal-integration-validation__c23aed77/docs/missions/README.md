# Misiones: ventanas, catálogo tutorial y progreso real

**Estado:** implementado y probado en PostgreSQL. Las misiones se evalúan contra
hechos persistidos del servidor; el cliente no puede declarar una misión
completada ni fijar su progreso.

## 1. Alcance de esta entrega

Esta entrega completa el núcleo de misiones iniciado en la migración `0009`:

| Pieza | Estado | Evidencia |
|---|---|---|
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:84a4ba06795b296cca125e98c87e1b7cc9c76501a17b475dacdcaecb9a5d43cd -->

| Ventanas `startsAtMs` / `expiresAtMs` | IMPLEMENTED | migración `0031`, dominio puro, game lab |
| Disponibilidad `scheduled` / `available` / `expired` | IMPLEMENTED | `packages/domain/src/mission.ts` |
| Reclamo bloqueado fuera de ventana | IMPLEMENTED | `MissionStore.claim`, API 409 |
| Reclamo ya pagado reproducible tras caducar | IMPLEMENTED | replay devuelve el mismo `journalId` |
| Condición `food_consumption_count` | IMPLEMENTED | cuenta consumos `committed` reales |
| Catálogo tutorial idempotente | IMPLEMENTED | `ensureTutorialMissions`; no versiona al reiniciar |
| Pantalla del teléfono con caducidad y programación | IMPLEMENTED | `MissionsApp.tsx`, 3 pruebas web |
| Recompensas CUP del catálogo tutorial | INTENCIONALMENTE EN CERO | no crear una fuente sin presupuesto |

No se implementan todavía eventos de mundo, encuestas, elecciones, ranking
provincial, misiones encadenadas ni recompensas no monetarias.

## 2. Modelo de datos

La migración aditiva `0031_mission_windows.sql` agrega:

| Columna | Tipo | Significado |
|---|---|---|
| `starts_at_ms` | `bigint NULL` | instante epoch del servidor desde el que se puede reclamar |
| `expires_at_ms` | `bigint NULL` | instante epoch del servidor a partir del cual ya no se puede reclamar |

`NULL` en ambos extremos significa misión continua: no caduca por inactividad.
La base impone `starts_at_ms >= 0`, `expires_at_ms >= 0` y
`expires_at_ms > starts_at_ms`. La evaluación temporal se hace en el servidor;
el navegador solo recibe los instantes para mostrarlos.

Una definición se reemplaza completa en cada `PUT` administrativo. Si se omite
una ventana, la misión queda continua. Las definiciones existentes no se
reescriben al aplicar `0031`.

## 3. Condiciones soportadas

| Condición | Fuente autoritativa |
|---|---|
| `purchase_count` | compras confirmadas del personaje |
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:46fa2db1b6abe8f67039e40ccce25af045a2e258a54a3ab5e98927bdfc749a89 -->

| `siesta_count` | Siestas liquidadas, una por instante de inicio. Se excluye la activa y se deduplican los reintentos HTTP históricos. Las nuevas liquidaciones registran `game.life.siesta.complete` en la transacción de vida. |

<!-- /coderabbit-ai-generated:v1 -->
| `movement_count` | movimientos persistidos |
| `inventory_units` | unidades actuales de un producto |
| `food_consumption_count` | consumos de alimento con estado `committed` |

`food_consumption_count` cuenta recibos reales de `game_food_consumption`. No
acepta un contador del cliente ni cuenta intentos fallidos o pendientes.

## 4. Catálogo tutorial

`TUTORIAL_MISSION_CATALOG` en `packages/game-store/src/mission.ts` define cuatro
objetivos continuos y sin CUP:

| `missionId` | Título | Condición |
|---|---|---|
| `primer-paseo` | Primer paseo | `movement_count >= 1` |
| `primera-siesta` | Un respiro | `siesta_count >= 1` |
| `primera-compra` | La bodega | `purchase_count >= 1` |
| `primera-comida` | Algo al estómago | `food_consumption_count >= 1` |

`GameStore.ensureTutorialMissions(worldId)` se ejecuta al arrancar la API. Usa
`ON CONFLICT DO NOTHING`: reiniciar no duplica misiones ni incrementa su
`version`. Un administrador puede modificar una definición con `PUT`; el
sembrado no la sobrescribe.

La recompensa es cero a propósito. El catálogo es una guía de primeros pasos,
no una fuente de CUP sin presupuesto económico aprobado.

## 5. API

Contrato completo: [`docs/api/MISSIONS_OPENAPI.yaml`](../api/MISSIONS_OPENAPI.yaml).

| Método | Ruta | Autorización |
|---|---|---|
| `GET` | `/worlds/:worldId/players/me/missions` | sesión del jugador |
| `POST` | `/worlds/:worldId/players/me/missions/:missionId/claim` | sesión del jugador |
| `GET` | `/worlds/:worldId/admin/missions` | `ADMIN_TOKEN` |
| `PUT` | `/worlds/:worldId/admin/missions/:missionId` | `ADMIN_TOKEN` |

El listado devuelve, por misión, `current`, `target`, `completed`,
`availability`, `available`, `claimStatus`, `startsAtMs` y `expiresAtMs`.
`completed` describe la condición; `available` describe la ventana. Una misión
completada pero caducada no se puede reclamar.

El reclamo es idempotente por `(worldId, characterId, missionId)`. Si ya estaba
pagado, devuelve `replayed: true` y el mismo `journalId`, incluso después de la
caducidad. Los códigos nuevos son:

| Código | HTTP | Cuándo |
|---|---|---|
| `mission_not_available` | 409 | la ventana aún no empieza |
| `mission_expired` | 409 | la ventana ya terminó y no había reclamo |
| `invalid_window` | 400 | ventana invertida o timestamp inválido |

## 6. Pruebas

| Nivel | Casos |
|---|---|
| Dominio (5) | ventana abierta, programada, disponible, caducada, instantes inválidos, determinismo |
| PostgreSQL (4 nuevos) | programada/caducada, ventana invertida sin escritura, catálogo idempotente, condición de comida real |
| API (2 nuevos) | validación de ventana antes del store, traducción de errores a 409 |
| Web (3 nuevos) | caducada, programada y reclamo completado |

Los casos existentes de recompensa idempotente, concurrencia, recuperación tras
caída, aislamiento y progreso se conservan. El game lab ejecuta las pruebas
contra PostgreSQL real, no contra simulacros.

## 7. Límites

- No hay misiones encadenadas ni requisitos previos.
- No hay eventos de mundo, encuestas, elecciones ni ranking provincial.
- No hay recompensas distintas de CUP.
- Las ventanas usan el reloj del servidor; no existe calendario económico.
- El catálogo tutorial no se actualiza automáticamente si cambia el código; un
  cambio de contenido requiere `PUT` administrativo o una migración de datos.

<!-- /coderabbit-ai-generated:v1 -->
