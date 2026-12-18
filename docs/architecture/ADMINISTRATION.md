# Administración y soporte

**Estado:** backend operativo para economía, mundo, NPC, misiones, políticas,
red social y CMS editorial. El panel web `/admin` está implementado en
`apps/web/src/admin` y usa sesión administrativa con MFA y CSRF.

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

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:2949e807a9ad9876fea30c3129666d3430e986e83ef0c7f6bc2caefb027bbd6c -->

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
| Chat | `GET /worlds/:worldId/admin/chat/conversations/:conversationId/members` | `ChatStore` |

<!-- /coderabbit-ai-generated:v1 -->

## 3. Límites deliberados

- La administración social **no** edita perfiles ajenos ni saldos. Solo agrega
  métricas y retira relaciones, dejando auditoría.
- Los ajustes económicos exigen motivo, categoría e idempotencia; se contabilizan
  como diario y no como mutación directa de saldo.
- Un agente de IA no puede activar políticas ni ejecutar ajustes por sí mismo.
  Sus propuestas quedan como decisiones y requieren un actor autorizado.
- Los datos privados de la cuenta (correo, teléfono, nombre completo) no se
  incluyen en las vistas administrativas de juego.

## 4. Panel `/admin` (sesión administrativa)

El panel no reutiliza la sesión de jugador ni `ADMIN_TOKEN`. Tiene su propia
tabla `admin_account`, su propia cookie `__Host-nemesis_admin` y exige TOTP.

| Método | Ruta | Función |
|---|---|---|
| POST | `/admin/auth/login` | usuario, contraseña y TOTP; emite cookie y CSRF |
| GET | `/admin/auth/session` | sesión administrativa actual |
| POST | `/admin/auth/logout` | revoca la sesión |
| GET | `/admin/overview` | métricas agregadas y estado |
| GET/POST | `/admin/content/:kind` | listar y crear noticias, anuncios, eventos y versiones |
| PUT | `/admin/content/:kind/:id` | editar con versión optimista |
| POST | `/admin/content/:id/status` | publicar, programar o archivar |
| GET | `/admin/content/:id/history` | instantáneas editoriales |
| GET | `/admin/audit` | auditoría administrativa |
| GET | `/admin/reports?status=&q=&page=` | reportes privados con búsqueda |
| POST | `/admin/reports/:code` | estado y resolución de un reporte |
| POST | `/admin/reports/:code/notes` | nota interna de un reporte |
| GET/POST | `/admin/debates` | moderar debates y reportes |
| POST | `/admin/suggestions/:id/status` | cambiar estado de una sugerencia |
| GET | `/admin/chat/overview` | resumen de moderación de chat |
| GET | `/admin/chat/reports` | bandeja paginada de denuncias |
| GET | `/admin/chat/reports/:reportId` | expediente de la denuncia |
| POST | `/admin/chat/reports/:reportId/resolve` | resolver una denuncia |
| POST | `/admin/chat/moderation` | advertir, silenciar, retirar o desactivar |
| GET | `/admin/chat/history` | historial auditado de moderación |
| GET | `/admin/chat/conversations` | canales del mundo (sin privados) |
| POST | `/admin/chat/conversations` | crear o actualizar canal |
| GET | `/admin/chat/conversations/:id/members` | miembros y silencios |
| GET | `/admin/players` | búsqueda de personajes por nombre o cuenta |
| GET | `/admin/players/:characterId` | expediente de solo lectura |
| GET | `/admin/security/accounts` | cuentas administrativas y sesiones |
| POST | `/admin/security/accounts/:id/disable` | deshabilitar cuenta y revocar sesiones |
| POST | `/admin/security/accounts/:id/enable` | habilitar cuenta |
| GET | `/admin/security/sessions` | sesiones administrativas vigentes |
| POST | `/admin/security/sessions/:id/revoke` | revocar una sesión ajena |
| GET | `/admin/audit/export` | CSV filtrado; la exportación se audita |
| GET | `/admin/status` | estado del mundo de solo lectura |

Permisos granulares por rol (`deny-by-default`):

| Rol | Permisos |
|---|---|
| `superadmin` | todos, incluido `admin.manage` |
| `moderator` | `moderation.read/write`, `reports.read/write`, `suggestions.read/write` |
| `editor` | `content.read/write/publish`, `audit.read` |
| `auditor` | `moderation.read`, `reports.read`, `suggestions.read`, `content.read`, `audit.read` |

El rol se evalúa en el servidor en cada solicitud; la interfaz solo oculta las
pestañas que el rol no puede leer. Un auditor consulta la bandeja y el
historial, pero no modera. Un moderador no obtiene permisos editoriales ni de
superadministración.

El panel incluye además `Estado del mundo` (`audit.read`), una vista de solo
lectura con API, readiness, migraciones, PostgreSQL, población, comunidad,
economía, chat y últimas acciones. Lo que no tiene fuente real (worker,
scheduler, reloj, colas) se muestra explícitamente como no expuesto.

`Seguridad` (`admin.manage`) lista cuentas y sesiones, permite deshabilitar una
cuenta con revocación de sesiones y revocar sesiones ajenas. Nadie puede
deshabilitarse a sí mismo ni revocar su sesión actual. `Jugadores`
(`moderation.read`) ofrece búsqueda y expediente de solo lectura sin correo ni
perfil privado. La auditoría se puede exportar a CSV con filtros y la propia
exportación queda registrada.

El detalle operativo, la matriz de permisos y las funciones pendientes están en
[ADMIN_OPERATIONS.md](ADMIN_OPERATIONS.md).

Reglas:

- `ADMIN_SECRET_KEY` (32–256 caracteres) cifra los secretos TOTP. Sin ella,
  `/admin` responde deshabilitado; no se genera una clave efímera.
- Las mutaciones exigen `Origin` permitido y `x-admin-csrf-token`.
- La superficie `/admin` limita a 600 solicitudes por minuto e IP.
- La sesión administrativa caduca y se revoca en `logout`; no se guarda en
  `localStorage`.
- Crear el primer administrador:

```bash
ADMIN_PASSWORD='...' ADMIN_SECRET_KEY='...' DATABASE_URL='postgres://...' \
  npm run admin:create -- editora superadmin
```

El comando imprime una sola vez el secreto TOTP y los códigos de recuperación.
No se guardan en el repositorio.

## 5. CMS editorial

El contenido público se sirve desde PostgreSQL, no desde componentes React:

```http
GET /public/content/news?page=1&pageSize=4&category=anuncio&q=portal
GET /public/content/news/:slug
GET /public/content/announcement
GET /public/content/event
GET /public/content/release
```

Solo se publican entradas `published` o `scheduled` con fecha vencida. El
Markdown se convierte a HTML en el servidor y se sanea antes de responder; el
cliente no interpreta HTML propio. Los borradores nunca aparecen en el portal.

Contenido inicial verificado del repositorio:

```bash
DATABASE_URL='postgres://...' npm run content:seed
```

La siembra es idempotente: no sobrescribe entradas ya editadas.

## 6. Operación local

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:3fb4e361bd81f789027901a1eaeaef5f658083cd6ec628cc844a1d0542ace09c -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:e4acfe9eb97b56f88c753186d600060fb39618adc2ee06cfbc20e5ca9ba5c2ad -->

```bash
# Desde la raíz, con DATABASE_URL y ADMIN_TOKEN inyectados en el entorno local.
npm run build
MIGRATIONS_DIR="$PWD/db/migrations" npm run start -w @nemesis/api
```

<!-- /coderabbit-ai-generated:v1 -->

Desde otra terminal con el mismo entorno, consultar `GET /worlds/:worldId/admin/social/overview` con el token de administración. Ver [desarrollo local](../operations/LOCAL_DEVELOPMENT.md).

<!-- /coderabbit-ai-generated:v1 -->

El token no se guarda en el repositorio. En producción se inyecta como secreto
del runtime (Cloudflare/VPS) y se rota fuera de banda.

## 7. Pendiente

- Roles administrativos granulares más allá de `admin`/`superadmin`.
- Alertas automáticas de anomalías económicas.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:601df7d6012aae5d94b5072ce1dbcbacd12f63a56491d01ec82db676faa693ec -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:1f793832ab127b38357671056379652ef9803296b15abf9d28672ebe2ea0277c -->

- Moderación de chat disponible tanto en `/worlds/:worldId/admin/chat/*` (token) como en `/admin/chat/*` (sesión MFA). La interfaz está en `apps/web/src/admin/ChatModeration.tsx`; la retirada es lógica y conserva el historial. Pendiente la política de retención de chat. `0019` aplica a notificaciones.

<!-- /coderabbit-ai-generated:v1 -->
- Adjuntos en reportes: no hay almacenamiento seguro de capturas todavía.

<!-- /coderabbit-ai-generated:v1 -->
