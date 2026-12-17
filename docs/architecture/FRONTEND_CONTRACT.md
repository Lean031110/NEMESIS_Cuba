# Contrato para el frontend

**Estado:** snapshot de contratos HTTP expuestos por el backend de `main` al corte 2026-12-17. Las reglas de producto aprobadas pueden haber supersedido comportamientos heredados; no usar este documento por sí solo para definir el comportamiento objetivo.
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
```

En desarrollo con `MAIL_TRANSPORT=capture`, el token se lee de
`GET /auth/test/mailbox` (solo fuera de producción). El registro no inicia
sesión: primero se verifica el correo.

## 2. Salud

```http
GET /health/live   -> 200 {"status":"ok",...}
GET /health/ready  -> 200 {"status":"ready",...} | 503 {"status":"not_ready","reason":"..."}
```

## 3. Mundo, posición y movimiento

**Contrato actualmente implementado (P2):** el cliente envía una intención cardinal. No acepta un destino libre ni una posición final.

```http
GET /worlds/:worldId/players/me/position
POST /worlds/:worldId/players/me/movement
If-Match: "<version>"
Idempotency-Key: <8-128 caracteres>
Content-Type: application/json

{"direction":"east","sequence":1}
```

Reglas del contrato actual:

- If-Match fuerte obligatorio; sin él, 428; versión obsoleta, 412.
- Idempotency-Key obligatoria; un reintento idéntico reproduce la respuesta sin desplazar dos veces.
- direction solo acepta north | south | east | west; la secuencia debe ser la siguiente.
- El servidor valida identidad, velocidad, tiempo, ruta, límites y obstáculos; no confía en el cliente.
- La posición, versión y sequence de respuesta son las confirmadas por el servidor.

**Contrato objetivo aún por implementar:** movimiento por destino de NC-103. La evolución debe ser versionada y permitir que el cliente envíe solo una intención de destino; el servidor calculará/validará la ruta y controlará el progreso. No cambies el contrato actual de forma silenciosa ni documentes coordenadas de destino como si ya estuvieran admitidas. Consulta [WORLD_MOVEMENT_CAMERA_AND_CONTINUOUS_TIME.md](WORLD_MOVEMENT_CAMERA_AND_CONTINUOUS_TIME.md).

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

`GET .../life` devuelve energía, hambre, ánimo, la ventana de siesta y `worldTimeMs`.

**Comportamiento heredado presente en main al corte:** `game-store` conserva `time_offset_ms`/`siesta_world_start_ms` y calcula una vista individual congelada durante la siesta. Esta semántica está obsoleta frente a NC-101/NC-102 y no es la regla objetivo del juego. No crear nuevas dependencias de producto sobre ese offset.

**Contrato objetivo aprobado:** `worldTimeMs` debe representar el mismo reloj mundial continuo para todos los personajes; el tiempo avanza durante siesta, desconexión y mantenimiento. La siesta de 30 s es una actividad del personaje: bloquea movimiento/acciones incompatibles, el mundo y las necesidades continúan y la recuperación se aplica una sola vez al completar. La migración de campos/pausa histórica y la sustitución del contrato de tiempo requieren una migración aditiva contigua y pruebas; no se consideran completadas en main. Fuente normativa: [NC-101–NC-105](WORLD_MOVEMENT_CAMERA_AND_CONTINUOUS_TIME.md) y [doc 07](../07_REAL_TIME_AND_SCHEDULING.md).

`POST .../rest` inicia la ventana de 30 s; repetirlo mientras está activa devuelve la misma ventana sin duplicar la recuperación.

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

**Compatibilidad heredada:** las rutas administrativas históricas de pausa/reanudación que aparecen en ejemplos anteriores no forman parte del contrato objetivo NC-101. El reloj productivo no debe tener operación de pausa. No añadir nuevos consumidores a esas rutas; retirarlas mediante la migración/entrega aprobada, con tests de rechazo y continuidad.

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

Solicitud:

```http
POST /worlds/nemesis-cuba/players/me/friend-requests
Content-Type: application/json

{"targetId":"<uuid del personaje>","message":"¿Nos agregamos?"}
```

La solicitud es idempotente en la misma dirección. El destinatario acepta o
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
se deduplican por `seq`. Si se reconecta, repite `afterSeq`; el historial se
puede recuperar por HTTP con `?beforeSeq=` para cargar hacia atrás. El servidor
cierra con `1008 session_revoked` si la sesión deja de ser válida.

Reglas visibles para el frontend:

- `read_only`: mostrar composer deshabilitado; `test_only`: solo en desarrollo.
- Un privado exige amistad bilateral aceptada; una solicitud pendiente no
  habilita el chat. Si se pierde la amistad, el privado deja de listarse.
- `unreadCount` excluye los mensajes propios y los retirados.
- `chat_blocked`, `chat_muted`, `rate_limited` y `idempotency_conflict` tienen
  mensajes de UI distintos.
- `senderKind: "admin"` es un aviso oficial, no un personaje; mostrarlo con
  identidad administrativa y no permitir responder como si fuera un par.
- El cliente nunca envía `senderId`, `worldId`, `seq` ni estado de moderación.
- No hay chat global abierto: el canal nacional es de avisos y solo lectura.
- El frontend no debe mostrar canales municipales/provinciales reales hasta
  que el backend los abra; hoy son `test_only`.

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
de `services/api/src/app.test.ts`, `services/api/src/game.test.ts` y
`services/api/src/npc.test.ts` y `services/api/src/missions.test.ts` y `services/api/src/events.test.ts` y `services/api/src/social.test.ts` y `services/api/src/policies.test.ts` son la
referencia ejecutable. Cualquier nuevo
endpoint debe añadir su prueba y actualizar esta tabla.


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

## 15. Contenido editorial público (2026-12-10)

El portal lee noticias, anuncios, eventos y novedades del CMS. El cliente no
decide qué está publicado.

```http
GET /public/content/:kind?page=1&pageSize=4&category=<cat>&q=<texto>
GET /public/content/:kind/:slug
```

`kind` ∈ `news`, `announcement`, `event`, `release`. Respuesta de listado:

```json
{
  "items": [{"id":"...","kind":"news","slug":"...","title":"...","summary":"...",
             "bodyHtml":"<p>...</p>","category":"anuncio","tags":[],
             "publishedAt":"2026-12-10T12:00:00.000Z","author":"Equipo",
             "metadata":{"readingMinutes":4},"version":1}],
  "page": 1,
  "hasMore": false
}
```

`bodyHtml` llega saneado por el servidor. El cliente lo muestra tal cual; no
concatena HTML ni Markdown propio. Solo aparecen entradas publicadas o
programadas con fecha vencida. Un borrador responde `404`.

## 16. Administración editorial (2026-12-10)

El panel `/admin` usa una sesión distinta de la del jugador:

```http
POST /admin/auth/login          {"username":"...","password":"...","totp":"123456"}
GET  /admin/auth/session
POST /admin/auth/logout
GET  /admin/overview
GET  /admin/content/:kind
POST /admin/content/:kind
PUT  /admin/content/:kind/:id
POST /admin/content/:id/status  {"status":"published","version":1}
GET  /admin/content/:id/history
GET  /admin/audit
```

Toda mutación exige `Origin` permitido y `x-admin-csrf-token` devuelto por el
login. El servidor aplica versión optimista y responde `409` ante conflicto.
Un token de jugador no concede acceso. Sin `ADMIN_SECRET_KEY`, el panel queda
deshabilitado y no se inventa una clave.
