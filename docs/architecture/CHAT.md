# Chat multinivel

**Estado:** implementado y probado (store + API + WebSocket + moderación).
**Paquete:** `packages/game-store/src/chat.ts`, `services/api/src/chat.ts`.
**Migración:** `0016_chat.sql`, `0017_chat_admin_announcements.sql`.
**Contrato:** `docs/api/CHAT_OPENAPI.yaml`.

## 1. Alcance y decisiones de producto

El chat se separa en tres superficies:

| Superficie | Estado por defecto | Quién escribe |
|---|---|---|
| Privado 1:1 | Habilitado | Ambos miembros |
| Canal nacional (`country/CU`) | Solo lectura | Ninguno; avisos pendientes |
| Canales municipales/provinciales | `test_only`, ocultos | Nadie hasta abrir el territorio |

No hay chat global abierto en producción por defecto. `CHAT_ENABLED` es
`false` en `staging`/`production` salvo activación explícita; en
`development`/`test` es `true`. Los canales `test_only` solo se listan con
`CHAT_TEST_CHANNELS_ENABLED=true` y siguen sin permitir escritura de jugador.

El chat no crea una fuente de verdad paralela: los mensajes viven en
PostgreSQL. El WebSocket es una notificación de mensajes ya confirmados, no
un almacén ni un canal de escritura directa.

## 2. Modelo de datos

```mermaid
erDiagram
  chat_conversation ||--o{ chat_conversation_member : tiene
  chat_conversation ||--o{ chat_message : contiene
  chat_message ||--o{ chat_report : recibe
  chat_conversation ||--o{ chat_moderation_action : audita
  character ||--o{ chat_conversation_member : participa
  character ||--o{ chat_message : envía
```

- `chat_conversation`: `kind` (`private`, `municipality`, `province`,
  `country`, `group`, `event`), `scope_id`, estado y mundo.
- `chat_conversation_member`: rol, `muted_until` y cursor `last_read_seq`.
- `chat_message`: `seq` monotónico por conversación, cuerpo, clave de
  idempotencia y borrado lógico.
- `chat_report`: reporte único por `(mundo, mensaje, reportero)`.
- `chat_moderation_action`: traza de mute, unmute, retirada de mensaje,
  cierre de canal y advertencia.

Todas las referencias a personajes usan `(character_id, world_id)`. Un
personaje de otro mundo no puede participar, reportar ni ser moderado en un
mundo distinto.

## 3. Reglas de servidor

1. El remitente y el mundo salen de la sesión, nunca del cuerpo.
2. La pertenencia se comprueba antes de listar, leer, escribir, reportar o
   marcar leído.
3. `read_only` rechaza escritura; `disabled` oculta la conversación.
4. Un privado exige amistad bilateral aceptada en ambos sentidos; una
   solicitud pendiente no habilita la conversación. Si un sentido desaparece,
   se dejan de listar, leer y enviar mensajes históricos. Un bloqueo
   (`game_relationship.kind='blocked'`) tiene el mismo efecto y el historial
   no se borra.
5. `muted_until > now` impide escribir; el mute propio y el administrativo
   usan la misma columna.
6. Límite de ritmo por conversación y límite global por jugador,
   configurables. El lock de asesoría por jugador serializa envíos entre
   conversaciones para que no se eluda el límite repartiéndolos.
7. Longitud, caracteres de control y enlaces se validan antes de la
   transacción.
8. La clave de idempotencia es única por `(conversación, remitente)`; repetir
   con el mismo cuerpo devuelve el mismo mensaje; con otro cuerpo devuelve
   `idempotency_conflict`.
9. La secuencia se asigna bajo `SELECT ... FOR UPDATE` de la conversación, de
   modo que dos envíos concurrentes no comparten `seq`.
10. El mensaje y su auditoría se confirman en la misma transacción.
11. La retirada es lógica (`deleted_at`); no se borra historial.
12. Un NPC o LLM no puede ejecutar moderación ni publicar avisos sin una
    ruta administrativa autenticada.
13. Un moderador solo puede mutear a miembros existentes; no puede usar
    `mute` para incorporar a un tercero.
14. El contador de no leídos excluye los mensajes propios y los retirados.
15. Los avisos oficiales usan `sender_kind='admin'`, `sender_id NULL` y
    `admin_id`; nunca se hacen pasar por un personaje.

## 4. API HTTP

Todas las rutas de jugador exigen sesión y respetan `worldIds`.

| Método | Ruta | Uso |
|---|---|---|
| GET | `/worlds/:worldId/chat/conversations` | Lista privados y canales visibles con no leídos |
| POST | `/worlds/:worldId/chat/private` | Crea o recupera el privado con `targetId` |
| GET | `/worlds/:worldId/chat/conversations/:id` | Estado de la conversación |
| GET | `/worlds/:worldId/chat/conversations/:id/messages?afterSeq=&beforeSeq=&limit=` | Historial por cursor; `afterSeq` y `beforeSeq` son excluyentes, `hasMore` indica otra página |
| POST | `/worlds/:worldId/chat/conversations/:id/messages` | Envía; `Idempotency-Key` o `idempotencyKey` |
| POST | `/worlds/:worldId/chat/conversations/:id/read` | Marca `seq` leído |
| POST | `/worlds/:worldId/chat/conversations/:id/mute` | Mute propio hasta `until` o desmute con `null` |
| POST | `/worlds/:worldId/chat/conversations/:id/messages/:messageId/report` | Reporta un mensaje |

Administración (token `ADMIN_TOKEN`, denegada por defecto):

| Método | Ruta | Uso |
|---|---|---|
| GET | `/worlds/:worldId/admin/chat/overview` | Contadores agregados |
| GET | `/worlds/:worldId/admin/chat/reports?status=` | Bandeja de reportes |
| POST | `/worlds/:worldId/admin/chat/reports/:id/resolve` | Resuelve con motivo |
| POST | `/worlds/:worldId/admin/chat/moderation` | Mute, retirada, cierre o aviso |
| POST | `/worlds/:worldId/admin/chat/channels` | Crea/actualiza canal territorial |
| GET | `/worlds/:worldId/admin/chat/conversations/:id/members` | Miembros y cursores |
| POST | `/worlds/:worldId/admin/chat/announcements` | Publica un aviso oficial en el canal nacional; exige `Idempotency-Key` |

Errores normalizados: `unauthenticated` (401), `forbidden` (403),
`conversation_not_found`/`message_not_found` (404), `rate_limited` (429),
`chat_blocked`/`conversation_read_only`/`idempotency_conflict` (409) y
`invalid_request` (400). Los cuerpos no incluyen SQL ni detalles internos.

## 5. WebSocket

`GET /ws/chat?worldId=<world>` con la misma sesión HTTP. El servidor:

1. exige un `Origin` de la lista `APP_ORIGIN`; un origen ausente o ajeno se
   cierra con `1008 origin_forbidden`;
2. valida mundo y sesión;
3. acepta `{"type":"subscribe","conversationId":"...","afterSeq":0}`; si el
   mensaje llega mientras aún se resuelve la sesión, se guarda en un búfer y
   se procesa al terminar, para no perder el primer `subscribe`;
4. comprueba pertenencia con la misma consulta que la API;
5. envía `{"type":"subscribed","lastSeq":N,"messages":[...],"hasMore":bool}`
   con hasta 100 mensajes de backlog; si `hasMore` es `true`, el cliente debe
   reenviar `subscribe` con `afterSeq` igual a la última secuencia recibida.
   El bucle termina cuando `hasMore` es `false` o se alcanza el límite de
   páginas del cliente;
6. publica `{"type":"message","message":{...}}` solo después de confirmar el
   `POST` correspondiente y deduplica por `(conversationId, seq)` con los
   mensajes del backlog;
7. revalida la sesión periódicamente y cierra con `1008 session_revoked` si el
   token se invalida o expira;
8. al bloquear una pareja, `closePair()` marca inactivos los suscriptores de
   ese `scope_id` y comprueba `subscriberActive` antes de enviar el backlog o
   un mensaje. Un cierre 1008 gana la carrera aunque el historial ya esté en
   vuelo.

`ping` responde `pong`. El cliente debe reconectar y reenviar `afterSeq`; el
historial siempre se puede recuperar por HTTP. El cliente de referencia
(`apps/web/src/phone/useChatSocket.ts`) reintenta con backoff y, mientras no
esté `live`, reconcilia por HTTP cada 4 s, al volver a la pestaña y al recuperar
la red. Mantiene `syncStates`, `seen` y `pending` por conversación; un
`subscribed`/mensaje de una conversación anterior no puede actualizar la
activa. `ChatApp` conserva mensajes, borradores y estado de envío por hilo y
descarta respuestas tardías de otra conversación. El hub es en memoria y no se considera durable; en varias instancias se
necesitará un bus (por ejemplo Redis/NATS) o sticky routing, decisión pendiente
de escala.

## 6. Privacidad y seguridad

- No se registra el cuerpo del mensaje en la auditoría; solo identificadores,
  conversación y secuencia.
- Los reportes y acciones de moderación guardan actor administrativo y motivo.
- Los logs no incluyen tokens ni cuerpos completos.
- El cliente no puede fijar `senderId`, `worldId`, `seq`, `createdAt` ni
  estado de moderación.
- El chat no concede ventajas económicas ni premios; no hay pago por escribir.
- No se habilitan canales territoriales reales hasta disponer de una fuente
  de territorio y una decisión de producto.

## 7. Límites actuales

- El hub WebSocket es de una sola instancia; una flota necesita bus o sticky
  routing.
- No hay edición de mensajes, adjuntos, reacciones, hilos ni cifrado
  extremo a extremo.
- La detección automática de abuso y el filtro de contenido son
  responsabilidad de una etapa posterior; la moderación actual es manual y
  auditada.
- El canal nacional sigue en solo lectura para jugadores; los avisos solo se
  publican por la ruta administrativa auditada.

## 8. Pruebas

`tools/game-core/run.mjs` cubre canal nacional, privado idempotente, cursor,
paginación hacia atrás, amistad bilateral, bloqueo, historial no accesible tras
perder amistad, mute, enlaces, longitud, edad de cuenta, límite por
conversación, límite global, ráfaga concurrente, contador de no leídos,
mute sin crear membresías, avisos administrativos, reporte/resolución/retirada,
canales de prueba, API HTTP, autorización de administración, WebSocket con
mensaje confirmado, origen rechazado, revocación de sesión, deduplicación por
secuencia, backlog de más de 100 mensajes con páginas contiguas y carrera
bloqueo/suscripción. `services/api/src/chat.test.ts` prueba que `closePair()`
solo cierra la pareja y que un `publish` posterior no entrega nada;
`services/api/src/chat-websocket.test.ts` prueba la carrera con una promesa
diferida. `tools/e2e/two-player.mjs` añade dos contextos de navegador, primer
`subscribe` temprano, frames WebSocket reales, fallback HTTP, no leídos,
bloqueo/desbloqueo y reinicio de API. `tools/migrations/run.mjs` verifica
`0016 → 0017` sobre datos existentes y el checksum del historial.
