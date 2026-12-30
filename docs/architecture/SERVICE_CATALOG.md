# Catálogo de servicios

**Tipo:** inventario técnico con corte histórico 2026-12-08; algunos recuentos y estados de esa fecha ya no son actuales. Para estado operativo prevalece `docs/status/CURRENT_STATUS.md` (corte 2026-12-28). Para una decisión normativa prevalece el documento canónico de dominio.
**Criterio:** solo se marca IMPLEMENTADO lo que tiene código integrado; VERIFIED requiere pruebas del SHA concreto. Un documento de diseño no convierte un servicio en implementado.

## 1. Servicios implementados en la línea de código

> **Actualización de integración 2026-12-28:** este inventario mantiene los recuentos históricos fechados en sus tablas; el estado actual del reloj continuo y el movimiento por destino se contrasta con `CURRENT_STATUS.md`, `0031_player_destination_route.sql` y `0032_continuous_world_clock.sql`. No inferir que los conteos de pruebas antiguos se ejecutaron en `main@d1a0ccd5`.

Los recuentos de pruebas de esta tabla son resultados del corte 2026-12-08 y no se atribuyen automáticamente al HEAD actual. La fila de economía nacional viva incorpora pruebas posteriores (2026-12-13); no comparte el mismo corte que las demás. La cadena de migraciones de `main` contiene `0001`–`0032` al corte 2026-12-28; los recuentos individuales de esta tabla no se recalculan en este documento.

| Servicio | Paquete / ruta | Persistencia | Pruebas |
|---|---|---|---|
| Runtime (reloj, scheduler, outbox) | `packages/runtime` | `runtime_*` | 74 |
| Kernel (registro, buses, orquestación, ciclo de vida) | `packages/kernel` | memoria / store inyectable | 23 |
| Identidad y sesiones | `services/api/src/auth.ts` | `account`, `player_session`, `email_token` | 16 auth lab |
| Jugador y personaje | `services/api/src/player-store.ts`, `auth.ts` | `player_state`, `character` | P1/P2 labs |
| Movimiento autoritativo | `services/api/src/movement.ts` | `player_state` | 18 P2 lab |
| Economía (ledger, CADECA, mercados, vivienda) | `packages/economy`, `packages/economy-store` | `economy_*` | 46 economy lab + 17 ledger lab |
| Economía nacional viva (producción, empresas, hogares, logística) | `packages/economy-world`, `services/api/src/economy-world.ts` | `economy_good`, `economy_production_*`, `economy_company*`, `economy_inventory_*`, `economy_inventory_reservation`, `economy_shipment`, `economy_price_*`, `economy_indicator_*` | 25 economy-world lab + 10 API |
| Núcleo lúdico (reloj, vida, siesta, inventario, auditoría) | `packages/game-store`, `services/api/src/game.ts` | `game_*`, `economy_inventory` | 8 unit + 5 API + 12 game lab |
| Administración por token | `services/api/src/admin.ts` | `game_audit_log` | 5 API + game lab |
| NPC (estado, decisión, acciones) | `packages/npc`, `packages/game-store/src/npc.ts` | `npc_agent`, `npc_decision_log` | 7 engine + 5 API + game lab |
| Misiones y recompensas | `packages/game-store/src/mission.ts` | `game_mission`, `game_mission_claim`, ledger | 5 API + 3 game lab |
| Eventos del mundo (lectura) | `packages/game-store/src/events.ts`, `services/api/src/events.ts` | `runtime_events` | 2 API + game lab |
| Social (relaciones, perfiles, solicitudes, visitas) | `packages/game-store/src/social.ts`, `services/api/src/social.ts`, `services/api/src/social-network.ts` | `game_relationship`, `game_profile`, `game_friend_request`, `game_profile_visit` | 4 API + 11 game lab + 3 API integración |
| Chat multinivel (privado, canales, WebSocket, moderación) | `packages/game-store/src/chat.ts`, `services/api/src/chat.ts` | `chat_conversation`, `chat_conversation_member`, `chat_message`, `chat_report`, `chat_moderation_action` | 3 unit + 7 store + 2 API/WS |
| Motor de políticas | `packages/policy`, `packages/game-store/src/policy.ts`, `services/api/src/policies.ts` | `game_policy` | 10 engine + 5 API + 2 game lab |
| API HTTP | `services/api` | PostgreSQL | 75 |
| Worker de simulación | `services/worker` | PostgreSQL | 17 |
| Web y admin (shell) | `apps/web`, `apps/admin` | API | 16 + 74 |

## 2. Servicios parciales

Los estados de esta sección son un inventario funcional, no un snapshot de checks actuales.

| Servicio | Qué existe | Qué falta |
|---|---|---|
| Mundo | zona de prueba, posición, reloj, vida y catálogo/escenas territoriales por fases | mapa nacional completamente jugable, calles/escenas completas para todos los municipios y continuidad nacional |
| Reloj del mundo | reloj persistido y continuo; 0032 limpia marcadores de pausa y offset, y CHECKs impiden volver a escribirlos | consolidar observabilidad/recuperación; no existe pausa global ni hora individual compensada |
| Metabolismo | energía/hambre, siesta de 30 s y catálogos 0027–0028; la siesta transcurre en el reloj continuo NC-101/102 | automatización y balance completos según doc 44 |
| Gobierno | instituciones, tesorería, impuestos, administración | presupuesto ejecutado, normativas, políticas públicas |
| Motor de reglas | regla económica `economy-v0` versionada y política de activación | motor genérico de políticas y gobierno |
| Auditoría | `game_audit_log` para acciones de jugador, admin y sistema; administración social lee métricas agregadas | detección de anomalías y retención |
| NPC | estado persistido, decisión determinista, aplicación validada y log | rutinas, percepción desde el mundo y simulación por lotes |
| Misiones | definiciones administrables, progreso por hechos, reclamo idempotente y recompensa contabilizada | catálogo de contenido y expiraciones |
| Eventos | lectura autenticada del log durable y encadenado del runtime | emisión de eventos de dominio y suscripciones |
| Social | perfiles con privacidad, solicitudes bilaterales, visitas y resumen | feed, grupos, fiestas, dominó y ranking provincial |
| Políticas | versiones draft/active/retired, prioridad, condiciones puras y traza explicable | aplicación automática por los servicios económicos y de gobierno |
| Cloudflare | Worker, gateway `/api`, assets y backend temporal | hosting duradero y preview permanente |

## 3. Servicios no implementados

- IA de gobierno y decisiones auditadas.
- Rutinas NPC y percepción automática desde PostgreSQL.
- Catálogo de misiones, emisión de eventos de dominio y expiraciones.
- Reputación agregada, grupos, fiestas y juegos sociales.
- Aplicación de políticas dentro de los flujos de gobierno.
- Misiones, eventos, encuestas, tutoriales y recompensas.
- Social (relaciones, visitas, reputación, juegos sociales).
- Quiebras, capacidades completas y simulación empresarial nacional/provincial aún pendientes de sus gates.
- Vivienda visual (la lógica de compra/venta e impuesto sí existe).
- Pasarela de pagos real (solo adaptadores desactivados por diseño).

## 4. Regla de crecimiento

No se crea una carpeta o proceso vacío para “completar” el catálogo. Un servicio
nuevo requiere:

1. responsabilidad y límites escritos;
2. contrato de entrada/salida;
3. migración propia;
4. pruebas unitarias e integración;
5. eventos publicados/consumidos;
6. health check si es un proceso;
7. revisión de seguridad y licencias.

## 5. Dependencias permitidas

```mermaid
graph TD
  API[services/api] --> ECON[packages/economy-store]
  API --> GAME[packages/game-store]
  API --> AUTH[identity]
  GAME --> DB[(PostgreSQL)]
  ECON --> RULES[packages/economy]
  ECON --> DB[(PostgreSQL)]
  WORKER[services/worker] --> ECON
  WORKER --> RT[packages/runtime]
  API --> RT
  RULES --> DOMAIN[packages/domain]
```

La dirección es siempre hacia reglas puras y contratos; ningún paquete puro
importa Fastify, `pg` ni el worker.

## Snapshot histórico — actualización 2026-12-08

| Servicio | Estado | Nota |
|---|---|---|
| Políticas | FUNCIONAL | Versionado, activación, `effective_to`, evaluación y traza durable |
| Social | FUNCIONAL | Perfiles privados con provincia independiente y versión optimista, solicitudes bilaterales, amistad atómica, visitas, bloqueo que cancela pendientes, auditoría transaccional y administración |
| Economía | FUNCIONAL | `PolicyGate` en transferencia, mercado estatal, CADECA y Revolico |
| Auditoría | PARCIAL | `game_audit_log` + `game_policy_decision`; falta detección de anomalías |
| Chat | FUNCIONAL | Privado 1:1, canal nacional de solo lectura, canales `test_only`, idempotencia, cursor, bloqueo, mute, reportes, moderación auditada y WebSocket |
| Infraestructura | VERIFICADA | Docker multi-stage, 16 migraciones, `/health/live` y `/health/ready` |


## Precedencia vigente

Este catálogo no reemplaza los contratos de cada dominio. Para reloj, siesta, movimiento, proximidad y cámara consulta `docs/architecture/WORLD_MOVEMENT_CAMERA_AND_CONTINUOUS_TIME.md`; para la proyección isométrica, VIS-002 (`docs/design/ISOMETRIC_PIXEL_ART_DIRECTION.md`); para UX, docs 18/39/47 y UX-001; para parámetros, doc 44. La base integrada se resume en `docs/status/CURRENT_STATUS.md` (corte 2026-12-28). `main` contiene las migraciones 0001–0032. Los recuentos de tests de esta tabla son snapshots históricos y no deben presentarse como cobertura del SHA actual.
