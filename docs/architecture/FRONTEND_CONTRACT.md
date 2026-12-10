# Contrato para el frontend

**Estado:** backend estable para los dominios implementados; los dominios no
implementados se marcan explícitamente.
**Base:** `http://localhost:3000` en local.
**Versionado:** prefijo `/worlds/:worldId`; cambios incompatibles requieren una
versión nueva de contrato.

## 1. Autenticación

El registro crea cuenta y personaje. El login devuelve una sesión opaca.

```http
POST /auth/register
Content-Type: application/json

{"username":"lean","email":"lean@example.invalid","password":"..."}
```

```http
POST /auth/login
Content-Type: application/json

{"identifier":"lean","password":"..."}
```

La sesión se envía como cookie `HttpOnly` `__Host-nemesis_session`; no hay
Bearer token en esta versión. El login también devuelve `csrfToken` y fija la
cookie `__Host-nemesis_csrf`. Las peticiones que cambian estado deben enviar
`X-CSRF-Token` con ese valor. El cliente **nunca** envía `playerId`, saldo,
permisos ni precios: el servidor los deriva de la sesión y de las reglas.

```http
POST /auth/verify-email   {"token":"..."}
GET  /auth/session
POST /auth/logout
GET  /auth/account/private
PUT  /auth/account/private

{"fullName":"Ana María Pérez","phone":"+53 5555 1234"}
```

`GET/PUT /auth/account/private` devuelve `username`, `email`, `emailVerified`,
`fullName` y `phone`. Nombre y teléfono son opcionales (`null` los borra) y
nunca se incluyen en `/auth/session` ni en perfiles públicos. `PUT` exige CSRF
y permite 20 cambios por cuenta y hora.

En desarrollo con `MAIL_TRANSPORT=capture`, el token se lee de
`GET /auth/test/mailbox` (solo fuera de producción). El registro no inicia
sesión: primero se verifica el correo.

## 2. Salud

```http
GET /health/live   -> 200 {"status":"ok",...}
GET /health/ready  -> 200 {"status":"ready",...} | 503 {"status":"not_ready","reason":"..."}
```

## 3. Mundo, posición y movimiento

```http
GET /worlds/:worldId/players/me/position
POST /worlds/:worldId/players/me/movement
If-Match: "<version>"
Idempotency-Key: <8-128 caracteres>
Content-Type: application/json

{"direction":"east","sequence":7}
```

Reglas:

- `If-Match` obligatorio; sin él, `428`.
- `Idempotency-Key` obligatoria; un reintento devuelve el mismo resultado.
- `direction` es `north|south|east|west`; el cliente **no** envía coordenadas.
- El servidor valida tiempo, distancia, colisión, versión y secuencia.
- Respuesta: `worldId`, `playerId`, `x`, `y`, `facing`, `version`,
  `sequence`, `updatedAtMs`; el `ETag` es `"<version>"`.

## 4. Economía

```http
GET  /worlds/:worldId/economy/me
POST /worlds/:worldId/economy/transfers
GET  /worlds/:worldId/economy/cadeca/rate
POST /worlds/:worldId/economy/cadeca/quotes
POST /worlds/:worldId/economy/cadeca/conversions
GET  /worlds/:worldId/economy/state-market/products
POST /worlds/:worldId/economy/state-market/purchases
GET  /worlds/:worldId/economy/revolico/listings
POST /worlds/:worldId/economy/revolico/listings
POST /worlds/:worldId/economy/revolico/listings/:listingId/purchases
POST /worlds/:worldId/economy/revolico/listings/:listingId/cancellation
POST /worlds/:worldId/economy/housing/transfers
GET  /worlds/:worldId/economy/admin/overview
GET  /worlds/:worldId/economy/admin/journals/:journalId
POST /worlds/:worldId/economy/admin/adjustments
```

Compra estatal:

```http
POST /worlds/nemesis-cuba/economy/state-market/purchases
Cookie: __Host-nemesis_session=<sesión>
X-CSRF-Token: <csrfToken>
Idempotency-Key: buy-001
Content-Type: application/json

{"productId":"aceite","units":1}
```

```json
{
  "purchaseId": "...",
  "productId": "aceite",
  "units": 1,
  "unitPriceMinor": 12000,
  "taxMinor": 600,
  "totalMinor": 12600,
  "cupBalanceMinor": 2400,
  "replayed": false
}
```

Los importes son enteros en unidades menores. El frontend solo formatea; no
calcula impuestos ni saldos.

## 5. Vida, reloj e inventario

```http
GET  /worlds/:worldId/world-clock
GET  /worlds/:worldId/players/me/life
POST /worlds/:worldId/players/me/rest
GET  /worlds/:worldId/players/me/inventory
```

`GET .../life` devuelve energía, saciedad (`hunger`, donde 100 = completamente
saciado y 0 = hambre extrema), ánimo, la ventana de siesta y `worldTimeMs` del
personaje. El tiempo activo reduce la saciedad; la siesta no la consume. Durante
la siesta, `worldTimeMs` no avanza para ese personaje. `POST .../rest` inicia una
siesta de 30 s; repetirlo mientras está activa devuelve la misma ventana sin
duplicar la recuperación.

```json
{
  "worldId": "nemesis-cuba",
  "characterId": "...",
  "energy": 65,
  "hunger": 92,
  "mood": "bien",
  "siesta": {"startedAtMs": 1796737000000, "endsAtMs": 1796737030000},
  "version": 3,
  "worldTimeMs": 1796737000000
}
```

El inventario devuelve solo unidades del personaje autenticado:

```json
{
  "worldId": "nemesis-cuba",
  "characterId": "...",
  "items": [
    {"productId": "pan", "displayName": "Pan (unidad)", "category": "alimentos", "unit": "u", "units": 2, "version": 1}
  ]
}
```

Administración (requiere `ADMIN_TOKEN`; sin él responde 403):

```http
GET  /worlds/:worldId/admin/audit?limit=50&offset=0
POST /worlds/:worldId/admin/world-clock/pause   {"reason":"evento"}
POST /worlds/:worldId/admin/world-clock/resume
Authorization: Bearer <ADMIN_TOKEN>
```

## 6. Red social

```http
GET  /worlds/:worldId/players/me/profile
PUT  /worlds/:worldId/players/me/profile
GET  /worlds/:worldId/players/:characterId/profile
GET  /worlds/:worldId/players/search?q=<2-40>&limit=20
GET  /worlds/:worldId/players/me/friends
POST /worlds/:worldId/players/me/friend-requests
GET  /worlds/:worldId/players/me/friend-requests?direction=incoming|outgoing
POST /worlds/:worldId/players/me/friend-requests/:requestId/accept
POST /worlds/:worldId/players/me/friend-requests/:requestId/reject
POST /worlds/:worldId/players/me/friend-requests/:requestId/cancel
POST /worlds/:worldId/players/:characterId/visit
GET  /worlds/:worldId/players/me/social-summary
```

Perfil propio:

```json
{
  "worldId": "nemesis-cuba",
  "characterId": "...",
  "name": "lean",
  "bio": "Mecánico del barrio",
  "city": "La Habana",
  "province": "La Habana",
  "occupation": "mecánico",
  "avatarKey": "avatar-mecanico",
  "visibility": {"bio": true, "city": false, "occupation": true, "avatar": true},
  "version": 1,
  "updatedAt": "2026-12-08T00:00:00.000Z"
}
```

`PUT` acepta `bio`, `city`, `province`, `occupation`, `avatarKey`, `showBio`,
`showCity`, `showOccupation` y `showAvatar`. `null` borra un campo; omitirlo no
lo cambia. El perfil público **omite** los campos ocultos y nunca devuelve
correo, teléfono, nombre real, saldos, deuda ni ubicación exacta.

Búsqueda de personas: devuelve solo `characterId`, `name`, `username` y los
campos públicos del perfil. Excluye al propio personaje y a otros mundos; nunca
devuelve correo, teléfono, nombre real, saldos ni ubicación exacta. `relationship`
es `friend|neighbor|blocked|null`; `requestPending` indica una solicitud
pendiente en cualquier sentido. El frontend usa esto para encontrar a la otra
persona sin pedirle que comparta el UUID. La búsqueda está limitada a **30
peticiones por jugador y minuto**; al agotarse responde `429 rate_limited`.

Solicitud:

```http
POST /worlds/nemesis-cuba/players/me/friend-requests
Content-Type: application/json

{"targetId":"<uuid del personaje>","message":"¿Nos agregamos?"}
```

`message` es **opcional**; si se omite, la solicitud se crea igual. Si viene,
debe ser texto no vacío dentro del límite. La solicitud es idempotente en la
misma dirección. El destinatario acepta o
rechaza; aceptar crea la amistad bilateral en una transacción. Un bloqueo
bidireccional impide solicitudes y visitas. Las visitas se cuentan una vez por
día UTC.

Administración (requiere `ADMIN_TOKEN`):

```http
GET    /worlds/:worldId/admin/social/overview
GET    /worlds/:worldId/admin/players/:characterId/social
DELETE /worlds/:worldId/admin/social/relationships/:ownerId/:targetId/:kind
```

La vista administrativa agrega métricas; no edita perfiles ni saldos. La
eliminación de una relación queda en `game_audit_log`.

## 6b. Chat multinivel

Contrato OpenAPI: `docs/api/CHAT_OPENAPI.yaml`.

```http
GET  /worlds/:worldId/chat/conversations
POST /worlds/:worldId/chat/private                 {"targetId":"<uuid>"}
GET  /worlds/:worldId/chat/conversations/:id
GET  /worlds/:worldId/chat/conversations/:id/messages?afterSeq=0&limit=50
POST /worlds/:worldId/chat/conversations/:id/messages
     Idempotency-Key: <clave estable>
     {"body":"Hola"}
POST /worlds/:worldId/chat/conversations/:id/read  {"seq":12}
POST /worlds/:worldId/chat/conversations/:id/mute  {"until":"2026-12-09T00:00:00.000Z"}
POST /worlds/:worldId/chat/conversations/:id/messages/:messageId/report
     {"reason":"contenido ofensivo"}
```

Respuesta de conversación:

```json
{
  "conversationId": "...",
  "worldId": "nemesis-cuba",
  "kind": "private",
  "scopeId": "<uuid>:<uuid>",
  "title": null,
  "status": "active",
  "lastSeq": 12,
  "lastReadSeq": 10,
  "unreadCount": 2,
  "mutedUntil": null,
  "role": "member"
}
```

Mensaje:

```json
{
  "messageId": "...",
  "conversationId": "...",
  "senderId": "...",
  "senderKind": "player",
  "senderName": "lean",
  "adminId": null,
  "seq": 12,
  "body": "Hola",
  "createdAt": "2026-12-08T12:00:00.000Z",
  "deletedAt": null
}
```

WebSocket: `GET /ws/chat?worldId=nemesis-cuba` con la misma cookie/sesión y
un `Origin` autorizado (`APP_ORIGIN`). El cliente envía
`{"type":"subscribe","conversationId":"...","afterSeq":10}` y recibe
`subscribed` con backlog, `hasMore` y luego `message` por cada mensaje
confirmado. Los mensajes del backlog y los que lleguen durante la suscripción
se deduplican por `(conversationId, seq)`. Si `hasMore` es `true`, el cliente
reenvía `subscribe` con `afterSeq` de la última secuencia recibida hasta
terminar el backlog. El servidor guarda el `subscribe` que llegue mientras
termina de resolver la sesión, de modo que el primer mensaje del cliente no se
pierde. Si se reconecta, repite `afterSeq`; el historial se puede recuperar por
HTTP con `?beforeSeq=` para cargar hacia atrás. El servidor cierra con
`1008 session_revoked` si la sesión deja de ser válida.

El cliente de referencia (`useChatSocket`) reintenta con backoff y, mientras el
socket no esté `live`, reconcilia por HTTP cada 4 s, al volver a la pestaña y al
recuperar la red. Mantiene estado, mensajes vistos y pendientes por
conversación; una respuesta o `subscribed` de otra conversación no puede
actualizar la activa. `ChatApp` conserva mensajes, borradores y estado de envío
por hilo y descarta respuestas tardías. La lista de conversaciones se refresca cada 10 s; si la
conversación activa deja de estar autorizada (bloqueo o pérdida de amistad), se
descarta y se cierra el socket.

Reglas visibles para el frontend:

- `read_only`: mostrar composer deshabilitado; `test_only`: solo en desarrollo.
- Un privado exige amistad bilateral aceptada; una solicitud pendiente no
  habilita el chat. Si se pierde la amistad, el privado deja de listarse.
- `unreadCount` excluye los mensajes propios y los retirados.
- `chat_blocked`, `chat_muted`, `rate_limited` y `idempotency_conflict` tienen
  mensajes de UI distintos.
- `senderKind: "admin"` es un aviso oficial, no un personaje; mostrarlo con
  identidad administrativa y no permitir responder como si fuera un par.
- Un `401` en cualquier llamada del teléfono debe cerrar la sesión local una
  sola vez y volver a la pantalla de autenticación; no dejar la UI aparentando
  estar autenticada.
- El cliente nunca envía `senderId`, `worldId`, `seq` ni estado de moderación.
- No hay chat global abierto: el canal nacional es de avisos y solo lectura.
- El frontend no debe mostrar canales municipales/provinciales reales hasta
  que el backend los abra; hoy son `test_only`.

### Notificaciones (PR #39, pendiente de integración)

La PR #39 añade una bandeja persistente con outbox. No forma parte del
contrato activo de esta rama. Cuando se integre, la bandeja será una app del
teléfono (no un segundo `PhoneShell`) y conservará su propio endpoint. El plan
file por file está en `docs/architecture/NOTIFICATIONS_INTEGRATION_PLAN.md`.

Administración:

```http
GET  /worlds/:worldId/admin/chat/overview
GET  /worlds/:worldId/admin/chat/reports?status=open
POST /worlds/:worldId/admin/chat/reports/:id/resolve
POST /worlds/:worldId/admin/chat/moderation
POST /worlds/:worldId/admin/chat/announcements
POST /worlds/:worldId/admin/chat/channels
GET  /worlds/:worldId/admin/chat/conversations/:id/members
Authorization: Bearer <ADMIN_TOKEN>
```

## 7. NPC

```http
GET  /worlds/:worldId/npcs
GET  /worlds/:worldId/npcs/:npcId
PUT  /worlds/:worldId/admin/npcs/:npcId
POST /worlds/:worldId/admin/npcs/:npcId/decide
POST /worlds/:worldId/admin/npcs/:npcId/apply
GET  /worlds/:worldId/admin/npcs/:npcId/decisions?limit=20
```

Los dos primeros exigen sesión de jugador. Los cuatro de administración exigen
`Authorization: Bearer <ADMIN_TOKEN>`. El cuerpo de creación incluye
`displayName` y `state` (forma de `NpcState` de `@nemesis/npc`). `decide` recibe
`perception` y **no ejecuta** la acción; `apply` valida y aplica una acción
permitida con bloqueo optimista. Las decisiones quedan en `npc_decision_log`.

## 7. Misiones

```http
GET  /worlds/:worldId/players/me/missions
POST /worlds/:worldId/players/me/missions/:missionId/claim
GET  /worlds/:worldId/admin/missions
PUT  /worlds/:worldId/admin/missions/:missionId
```

El jugador ve `current`, `target`, `completed`, `claimStatus` y `journalId`. El
reclamo solo se concede si el servidor verifica la condición contra hechos
persistidos. Repetirlo devuelve el mismo diario y no duplica la recompensa. La
recompensa se congela en `game_mission_claim`; cambiar la definición después no
altera reclamos históricos. La administración exige `ADMIN_TOKEN`.

Condiciones soportadas: `purchase_count`, `siesta_count`, `movement_count` e
`inventory_units` (con `productId`). `rewardCupMinor` es configurable; `0`
significa misión sin pago y no crea asiento.

## 8. Eventos

```http
GET /worlds/:worldId/events?limit=50
```

Devuelve el log durable y encadenado de `runtime_events` en orden descendente.
Cada elemento incluye `sequence`, `type`, `version`, `producer`, `subject`,
`tick`, `payload`, `hash` y `recordedAt`. Es de solo lectura: el cliente no
emite eventos de dominio. Requiere sesión y mundo autorizado.

## 9. Social

```http
GET    /worlds/:worldId/players/me/relationships
PUT    /worlds/:worldId/players/me/relationships/:targetId   {"kind":"friend"}
DELETE /worlds/:worldId/players/me/relationships/:targetId?kind=friend
```

Las relaciones son unidireccionales y explícitas. `kind` admite `friend`,
`neighbor` y `blocked`. No se puede crear una relación con uno mismo. Repetir el
`PUT` incrementa la versión y no duplica la fila. Crear y eliminar dejan
auditoría. La amistad mutua requiere dos filas, una por cada personaje.

## 10. Políticas (solo administración)

```http
GET  /worlds/:worldId/admin/policies?status=active
POST /worlds/:worldId/admin/policies/:policyId
POST /worlds/:worldId/admin/policies/:policyId/:version/activate
POST /worlds/:worldId/admin/policies/evaluate
```

Crear una política genera una versión `draft`; activarla retira la anterior. La
evaluación devuelve una traza con `policyId`, `version`, `priority`, `matched`,
`decision` (`allow`/`deny`/`abstain`), `assignments` y `reason`. Es una
herramienta de administración: no ejecuta pagos ni cambios de estado por sí
sola. Todas las rutas exigen `ADMIN_TOKEN`.

## 11. Errores

Formato estable:

```json
{"error":"insufficient_funds","reason":"..."}
```

| HTTP | Código | Acción del cliente |
|---|---|---|
| 400 | `invalid_request` | corregir payload |
| 401 | `unauthenticated` | iniciar sesión |
| 403 | `forbidden` | no reintentar |
| 404 | `world_not_found` / `account_not_found` | corregir ruta |
| 409 | `idempotency_conflict` | no reutilizar la clave |
| 428 | `precondition_required` | enviar `If-Match` |
| 429 | `rate_limited` | esperar |
| 503 | `world_not_bootstrapped` | reintentar tras arranque |

## 12. Dominios aún sin contrato

- personajes múltiples y editor visual;
- alimentación y enfermedades (la vida y la siesta ya tienen contrato);
- reputación, visitas, grupos y juegos sociales;
- producción, empresas y nómina;
- gobierno y motor de políticas;
- pagos reales (desactivados por diseño).

El frontend no debe inventar estos endpoints ni leer tablas directamente.

## 13. OpenAPI

La especificación viva se genera a partir de las rutas Fastify. Mientras no se
publique un `openapi.json` versionado, este documento y las pruebas de contrato
de `services/api/src/app.test.ts`, `services/api/src/game.test.ts`,
`services/api/src/npc.test.ts`, `services/api/src/missions.test.ts`,
`services/api/src/events.test.ts`, `services/api/src/social.test.ts`,
`services/api/src/social-network.ts` (cubierto por `tools/game-core/run.mjs`) y
`services/api/src/policies.test.ts` son la referencia ejecutable. Cualquier
nuevo endpoint debe añadir su prueba y actualizar esta tabla.


## 14. Salud y alias estables (2026-12-08)

| Método | Ruta | Uso |
|---|---|---|
| GET | `/health` y `/health/live` | liveness; no consulta la base |
| GET | `/ready` y `/health/ready` | readiness; base + migraciones |

El frontend debe usar `/health/live` para saber si el proceso responde y
`/health/ready` antes de enviar tráfico de juego. `503` incluye un `reason`
enumerado; nunca la cadena de conexión.

Las relaciones sociales exigen que el destinatario sea un personaje real del
mismo mundo. Un UUID inexistente o de otro mundo devuelve
`relationship_target_not_found`; un bloqueo impide amistad o vecindad en ambas
direcciones y elimina las relaciones amistosas previas. El cliente no puede
inventar `targetId`.


## 15. Experiencia web actual (2026-12-07)

La web `apps/web` ya no es solo un shell de autenticación. Implementa un
teléfono jugable en React 19 con estas apps:

| App | Datos reales que usa |
|---|---|
| Inicio | sesión, reloj, vida, cartera, resumen social |
| Gente | perfil, búsqueda de personas, solicitudes, amistad, visitas |
| Mensajes | conversaciones, historial paginado, envío, lectura y WebSocket |
| El mundo | reloj, posición, siesta, canvas Phaser y eventos |
| Economía | cartera, CADECA, bodega estatal y Revolico |
| Inventario | unidades del personaje |
| Misiones | progreso y reclamo idempotente |
| Perfil | edición con versión optimista y visibilidad por campo |

Flujo de dos jugadores:

1. Cada persona registra una cuenta; el registro crea su personaje.
2. En desarrollo, la propia UI lee `GET /auth/test/mailbox` y verifica el
   correo local con un botón; en producción se usa el enlace real.
3. En Gente, una persona busca a la otra por nombre de personaje o usuario.
4. Envía la solicitud; la otra la acepta.
5. Desde la ficha de amistad se abre el privado. El canal nacional es de solo
   lectura y se muestra como aviso oficial.
6. Los mensajes llegan por `ws://<host>/ws/chat?worldId=...`; Vite proxy
   reenvía `/ws` al API en desarrollo.

La UI no calcula precios, impuestos, saldos, permisos ni secuencias. Muestra lo
que devuelve el servidor y deshabilita acciones cuando el contrato indica
`solo lectura`, bloqueo o falta de amistad. El tipo de cambio y los importes
viajan en unidades menores; el formateo es solo visual.

El E2E de Chromium entra, verifica, inicia sesión, abre **Mundo**, mueve el
personaje con teclado y táctil, recarga y comprueba que la posición persistida
coincide con la del servidor. También comprueba que al cambiar de app queda un
solo canvas de Phaser, que la escena oculta no acepta input y que al volver se
conserva el mismo motor.

El escenario de dos jugadores usa dos contextos aislados y valida registro,
verificación, login, búsqueda, solicitud sin mensaje, aceptación, amistad,
chat privado, badge de no leídos, lectura, mensajes en vivo por WebSocket,
recarga, logout/login, reinicio de API, bloqueo, desbloqueo y límite de
búsqueda. Los `data-testid` estables (`session-user`, `nav-world`, `nav-social`,
`nav-chat`, `logout-button`, `movement-status`, `hud-metrics`, `social-app`,
`chat-app`, `chat-socket-status`, `conversation-<id>`, `search-result-<id>`,
`friend-<id>`, `block-<id>`) forman parte del contrato de pruebas, no de la API
pública.

## 16. Contenido territorial y escenas (tercera pasada, 2026-12-10)

El frontend consume dos paquetes estáticos validados en la construcción, nunca
un endpoint territorial nuevo. El catálogo administrativo y el contenido
jugable son fuentes distintas y no se mezclan.

| Elemento | Contrato |
|---|---|
| Catálogo administrativo | `apps/web/src/territory/data/cuba-territories.json`, formato `nemesis.territory-client/1`; 184 registros sin geometría |
| Contenido jugable | `apps/web/src/game/territory/data/playable-scenes.json`, formato `nemesis.playable-scenes/1`; 4 escenas, 3 plantillas |
| Autoría | `tools/world-content/content/playable-scenes/scenes.json`; el navegador no lee esta carpeta |
| Validación | Un solo validador en `packages/domain/src/scene.ts`; el renderizador y el exportador lo importan |
| Integridad | `contentHash` SHA-256 y `contentVersion`; `npm run territory:check` y `npm run scenes:check` fallan ante deriva |
| Identificadores | `id` estables; el código administrativo es referencia, nunca clave |
| Ubicación actual | Autoridad del servidor (`/players/me/position`). El cliente no la escribe ni la deduce del catálogo |
| Origen del personaje | `character.origin_territory_id` (nullable), FK a `origin_territory_reference` (migración `0024`) |
| API de origen | `GET /auth/character/origin`; `PUT /auth/character/origin` con sesión, cookie CSRF y `x-csrf-token` |
| Inmutabilidad | Sin origen: se establece. Misma selección: `200` idempotente. Origen distinto: `409 origin_already_set`. No mueve al personaje |
| Tipos de origen | `OriginTerritoryId` (16 ids) en `@nemesis/domain`, usado por API, `authApi.ts`, `originApi.ts` y el selector |
| Tipos de contenido | `ContentTerritoryId` (183 ids administrativos) en `@nemesis/domain`; una escena puede referenciar provincia, municipio especial o municipio. Nunca se usa como origen |
| Integridad del paquete | `verifyPlayableSceneBundle` comprueba formato `nemesis.playable-scenes/1`, versión mayor, ids únicos y SHA-256 recalculado. Un JSON manipulado se rechaza |
| Onboarding | Paso obligatorio antes del mundo cuando `originTerritoryId` es `null`; sin origen no se monta `PhoneShell` |
| Límite de cambios | **No existe** un límite de 20 modificaciones por hora del origen. El origen no se cambia desde el juego |

La tabla `origin_territory_reference` es una lista cerrada de autorización del
origen, no el catálogo administrativo ni contenido jugable. PostgreSQL rechaza
por clave foránea un municipio subordinado o un id inventado aunque la
escritura no pase por la API.

Referencia completa: `docs/world-content/CLIENT_INTEGRATION.md`.

## 17. Cuarta pasada: consolidación (2026-12-10)

- El conflicto de origen se detecta por `ApiError.code === 'origin_already_set'`;
  nunca por el texto traducido. El cliente consulta `GET /auth/character/origin`,
  muestra el origen realmente guardado y solo permite continuar con ese valor.
- `OriginTerritoryId` y `ContentTerritoryId` son contratos distintos. La lista de
  contenido se genera con `tools/world-content/src/territory-ids-gen.mjs` desde
  el catálogo validado y se comprueba con `npm run territory:check`.
- Los cinco perfiles `ECONOMY`…`LUXURY` resuelven `prefabId`, `footprintId`,
  `interiorTemplateId` y huella de colocación. Los prefabs están registrados como
  placeholder `draft`; no hay arte aprobado.
- La publicación del paquete exige la cadena Escena → Arquetipo → Prefab → Asset
  registrado → Licencia → Estado.
- `npm run territory:parity` compara los 184 ids y el hash con el catálogo de
  PR #44 cuando está presente.
- El sobre de escenas incluye `status` (`draft`, `review`, `published`,
  `verified`, `retired`); la cobertura deriva de ahí y de `synthetic`.
