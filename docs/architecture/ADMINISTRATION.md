# Administración y soporte

**Estado:** backend operativo para economía, mundo, NPC, misiones, políticas y
red social. El panel visual (`apps/admin`) sigue siendo una etapa posterior.

## 1. Principio de autorización

La administración es deny-by-default. Sin `ADMIN_TOKEN` configurado, el
servidor usa `DenyAllAdminResolver` y todos los endpoints administrativos
responden `403`. Un token de jugador nunca concede permisos de administración.

Las operaciones administrativas que cambian estado deben:

1. validar el cuerpo y el mundo;
2. exigir un actor administrativo resoluble;
3. ejecutar la operación en el servicio dueño del dato;
4. registrar la acción en `game_audit_log`;
5. devolver un resultado verificable, no una promesa de éxito.

## 2. Superficie actual

| Dominio | Endpoint | Servicio dueño |
|---|---|---|
| Auditoría | `GET /worlds/:worldId/admin/audit` | `game_audit_log` |
| Reloj | `POST /worlds/:worldId/admin/world-clock/pause` | `GameStore` |
| Reloj | `POST /worlds/:worldId/admin/world-clock/resume` | `GameStore` |
| NPC | `PUT /worlds/:worldId/admin/npcs/:npcId` | `NpcStore` |
| NPC | `POST /worlds/:worldId/admin/npcs/:npcId/decide` | `NpcStore` |
| NPC | `POST /worlds/:worldId/admin/npcs/:npcId/apply` | `NpcStore` |
| NPC | `GET /worlds/:worldId/admin/npcs/:npcId/decisions` | `NpcStore` |
| Misiones | `PUT /worlds/:worldId/admin/missions/:missionId` | `GameStore` |
| Políticas | `POST /worlds/:worldId/admin/policies/:policyId` | `PolicyStore` |
| Políticas | `POST /worlds/:worldId/admin/policies/:policyId/:version/activate` | `PolicyStore` |
| Políticas | `POST /worlds/:worldId/admin/policies/evaluate` | `PolicyStore` |
| Economía | `GET /worlds/:worldId/economy/admin/overview` | `EconomyStore` |
| Economía | `GET /worlds/:worldId/economy/admin/journals/:journalId` | `EconomyStore` |
| Economía | `POST /worlds/:worldId/economy/admin/adjustments` | `EconomyStore` |
| Social | `GET /worlds/:worldId/admin/social/overview` | `SocialStore` |
| Social | `GET /worlds/:worldId/admin/players/:targetId/social` | `SocialStore` |
| Social | `DELETE /worlds/:worldId/admin/social/relationships/:ownerId/:targetId/:kind` | `SocialStore` |
| Chat | `GET /worlds/:worldId/admin/chat/overview` | `ChatStore` |
| Chat | `GET /worlds/:worldId/admin/chat/reports` | `ChatStore` |
| Chat | `POST /worlds/:worldId/admin/chat/reports/:reportId/resolve` | `ChatStore` |
| Chat | `POST /worlds/:worldId/admin/chat/moderation` | `ChatStore` |
| Chat | `POST /worlds/:worldId/admin/chat/announcements` | `ChatStore` |
| Chat | `POST /worlds/:worldId/admin/chat/channels` | `ChatStore` |
| Chat | `POST /worlds/:worldId/admin/chat/conversations/:conversationId/members` | `ChatStore` |

## 3. Límites deliberados

- La administración social **no** edita perfiles ajenos ni saldos. Solo agrega
  métricas y retira relaciones, dejando auditoría.
- Los ajustes económicos exigen motivo, categoría e idempotencia; se contabilizan
  como diario y no como mutación directa de saldo.
- Un agente de IA no puede activar políticas ni ejecutar ajustes por sí mismo.
  Sus propuestas quedan como decisiones y requieren un actor autorizado.
- Los datos privados de la cuenta (correo, teléfono, nombre completo) no se
  incluyen en las vistas administrativas de juego.

## 4. Operación local

```bash
npm run build -w @nemesis/api
ADMIN_TOKEN='token-local-de-32-caracteres-o-mas' npm run start -w @nemesis/api
curl -H "Authorization: Bearer $ADMIN_TOKEN" \
  http://localhost:3000/worlds/nemesis-cuba/admin/social/overview
```

El paquete `@nemesis/api` solo expone `start` (`node dist/server.js`); no existe
un script `dev` ni `dev:api` en ningún workspace. Para desarrollo local completo
consulta [`../operations/LOCAL_DEVELOPMENT.md`](../operations/LOCAL_DEVELOPMENT.md).

El token no se guarda en el repositorio. En producción se inyecta como secreto
del runtime (Cloudflare/VPS) y se rota fuera de banda.

## 5. Pendiente

- Panel visual de administración y soporte.
- Roles administrativos granulares y segundo factor.
- Alertas automáticas de anomalías económicas.
- Retención y moderación de chat: implementadas en el backend (migraciones
  `0016` y `0019`, rutas `/worlds/:worldId/admin/chat/*`); falta la superficie
  visual en el panel.
