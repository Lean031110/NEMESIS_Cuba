# Cierre del sistema integral de notificaciones — 2026-12-09

> **HISTORICAL_SNAPSHOT — EVIDENCIA FECHADA.** Las ramas, SHA, PR, cobertura, capturas y pruebas descritas corresponden al corte de este informe. No son el estado actual ni instrucciones de integración activas. Consulta [CURRENT_STATUS](CURRENT_STATUS.md) y `docs/DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md` antes de actuar.


**Rama:** `feature/notification-system-completion` (PR #39, Ready for review).
**Base:** `main` @ `38f53d2`; `main` actual integrado: `cf2d85c`.
**Integración:** HEAD de la PR #38 @ `516330d` (`feature/two-player-phone-experience`).
**Estado global:** NC-022 IMPLEMENTED / VERIFIED en su alcance de servidor,
PostgreSQL, API, worker, teléfono y E2E. La caché PWA offline sigue PARTIAL.
El dominio base de instituciones y membresías existe desde la migración 0022;
los canales de institución y las instituciones sociales avanzadas siguen
pendientes y se declaran así.

Este documento es la evidencia de cierre. No describe funcionalidades que no
existan en el árbol final. Las cifras se obtuvieron ejecutando las suites sobre
este HEAD, no se copiaron de una entrega anterior.

## 1. Auditoría de ramas y PR

| PR | Rama | Base | HEAD | Estado real | Relación |
|---|---|---|---|---|---|
| #1 | `feature/phase-a-foundation` | `main` | `3d48639` | Abierta, Draft, `DIRTY` | Histórica; no se toca. |
| #11 | `feature/web-visual-notifications` | `feature/phase-a-foundation` | `df38430` | Abierta, Draft, `CLEAN` | Aporta UI-001. Portada de forma selectiva; no es ancestro de `main` ni de esta rama. |
| #14 | `feature/ui-002-notification-queue-management` | `feature/web-visual-notifications` | `0da9d92` | Abierta, Draft, `CLEAN` | Aporta UI-002. Portada de forma selectiva; no se fusiona ni se reescribe. |
| #38 | `feature/two-player-phone-experience` | `main` | `516330d` | Abierta, Draft | Esta rama integra su HEAD como base del teléfono. Permanece abierta. |
| #39 | `feature/notification-system-completion` | `main` | esta entrega | Abierta, Draft | Rama de cierre de notificaciones. |

`feature/phase-a-foundation`, `feature/web-visual-notifications` y
`feature/ui-002-notification-queue-management` **no son ancestros** de `main`.
Por eso no se copiaron ramas completas ni se reemplazaron archivos actuales por
versiones antiguas. Se conservaron los contratos y pruebas del store visual de
UI-001/UI-002 y se añadió la capa persistente nueva.

La PR #38 no se fusionó en GitHub: fue integrada localmente en la rama de
trabajo mediante un commit de merge para que exista un solo teléfono. Si #38
cambia, esta rama debe actualizarse de nuevo antes de fusionar.

## 2. Arquitectura entregada

### Centro de notificaciones

- Bandeja persistente en PostgreSQL, propiedad de `(world_id, character_id)`.
- Categorías: `social`, `chat`, `economy`, `mission`, `world`, `institution`,
  `admin`, `system`.
- Temas y preferencias: `chat_private`, `chat_channels`, `institutions`,
  `economy`, `social`, `missions`, `events`, `official`, `system`.
- Contador de no leídas, lectura individual/masiva/total, archivo y
  sincronización incremental por `sequence`.
- Retención por defecto de 24 horas, comprobada con una notificación real
  (`expires_at = created_at + 86 400 000 ms`).
- `payload` y `action_url` validados y saneados en servidor.

### Chat

- Conversaciones privadas, canal nacional y canales de grupo.
- El chat conserva sus propios mensajes, secuencias y contadores de no leídos.
- La notificación solo referencia `origin_type=chat_message` y
  `origin_id=<messageId>`; no copia el mensaje ni crea conversaciones.
- Preferencia por defecto de canales: solo menciones (`mode=mentions`).
- Silencio por conversación con
  `chat_conversation_member.notify_muted_until`, independiente del silencio de
  moderación que impide escribir.
- Los anuncios nacionales administrativos generan avisos `official`
  obligatorios con enlace al mensaje original.

### Outbox y worker

1. La operación de dominio confirma su transacción.
2. Publica `notification_event` con la misma transacción.
3. El worker reclama con lease y `FOR UPDATE SKIP LOCKED`.
4. Resuelve destinatarios desde las tablas de dominio, no desde el cliente.
5. Aplica preferencias, bloqueo, membresía y deduplicación.
6. Inserta la notificación y marca el evento `done`.
7. El cliente sincroniza por HTTP; el hub de chat no es almacén durable.

Un rollback no deja evento. Un reintento no duplica por
`UNIQUE (world_id, character_id, dedupe_key)`. Un lease vencido se recupera.
Los fallos repetidos pasan a `dead`, con reintento administrativo auditado.

## 3. Migraciones y datos

No se modificó ninguna migración histórica. El sistema usa:

- `db/migrations/0018_notifications.sql`: `notification_event`,
  `notification`, `notification_preference`, índices de bandeja, no leídas,
  expiración, sincronización y deduplicación.
- `db/migrations/0019_notification_retention_and_chat_mute.sql`: archivado de
  eventos, revisión de dead-letter, `notify_muted_until` y archivo histórico.
- `db/migrations/0022_npc_needs_economy_institutions.sql`: necesidades y
  economía NPC, más `institution` / `institution_member`. No modifica el esquema
  de notificaciones ni crea canales de institución.

No fue necesaria una migración nueva para notificaciones: el modelo cubre el
alcance. La migración `0021_npc_lease_fencing.sql` pertenece a la autonomía NPC
(cercado de leases) y no modifica el esquema de notificaciones.

## 4. Eventos integrados

| Evento | Destinatario | Estado |
|---|---|---|
| `social.friend_request.created` | destinatario de la solicitud | IMPLEMENTED / VERIFIED |
| `social.friend_request.accepted` | emisor original | IMPLEMENTED / VERIFIED |
| `chat.message.created` privado | otro miembro, salvo emisor o bloqueo | IMPLEMENTED / VERIFIED |
| `chat.message.created` canal | miembros mencionados; canales solo con mención por defecto | IMPLEMENTED / VERIFIED |
| `chat.message.created` anuncio nacional | todos los personajes del mundo | IMPLEMENTED / VERIFIED |
| `chat.moderation.applied` | jugador afectado | IMPLEMENTED / VERIFIED |
| `economy.transfer.posted` | receptor de la transferencia | IMPLEMENTED / VERIFIED |
| `economy.purchase.confirmed` | comprador (estado y Revolico) | IMPLEMENTED / VERIFIED |
| `economy.sale.confirmed` | vendedor Revolico | IMPLEMENTED / VERIFIED |
| `economy.conversion.confirmed` | jugador que convierte en CADECA | IMPLEMENTED / VERIFIED |
| `mission.claimed` | jugador que reclama | IMPLEMENTED / VERIFIED |

Pendientes reales, sin publicador de dominio:

- Reembolso y rechazo económicos: **PLANNED** (no existen como operaciones).
- Canales de institución y notificaciones internas de instituciones:
  **PLANNED**. La migración 0022 ya aporta `institution` y
  `institution_member` con roles; no hay publicador ni canal de institución.
- Empresas, escuelas y hospitales como instituciones con presupuesto:
  **PLANNED**. No se inventaron eventos ni destinatarios.
- Canales territoriales: **PLANNED**; no se habilitan canales `test_only`.
- Eventos del mundo y difusión administrativa general: **PLANNED**.

No se inventaron tablas, eventos ni destinatarios para esos módulos.

## 5. API

Rutas bajo `/worlds/:worldId/notifications`:

- `GET /notifications` — cursor, categoría, `unread`, `archived`, límite 1–100.
- `GET /notifications/unread-count` — total y por categoría.
- `GET /notifications/sync` — `since`, recuperación tras desconexión.
- `POST /notifications/:id/read`.
- `POST /notifications/read` — lote máximo 100.
- `POST /notifications/read-all`.
- `POST /notifications/:id/archive`.
- `GET /notifications/preferences`.
- `PUT /notifications/preferences`.

Rutas administrativas:

- `GET /worlds/:worldId/admin/notifications/overview`.
- `GET /worlds/:worldId/admin/notification-events`.
- `POST /worlds/:worldId/admin/notification-events/:eventId/retry`.
- `POST /worlds/:worldId/admin/notification-events/archive`.

El destinatario sale de `auth.playerId`; no se acepta `characterId` libre. Toda
consulta filtra mundo y personaje. Las mutaciones exigen CSRF y las rutas
administrativas exigen el resolver de administración. Contrato:
`docs/api/NOTIFICATIONS_OPENAPI.yaml`.

## 6. Interfaz del teléfono

- Campana con badge, app Avisos dentro del dock, no un teléfono paralelo.
- Bandeja cronológica, filtros Todas/No leídas y categorías.
- Estados de carga, vacío, error y desconexión.
- Detalle con antigüedad, expiración, prioridad y origen.
- Marcar una, varias o todas; archivar; abrir origen.
- Preferencias con temas obligatorios no silenciables.
- Badge del chat y badge de la bandeja son independientes.
- `NotificationStore` visual de UI-001/UI-002 sigue siendo la cola efímera de
  avisos emergentes; `inboxStore` consume la API persistente.
- Al abrir Avisos se fuerza `syncNew()` para no esperar el sondeo de 15 s.
- Responsive verificado en 360×640, 768×1024 y 1280×720.

## 7. Pruebas y evidencia

| Prueba | Comando | Resultado |
|---|---|---|
| Build de todos los workspaces | `npm run build` | PASS |
| Typecheck | `npm run typecheck` | PASS |
| Lint | `npm run lint` | PASS |
| Formato | `npm run format:check` | PASS |
| Workspaces | `npm test` | **443/443 PASS** |
| Escáner de secretos | `npm run test:tools` | **8/8 PASS** |
| Laboratorio de notificaciones | `npm run test:notifications` | **26/26 PASS** |
| Laboratorio NPC (fencing, necesidades, economía, instituciones) | `npm run test:npc` | **16/16 PASS** |
| Migraciones | `npm run test:migrations` | **0016 → 0022 PASS** |
| E2E navegador | `npm run test:e2e` | PASS |
| PostgreSQL real | laboratorio y E2E | PASS |

El laboratorio usa PostgreSQL 17.12 real y cubre: dos jugadores y un tercero,
solicitud/aceptación, chat privado, bloqueo, menciones parciales, silencio por
conversación, compra estatal, venta Revolico, conversión CADECA, moderación,
misiones, preferencias, avisos obligatorios, expiración de 24 h, carrera de dos
despachadores, reintento del mismo evento, API HTTP con aislamiento, archivado,
dead-letter y persistencia al cerrar y reabrir pools.

El E2E de dos jugadores añade:

- B recibe el aviso persistente del mensaje de chat de A.
- A no recibe una copia de su propio mensaje.
- B abre el aviso y navega al mensaje original.
- La notificación leída sigue en PostgreSQL después de reiniciar la API.
- El socket de B se cierra al bloquear y la conversación desaparece para ambos.

Artefactos: `test:all` en `artifacts/e2e/mxghb0r6_3ppn/`; E2E final en
`artifacts/e2e/mxghb0r6_3ppn/`
(tres viewports y `two-player/summary.json`).
La validación final se ejecutó con los tres tamaños y el escenario de dos
jugadores en la misma corrida (`npm run test:all` → EXIT 0), junto con las
correcciones de saciedad y cercado de leases NPC de la auditoría final.

## 8. Seguridad revisada

- Aislamiento entre jugadores y entre mundos en repositorio, servicio y rutas.
- IDs ajenos devuelven 404/403 sin revelar contenido.
- Destinatario resuelto en servidor; bloqueo revalidado en el despacho.
- HTML, controles y URLs externas rechazados; `action_url` solo rutas internas.
- Límite de ritmo y deduplicación para evitar ráfagas.
- Los anuncios oficiales conservan el actor administrativo; no se atribuyen a
  un personaje.
- No se exponen correo, teléfono, nombre real, tokens ni datos internos en
  payloads ni en la API de perfiles.

## 9. Limitaciones y bloqueos

1. **Instituciones sociales avanzadas:** PARTIAL. Existen `institution` y
   `institution_member` con roles y API de lectura; no existen canales de
   institución, gobierno interno ni presupuesto ejecutado.
2. **Reembolsos y rechazos:** PLANNED. No existen como operaciones económicas.
3. **Eventos del mundo y difusión administrativa general:** PLANNED.
4. **Canales territoriales:** PLANNED. `test_only` no se habilita.
5. **PWA offline:** PARTIAL. Se conserva presentación/lectura local; las
   operaciones económicas y sensibles no se ejecutan offline.
6. **WebSocket:** una sola instancia, sin bus distribuido ni sticky routing. La
   bandeja no depende de él: HTTP es la fuente de verdad.
7. **Mapa:** el primer barrio sigue siendo contenido `TEST_ONLY`; no es el mapa
   nacional.

## 10. Publicación

- Rama publicada: `feature/notification-system-completion`.
- PR #39 está en **Ready for review** contra `main`; no fusionada.
- No se hizo merge, no se desplegó y `main` no se modificó.
- PR #1, #11, #14 y #38 permanecen abiertas y sin reescritura de historial.
- El estado de GitHub Actions se corrige hasta que la CI de la PR quede en
  verde; si un job no puede pasar por una limitación externa, se documenta el
  fallo concreto en la PR.

## 11. Reproducción

```bash
npm ci
npm run build
npm run typecheck
npm run lint
npm run format:check
npm test
npm run test:notifications
npm run test:npc
npm run test:migrations
E2E_VIEWPORTS=360x640 npm run test:e2e   # iteración rápida
npm run test:e2e                         # tres tamaños + dos jugadores
```
