# Integración frontend/backend — NÉMESIS CUBA

**Fuente de verdad:** `services/api/src/*.ts` y `docs/architecture/FRONTEND_CONTRACT.md`.
**Cliente compartido:** `apps/web/src/api/client.ts`.
**Regla:** no se inventan endpoints ni respuestas. Lo no disponible se documenta como bloqueo.

---

## 1. Convenciones del cliente

| Aspecto | Implementación |
|---|---|
| Base URL | `VITE_API_URL` o mismo origen |
| Credenciales | `credentials: 'same-origin'` |
| Sesión | Cookie `__Host-…` HttpOnly; JavaScript no la lee |
| CSRF | Cookie legible + cabecera `x-csrf-token` en POST/PUT/PATCH |
| Idempotencia | `Idempotency-Key` opcional |
| Versión optimista | `If-Match` opcional (movimiento) |
| Cancelación | `AbortSignal` por consulta |
| Error | `{ status, error, reason? }`; red caída = `status: 0` |
| 2xx sin cuerpo JSON | `invalid_response`; nunca se usa como dato |

`ApiClient` no valida esquemas completos todavía. Los tipos describen el contrato; una respuesta con forma inesperada se detecta en pruebas y en la UI cuando faltan campos. La validación runtime por esquema queda como deuda (ver `DEVELOPMENT_ROADMAP.md`).

---

## 2. Endpoints usados actualmente

### 2.1 Identidad (`auth/authApi.ts`)

| Método | Ruta | Cuerpo | Respuesta usada |
|---|---|---|---|
| `GET` | `/auth/session` | — | `{ account, character, expiresAt }` |
| `POST` | `/auth/register` | `{ username, email, password }` | `{ verification: { required: true } }` |
| `POST` | `/auth/verify-email` | `{ token }` | `{ verified: true }` |
| `POST` | `/auth/resend-verification` | `{ email }` | `{ status }` |
| `POST` | `/auth/password/forgot` | `{ email }` | `{ status }` |
| `POST` | `/auth/password/reset` | `{ token, password }` | `{ reset: true }` |
| `POST` | `/auth/login` | `{ identifier, password }` | `{ account, character, expiresAt }` |
| `POST` | `/auth/logout` | — | 204 |

Errores traducidos en UI: `invalid_credentials`, `email_not_verified`, `email_unavailable`, `username_taken`, `email_taken`, `invalid_token`, `invalid_csrf`, `forbidden_origin`, `rate_limited`, `invalid_request`, `unauthenticated`, `transport`.

Validaciones del formulario alineadas con el backend: usuario `3-32` con `[A-Za-z0-9_]`, correo válido, contraseña `12-128`.

### 2.2 Movimiento (`game/httpMovementApi.ts`)

| Método | Ruta | Cabeceras | Respuesta |
|---|---|---|---|
| `GET` | `/worlds/:worldId/players/me/position` | — | `{ worldId, playerId, x, y, facing, version, sequence, updatedAtMs }` |
| `POST` | `/worlds/:worldId/players/me/movement` | `x-csrf-token`, `Idempotency-Key`, `If-Match` | Estado autoritativo |

El `playerId` **no se envía**; lo resuelve el servidor desde la sesión. El cliente de movimiento mantiene cola, secuencia, reintentos y reconciliación (14 pruebas).

### 2.3 Estado del jugador (`player/playerStatusApi.ts`)

| Método | Ruta | Respuesta usada |
|---|---|---|
| `GET` | `/worlds/:worldId/players/me/life` | `energy`, `hunger`, `mood`, `siesta`, `worldTimeMs`, `version` |
| `GET` | `/worlds/:worldId/economy/me` | `balances: { CUP, NEM, 'CUP-R' }` en unidades menores |
| `GET` | `/worlds/:worldId/world-clock` | `worldTimeMs`, `tick`, `paused`, `pauseReason`, `version` |

Las tres consultas se hacen en paralelo con el mismo `AbortSignal`. Una sección caída no oculta las demás.

**Formato de moneda:** `@nemesis/domain.formatMinorUnits(minor, currency)` divide por 100 y usa `es-ES`. No se suma ni se convierte moneda en el cliente.

**Saciedad:** el campo del backend se llama `hunger`, pero su escala es 100 = saciado. La UI lo etiqueta «Saciedad» para no invertir el significado.

---

## 3. Endpoints disponibles y no usados aún

| Dominio | Endpoints | Estado frontend |
|---|---|---|
| Vida | `POST .../players/me/rest` | No usado; la siesta se lee, no se inicia desde UI |
| Inventario | `GET .../players/me/inventory` | PENDING |
| Economía | CADECA, mercado estatal, Revolico, vivienda, transferencias | PENDING |
| Social | Perfiles, amigos, solicitudes, visitas, resumen | PENDING |
| Chat | Conversaciones, mensajes, WebSocket | PENDING |
| Misiones | `GET .../missions`, `POST .../claim` | PENDING |
| Eventos | `GET /worlds/:id/events` | PENDING |
| NPC | Estado, decisiones, acciones | PENDING |
| Políticas | Administración | BLOCKED (requiere rol admin) |
| Administración | Auditoría, reloj, economía, social, chat | BLOCKED (`apps/admin` + RBAC) |

---

## 4. Contratos comprobados en ejecución

La suite E2E (`tools/e2e/run.mjs`) levanta PostgreSQL real, la API real y el frontend compilado. Comprueba:

- Registro, verificación por correo de pruebas, login y cookie de sesión.
- Posición autoritativa y movimiento por teclado y táctil.
- Persistencia de posición tras recarga.
- **Estado del jugador:** la energía y la saciedad mostradas coinciden con `life`; el saldo CUP coincide con `economy/me`; el reloj se muestra; «Actualizar» provoca una nueva petición.
- Logout revoca la sesión (`GET /auth/session` → 401).
- Sin errores de consola distintos de los 401 esperados.

Artefactos: `artifacts/e2e/<run>/<viewport>/*.png` y `network.json`.

---

## 5. Bloqueos y límites reales

| Necesidad de UI | Bloqueo | Decisión |
|---|---|---|
| Historial de movimientos del banco | No hay endpoint de movimientos del jugador | No inventarlo; documentar y pedir contrato |
| Mapa nacional, provincias y costas | El backend solo expone zona de prueba | No dibujar un mapa ficticio como si fuera real |
| Iniciar/terminar siesta | `POST /rest` existe, pero no se ha diseñado la interacción | Entrega de vida |
| Precios y compras | Contratos de economía existen, pero requieren flujo de confirmación | Entrega de economía |
| Notificaciones en tiempo real | No hay contrato de notificaciones | Entrega social |
| Administración | Falta autenticación administrativa y RBAC | `apps/admin` |

---

## 6. Seguridad

- La sesión nunca se guarda en `localStorage` ni en memoria más allá de los datos públicos de `AuthSession`.
- El token CSRF se lee de cookie; no se persiste.
- Los tokens de verificación/reset viajan en la URL y se limpian con `replaceState` al autenticar; no se registran en consola.
- El frontend no decide saldos, precios, recompensas, propiedad ni permisos.
- Los errores de UI no muestran trazas, SQL ni cadenas de conexión.
- Los fixtures de prueba no se importan desde código de producción.
