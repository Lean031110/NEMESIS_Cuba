# Centro de administración, moderación y operaciones

**Estado:** implementado en la rama `feature/admin-chat-moderation-center` (2026-12-18).
**Autoridad de autorización:** [ADMINISTRATION.md](ADMINISTRATION.md) y `services/api/src/adminAuth.ts`.
**Autoridad visual:** `packages/design-system/` y [DESIGN_SYSTEM.md](../design/DESIGN_SYSTEM.md).

Este documento describe las herramientas administrativas disponibles, cómo se
autorizan y qué funciones siguen pendientes. No sustituye a `ADMINISTRATION.md`:
lo amplía para la operación diaria.

## 1. Invariantes de seguridad

1. El panel `/admin` usa su propia cuenta, cookie `__Host-nemesis_admin`, TOTP y
   CSRF. Nunca reutiliza la sesión de jugador ni `ADMIN_TOKEN`.
2. `ADMIN_TOKEN` no se envía al navegador, no se guarda en `localStorage` ni en
   cookies legibles. Las rutas históricas con token siguen siendo solo para
   procesos de servidor.
3. Cada ruta declara un permiso. Sin permiso, el servidor responde `403` antes
   de leer o escribir datos.
4. Las mutaciones exigen `Origin` permitido y `x-admin-csrf-token`. Una solicitud
   rechazada no deja efectos: el laboratorio compara filas antes y después.
5. Toda intervención escribe `admin_audit` con actor, rol, acción, objetivo,
   motivo y resultado. Las acciones de chat también escriben `game_audit_log`.
6. No se borran mensajes ni historiales. La retirada de un mensaje es lógica y
   conserva el cuerpo para revisión.
7. Toda la superficie `/admin` tiene un límite de 600 solicitudes por minuto e IP
   (`@fastify/rate-limit`), además del límite de intentos de acceso.

## 2. Superficie administrativa

### 2.1 Moderación de chat (`moderation.read` / `moderation.write`)

| Método | Ruta | Permiso | Función |
|---|---|---|---|
| GET | `/admin/chat/overview` | `moderation.read` | indicadores de reportes y acciones |
| GET | `/admin/chat/reports` | `moderation.read` | bandeja paginada con estado, texto y fechas |
| GET | `/admin/chat/reports/:reportId` | `moderation.read` | expediente con mensaje, conversación y antecedentes |
| POST | `/admin/chat/reports/:reportId/resolve` | `moderation.write` | resolver, descartar o marcar con acción |
| POST | `/admin/chat/moderation` | `moderation.write` | advertir, silenciar, levantar silencio, retirar mensaje, desactivar conversación |
| GET | `/admin/chat/history` | `moderation.read` | historial auditado con actor, objetivo y resultado |
| GET | `/admin/chat/conversations` | `moderation.read` | canales del mundo, sin conversaciones privadas |
| POST | `/admin/chat/conversations` | `moderation.write` | crear o actualizar un canal por tipo e identificador |
| GET | `/admin/chat/conversations/:id/members` | `moderation.read` | miembros, roles y silencios |

Reglas de operación:

- Advertir y silenciar exigen motivo de 3–280 caracteres.
- Silenciar exige duración en minutos dentro del rango permitido por el servicio.
- Retirar un mensaje conserva el cuerpo; repetir la operación responde `404` y no
  crea una segunda acción.
- Desactivar una conversación cambia su estado; no destruye mensajes.
- Un canal nacional (`country`) solo puede ser de solo lectura.
- Las conversaciones privadas no aparecen en la gestión de canales.

### 2.2 Soporte de jugadores (`moderation.read`)

| Método | Ruta | Función |
|---|---|---|
| GET | `/admin/players?q=` | busca personajes por nombre o cuenta (mínimo dos caracteres) |
| GET | `/admin/players/:characterId` | expediente de solo lectura con presencia, silencios, reportes y acciones |

No expone correo, contraseña ni perfil privado. La búsqueda sirve para localizar
al personaje antes de intervenir en Moderación; no modifica nada.

### 2.3 Seguridad administrativa (`admin.manage`)

| Método | Ruta | Función |
|---|---|---|
| GET | `/admin/security/accounts` | cuentas, rol, MFA, sesiones activas y último acceso |
| POST | `/admin/security/accounts/:adminId/disable` | deshabilita la cuenta y revoca sus sesiones |
| POST | `/admin/security/accounts/:adminId/enable` | vuelve a habilitar la cuenta |
| GET | `/admin/security/sessions` | sesiones vigentes, con marca de la actual |
| POST | `/admin/security/sessions/:sessionId/revoke` | revoca una sesión ajena |

Un actor no puede deshabilitarse a sí mismo ni revocar su sesión actual: para eso
está el cierre de sesión normal. Deshabilitar es idempotente en el resultado: la
segunda llamada responde `409` y no duplica la auditoría.

### 2.4 Auditoría y exportación (`audit.read`)

| Método | Ruta | Función |
|---|---|---|
| GET | `/admin/audit` | últimas acciones administrativas paginadas |
| GET | `/admin/content?kind=&status=&page=` | contenido editorial filtrado por tipo y estado |
| GET | `/admin/audit/export?from=&to=&action=` | CSV de hasta 5000 filas, con filtros |

El CSV neutraliza fórmulas (`=`, `+`, `-`, `@`) para que una hoja de cálculo no
las ejecute, y la propia exportación se audita con `admin.audit.export`. Una
navegación procedente de otro sitio (`Sec-Fetch-Site`) se rechaza con `403`;
una fecha sin hora en `to` incluye el día completo.

### 2.5 Reportes del portal (`reports.read` / `reports.write`)

| Método | Ruta | Función |
|---|---|---|
| GET | `/admin/reports?status=&q=&page=` | bandeja de reportes privados con búsqueda por código, título o descripción |
| POST | `/admin/reports/:code` | cambia estado y resolución interna |
| POST | `/admin/reports/:code/notes` | añade una nota interna |

La búsqueda `q` se combina con el filtro de estado. Una resolución no vacía
exige al menos 3 caracteres. Las notas y resoluciones quedan en la auditoría.

### 2.6 Estado del mundo (`audit.read`)

`GET /admin/status` resume API, readiness, migraciones, PostgreSQL, población,
comunidad, economía, chat y últimas acciones. Es de solo lectura. Lo que no
tiene fuente real (worker, scheduler, reloj, colas) se declara **no expuesto**;
no se infiere que un worker esté operativo porque la API responda.

## 3. Matriz de permisos

| Capacidad | `superadmin` | `moderator` | `editor` | `auditor` |
|---|---|---|---|---|
| Resumen | sí | sí | sí | sí |
| Moderación de chat (lectura) | sí | sí | no | sí |
| Moderación de chat (escritura) | sí | sí | no | no |
| Canales de chat | sí | sí | no | solo lectura |
| Jugadores | sí | sí | no | sí |
| Seguridad administrativa | sí | no | no | no |
| Contenido | sí | no | sí | solo lectura |
| Auditoría y exportación | sí | no | sí | sí |
| Estado del mundo | sí | no | sí | sí |

La interfaz oculta pestañas sin permiso, pero la decisión real es del servidor.

## 4. Guías de operación

### Revisar una denuncia

1. Abrir `Moderación de chat` → `Bandeja de reportes`.
2. Filtrar por estado, motivo o fecha.
3. Pulsar `Ver expediente` para leer el mensaje y los antecedentes.
4. Elegir una herramienta. La interfaz pide motivo y muestra una confirmación.
5. Confirmar. El servidor devuelve el resultado y la operación aparece en
   `Historial` y en `Auditoría`.

### Crear o actualizar un canal

1. Abrir `Moderación de chat` → `Canales`.
2. Elegir tipo, identificador y título.
3. Si el tipo es `País`, el estado queda en solo lectura.
4. Guardar. La misma combinación tipo + identificador actualiza el canal.

### Atender un jugador

1. Abrir `Jugadores` y buscar por nombre o cuenta.
2. Revisar presencia, silencio vigente, reportes y últimas intervenciones.
3. Volver a `Moderación` para advertir, silenciar o retirar un mensaje.

### Contener una cuenta administrativa comprometida

1. Abrir `Seguridad`.
2. Deshabilitar la cuenta: se revocan todas sus sesiones.
3. Revisar `Sesiones activas` y revocar las que no correspondan.
4. Exportar la auditoría del periodo para el informe.

## 5. Funciones administrativas pendientes

Las siguientes funciones son necesarias para la operación del juego, pero no
están implementadas. Se listan con prioridad y dependencia para que no se
confundan con capacidades actuales.

### Prioridad alta

| Función | Motivo | Dependencia |
|---|---|---|
| Política de retención de chat | cumplir privacidad sin borrar a mano | migración y decisión legal |
| Ventana de contexto del mensaje | moderar con mensajes anteriores y posteriores | endpoint de lectura en `ChatService` |
| Asignación de denuncias | evitar dos moderadores en el mismo caso | columnas de asignación |
| Plantillas de motivo | respuestas consistentes y auditables | catálogo editorial |
| Métricas de worker, scheduler y reloj | saber si el mundo avanza de verdad | fuente en `services/worker` (agente principal) |

### Prioridad media

| Función | Motivo | Dependencia |
|---|---|---|
| Alta de administradores desde el panel | no depender de la CLI para cada cuenta | flujo de enrolamiento TOTP y migración |
| Cambio de rol con confirmación | rotación de responsabilidades | `admin.manage` ya existe; falta UI y auditoría específica |
| Restablecimiento de contraseña administrativa | recuperación segura | tokens de un solo uso |
| Historial de inicios de sesión fallidos | detectar fuerza bruta | tabla de intentos o consulta a `auth_rate_limit` |
| Explorador de economía de solo lectura | ver saldos y movimientos sin alterarlos | endpoints de economía existentes |
| Estado de publicación programada | detectar contenido que no se publicó | consulta editorial |
| Enlaces de vista previa del portal | revisar contenido antes de publicar | rutas de preview |

### Prioridad baja o condicionada

| Función | Motivo | Condición |
|---|---|---|
| Expulsión de sesión de jugador | contener abuso activo | coordinar con el agente principal; requiere revocar `player_session` |
| Bloqueo temporal de cuenta | sanción más fuerte que el silencio | decisión de producto y migración |
| Apelaciones de moderación | debido proceso | flujo de comunidad |
| Panel de incidencias del mundo | operación en vivo | telemetría del worker |
| Acciones masivas de contenido | eficiencia editorial | confirmación fuerte y límites |

## 6. Límites deliberados

- El panel no detiene el mundo, no pausa el reloj ni modifica saldos.
- No se borran mensajes, cuentas ni historiales.
- No se exponen correos ni perfiles privados de jugadores.
- No se crean migraciones en esta entrega; cualquier función que las necesite
  debe ir en una PR independiente y coordinada.
- No se duplican endpoints existentes: las rutas administrativas delegan en los
  servicios dueños del dato.

## 7. Verificación

- `npm run test:admin`: permisos, CSRF, origen, idempotencia, auditoría y
  ausencia de efectos en rechazos.
- `npm run test:admin-ui`: sesión MFA real en navegador, cinco tamaños, axe
  WCAG 2.2 AA, teclado y desbordamiento.
- `npm run test:e2e`: portal y juego en cinco viewports.
- `npm run design:check`: sin colores ni estilos fuera del sistema compartido.
