# Social, comunidad y perfiles

Fuentes canónicas: `../17_SOCIAL_NETWORK_TEXTUAL_CREATOR_ECONOMY.md` y `36_SOCIAL_GRAPH_FRIENDS_GROUPS_CHAT_PARTIES_AND_PROFILES.md`.

Incluye feed, algoritmo, tarjetas públicas compartibles, amistad mutua, bloqueos, grupos, salas de chat textual, fiestas, regalos y ranking provincial. Dinero, ahorro, deuda, ubicación exacta y PII son privados por defecto. Todo chat requiere moderación, reportes y política de retención.


## Implementación backend actual (2026-12-08)

| Capacidad | Estado | Persistencia |
|---|---|---|
| Perfil propio y proyección pública por campo | FUNCIONAL | `game_profile` |
| Solicitud de amistad, aceptación, rechazo y cancelación | FUNCIONAL | `game_friend_request` |
| Amistad bilateral atómica | FUNCIONAL | dos filas en `game_relationship` |
| Bloqueo bidireccional | FUNCIONAL | `game_relationship(kind='blocked')` |
| Visitas únicas por día | FUNCIONAL | `game_profile_visit` |
| Resumen social y vista administrativa | FUNCIONAL | consultas agregadas |
| Feed, grupos, chat, fiestas, dominó y ranking | PENDIENTE | — |

Reglas aplicadas:

- El perfil público nunca incluye correo, teléfono, nombre real, saldo, deuda
  ni ubicación exacta.
- La amistad no se infiere: se crea con dos filas en la misma transacción al
  aceptar una solicitud.
- Un bloqueo impide solicitudes, visitas y relaciones posteriores.
- Las visitas se cuentan una vez por visitante, anfitrión y día UTC.
- La administración solo agrega métricas y puede retirar relaciones con
  auditoría; no edita saldos ni perfiles ajenos.

Endpoints principales:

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
GET  /worlds/:worldId/admin/social/overview
GET  /worlds/:worldId/admin/players/:characterId/social
DELETE /worlds/:worldId/admin/social/relationships/:ownerId/:targetId/:kind
```
