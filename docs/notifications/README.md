# Centro de notificaciones y chat — estado real

Documento de implementación de NC-022 y NC-096. Describe lo que el repositorio
ejecuta hoy, no una intención futura.

## Separación de sistemas

| Sistema | Fuente de verdad | Contadores | Persistencia |
|---|---|---|---|
| Centro de notificaciones | `notification` (PostgreSQL) | `unread_count` de la bandeja | 24 h desde `created_at`; purga periódica |
| Chat | `chat_message` + `chat_conversation` | no leídos propios del chat | historial del chat |
| Avisos emergentes UI-001/UI-002 | cola visual del cliente | no aplica | efímera; no sustituye la bandeja |

Una notificación **referencia** su origen (`origin_type`, `origin_id`,
`action_url`). No copia el mensaje ni crea una conversación artificial. Los
contadores del chat y de la bandeja son independientes.

## Modelo de datos

Migraciones: `db/migrations/0018_notifications.sql` (bandeja, outbox y
preferencias) y `0019_notification_retention_and_chat_mute.sql` (archivado
revisado, reintento administrativo y silencio por conversación). El número 0019
era el siguiente libre tras inspeccionar el estado real; las migraciones
históricas no se modifican.

Tablas:

- `notification_event`: outbox durable de eventos de dominio.
  `event_id`, `world_id`, `event_type`, `actor_id`, `aggregate_id`,
  `dedupe_key` único, `payload` JSONB validado, `status`
  (`pending|processing|done|dead`), `attempts`, `next_attempt_ms`,
  `lease_owner`, `lease_until_ms`, `last_error`, `created_at`,
  `processed_at`.
- `notification`: bandeja persistente.
  `notification_id`, `world_id`, `character_id`, `category`, `topic`,
  `priority`, `kind`, `title`, `body`, `payload`, `origin_type`, `origin_id`,
  `action_url`, `dedupe_key` único por destinatario, `popup`, `created_at`,
  `read_at`, `archived_at`, `expires_at`.
- `notification_preference`: una fila por `(world_id, character_id, topic)`.
  `enabled`, `popup`, `mode` (`all|mentions|none`), `muted_until`.
- `chat_notification_mute`: silencio por conversación sin borrar mensajes,
  historial ni pertenencia.
- `notification_event_archive`: eventos `done` y `dead` ya revisados, con
  retención configurable; `reviewed_at`/`reviewed_by` distinguen un dead
  revisado de uno pendiente de triage.

El límite de ráfagas se calcula contando notificaciones recientes del mismo
tema por personaje (`NOTIFICATION_MAX_PER_MINUTE`), sin una tabla adicional.

Índices principales: bandeja por jugador y fecha, no leídas parciales,
expiración, deduplicación y cola por estado/fecha.

El destinatario se resuelve siempre desde la sesión autenticada
(`auth.playerId`). El servidor no acepta un `characterId` libre del frontend.
Toda consulta filtra por `world_id` y `character_id`; un jugador no puede leer,
marcar ni archivar notificaciones ajenas.

## Generación y entrega

1. La operación de dominio confirma su transacción.
2. El dominio publica un evento en `notification_event` dentro de la misma
   transacción (`NotificationEventPublisher`).
3. El worker (`services/worker`) reclama eventos con lease y los procesa.
4. El `NotificationDispatcher` valida el payload, resuelve destinatarios
   autorizados y aplica preferencias.
5. Inserta notificaciones de forma idempotente (`dedupe_key`).
6. Marca el evento `done`; un reintento no duplica la bandeja.
7. El cliente sincroniza por HTTP o recibe la actualización del hub de chat
   cuando corresponde.

Un evento fallido o revertido no genera un aviso de éxito. La cola usa
`attempts`, backoff exponencial acotado, recuperación de leases vencidos y
estado `dead` para la dead-letter. El worker purga notificaciones expiradas.

El worker arranca con `NOTIFICATIONS_ENABLED=true` (por defecto). Variables:
`NOTIFICATION_DISPATCH_BATCH`, `NOTIFICATION_LEASE_MS`,
`NOTIFICATION_MAX_PER_MINUTE`, `NOTIFICATION_ARCHIVE_INTERVAL_MS`,
`NOTIFICATION_DONE_RETENTION_DAYS`, `NOTIFICATION_DEAD_RETENTION_DAYS`.
El archivado nunca toca `pending`, `processing` ni `dead` sin revisar.

## Eventos integrados

| Dominio | Evento | Notificación | Estado |
|---|---|---|---|
| Social | `social.friend_request.created` | `friend_request_received` | IMPLEMENTED / VERIFIED |
| Social | `social.friend_request.accepted` | `friend_request_accepted` | IMPLEMENTED / VERIFIED |
| Chat | `chat.message.created` (privado, canal, mención) | `chat_message` / `chat_mention` | IMPLEMENTED / VERIFIED |
| Chat | `chat.moderation.applied` | `chat_moderation_*` | IMPLEMENTED / VERIFIED |
| Economía | `economy.transfer.posted` | `economy_transfer` | IMPLEMENTED / VERIFIED en laboratorio |
| Economía | `economy.purchase.confirmed`, `economy.sale.confirmed`, `economy.conversion.confirmed` | `economy_purchase` / `economy_sale` / `economy_conversion` | IMPLEMENTED; falta prueba de integración dedicada |
| Misiones | `mission.claimed` | `mission_reward` | IMPLEMENTED / VERIFIED |
| Admin | avisos oficiales y mantenimiento | `official_notice` | PLANNED: no existe todavía el publicador administrativo |

Pendientes de dominio futuro (no se inventan): recompensas de misión
completas, eventos del mundo, instituciones con membresías, canales
territoriales y publicación oficial desde administración. Se documentan como
PLANNED hasta que exista la operación real.

## API

Prefijo: `/worlds/:worldId/notifications`. Requiere sesión, mundo correcto y
CSRF en operaciones mutables. Límite de página 1–100 (20 por defecto, 50 en
sync). Orden estable por `sequence DESC`. Errores normalizados:
`invalid_request`, `notification_not_found`, `rate_limited`,
`unauthenticated`, `forbidden`.

| Método | Ruta | Uso |
|---|---|---|
| GET | `/notifications` | Lista paginada por cursor; `category`, `unread`, `archived`, `limit`, `cursor` |
| GET | `/notifications/unread-count` | Contador total y por categoría |
| GET | `/notifications/sync` | Sincronización tras desconexión; `since`, `limit`, `category` |
| POST | `/notifications/:notificationId/read` | Marcar una como leída |
| POST | `/notifications/read` | Marcar varias (`ids`, máximo 100) |
| POST | `/notifications/read-all` | Marcar todas |
| POST | `/notifications/:notificationId/archive` | Archivar/descartar sin tocar el origen |
| GET | `/notifications/preferences` | Preferencias por tema |
| PUT | `/notifications/preferences` | Modificar preferencias (`items[]`) |
| GET | `/admin/notifications/overview` | Métricas administrativas (token admin) |
| GET | `/admin/notification-events` | Cola por estado, incluida dead-letter |
| POST | `/admin/notification-events/:eventId/retry` | Reactiva un dead con motivo auditado |
| POST | `/admin/notification-events/archive` | Archiva done y dead revisados según retención |

Contrato OpenAPI: `docs/api/NOTIFICATIONS_OPENAPI.yaml`.

## Preferencias y ruido

Temas: `chat_private`, `chat_channels`, `institutions`, `economy`, `social`,
`missions`, `events`, `official`, `system`.

- `enabled=false` o `mode=none` silencia el tema, pero no borra historial ni
  cambia pertenencia.
- `muted_until` silencia temporalmente.
- `popup=false` evita el aviso emergente; la notificación persistente sigue.
- `official` y `system` son obligatorios: no se pueden desactivar ni silenciar.
- Deduplicación, prioridades, agrupación por origen y límite por minuto evitan
  ráfagas.

## Tiempo real, reconexión y offline

El hub WebSocket del chat no es un almacén durable. La entrega de
notificaciones usa:

1. HTTP como fuente de verdad (`GET /notifications`, `/sync`, contador).
2. Sondeo periódico razonable en el cliente (15 s) y sincronización al volver
   la conexión.
3. Actualización inmediata del hub de chat cuando el evento es de chat.

El cliente conserva solo estado de lectura/presentación. Las acciones
económicas y sensibles no se ejecutan offline. Al reconectar se usa `since`
para no perder ni duplicar avisos.

## Seguridad

- Aislamiento por `world_id` + `character_id` en todas las consultas.
- Destinatario derivado de la sesión, nunca del cuerpo.
- IDs UUID validados; no se enumeran recursos ajenos (404 uniforme).
- Títulos, cuerpos y payloads saneados en servidor: sin HTML, sin caracteres de
  control, sin `javascript:` ni URLs externas.
- `action_url` solo rutas internas (`/...`), nunca `//host`.
- Límite de ritmo por sesión y por personaje en mutaciones.
- Los avisos institucionales conservan `origin_type=institution` y el actor
  administrativo; no se atribuyen falsamente a un personaje.
- No se exponen correo, teléfono, nombre real, tokens ni datos internos.

## Interfaz

- Campana en la barra del teléfono con badge de no leídas
  (`data-testid="phone-bell"` y `notification-badge`).
- Bandeja cronológica dentro de la app Avisos, filtros Todas/No leídas,
  categorías, estados de carga, vacío, error y desconexión.
- Marcar una, varias o todas; archivar; abrir origen; antigüedad y expiración.
- Preferencias por tema y silencio temporal.
- Enlaces contextuales: solicitud social, conversación/mensaje de chat,
  economía, misiones, mundo, inventario y perfil.
- Responsive en 360×640, 768×1024 y 1280×720.
- El `NotificationStore` visual de UI-001/UI-002 sigue siendo la cola de avisos
  emergentes; la bandeja persistente se alimenta de `inboxStore` + API.
- La app Avisos se integra en el teléfono completo de la PR #38 (Inicio, Gente,
  Chat, Mundo, Cartera, Perfil) sin reemplazar sus apps ni su Phaser.

## Pruebas y evidencia

- Unitarias: `packages/notifications/tests/text.test.ts` (saneado, URLs,
  formato, catálogo).
- Integración PostgreSQL real: `tools/notifications-lab/run.mjs` — 23 pruebas:
  dos jugadores, amistad, chat privado, bloqueo, menciones, moderación,
  economía, misiones, preferencias, aislamiento, TTL, concurrencia, API,
  archivado/reintento y persistencia tras reinicio.
- E2E navegador: `tools/e2e/run.mjs` — tres tamaños; un segundo jugador real
  envía una solicitud por HTTP; el worker la despacha; la campana muestra el
  badge; se lee, se abre el origen social, se recarga y se archiva. Incluye el
  flujo de dos jugadores y el primer barrio jugable.
- Worker: el E2E mantiene el proceso vivo más de 8 s y verifica que no se
  autodestruye (regresión del temporizador de apagado).

Ejecutar:

```bash
npm run build
npm run test
npm run test:notifications
npm run test:e2e
```

## Estado por capacidad

| Capacidad | Estado |
|---|---|
| Persistencia PostgreSQL y migración 0018 | IMPLEMENTED / VERIFIED |
| Outbox durable, lease, backoff y dead-letter | IMPLEMENTED / VERIFIED |
| Idempotencia y deduplicación | IMPLEMENTED / VERIFIED |
| Bandeja, contador, filtros y cursor | IMPLEMENTED / VERIFIED |
| Lectura individual/masiva/total y archivo | IMPLEMENTED / VERIFIED |
| Preferencias y temas obligatorios | IMPLEMENTED / VERIFIED |
| Aislamiento entre jugadores y mundos | IMPLEMENTED / VERIFIED |
| Integración social y chat | IMPLEMENTED / VERIFIED |
| Retención, archivado y reintento dead-letter | IMPLEMENTED / VERIFIED |
| API administrativa de cola y métricas | IMPLEMENTED / VERIFIED |
| Integración económica | PARTIAL: transferencia, compra, venta y conversión publican; reembolso y rechazo no |
| Instituciones y canales | PLANNED: no existe todavía el modelo de membresías; el diseño aditivo está documentado y no se inventan tablas |
| Misiones | IMPLEMENTED en dispatcher y publicador; pendiente de prueba de integración dedicada |
| Eventos del mundo, canales territoriales y avisos oficiales | PLANNED: no hay publicador administrativo ni membresías |
| WebSocket dedicado de notificaciones | PLANNED: se usa HTTP + hub de chat |
| PWA offline de lectura | PARTIAL: estado local de presentación; sin acciones sensibles offline |

## Relación con PR #38, #11 y #14

La PR #38 (`feature/two-player-phone-experience`) aporta el teléfono completo y
la experiencia de dos jugadores. Esta rama la integra como base y añade la
campana, la app Avisos y los enlaces contextuales; no reemplaza sus apps ni su
contrato de chat. La PR #38 permanece abierta y no se reescribe.

## Relación con PR #11 y #14

La capa visual de UI-001/UI-002 se portó desde
`feature/ui-002-notification-queue-management` conservando sus pruebas y
contratos. Las PR #11 y #14 siguen abiertas y no se cierran ni se reescriben.
Esta rama las complementa: añade persistencia, API y worker; no las sustituye
como historial de revisión.
