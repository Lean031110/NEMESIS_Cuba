# Integración frontend/backend — NÉMESIS CUBA

**Fuente de verdad:** `services/api/src/*.ts` y `docs/architecture/FRONTEND_CONTRACT.md`.
**Cliente compartido:** `apps/web/src/api/client.ts`.
**Regla:** no se inventan endpoints ni respuestas. Lo no disponible se documenta como bloqueo.

**Corte reconciliado 2026-12-29:** `main@d1a0ccd5` integra las migraciones `0031_player_destination_route.sql` y `0032_continuous_world_clock.sql`. #155 no cambia el contrato del servidor: los interiores son una capa local de exploración. Los pendientes de overlay o composición visual se refieren a UI, no al reloj backend.

---

## 1. Convenciones del cliente

| Aspecto | Implementación |
|---|---|
| Base URL | `VITE_API_URL` o mismo origen |
| Credenciales | `credentials: 'same-origin'` |
| Sesión | Cookie `__Host-…` HttpOnly; JavaScript no la lee |
| CSRF | Cookie legible + cabecera `x-csrf-token` en POST/PUT/PATCH |
| Idempotencia | `Idempotency-Key` opcional |
| Versión optimista | `If-Match` (movimiento) o `expectedVersion` (perfil) |
| Cancelación | `AbortSignal` por consulta; se propaga al `fetch` y se limpia al terminar |
| Timeout | 15 s por defecto; `timeoutMs` permite ajustarlo o desactivarlo |
| Error | `{ status, error, reason? }`; red caída = `status: 0`; timeout = `timeout`; cancelación = `cancelled` |
| 2xx sin cuerpo JSON | `invalid_response`; nunca se usa como dato |
| Validación runtime | `parse` por dominio; una forma inesperada devuelve `invalid_response` |

Los dominios de identidad, estado, perfil e inventario declaran un parser que valida campos y tipos antes de entregar el dato a la UI. No se usa `as T` para respuestas del servidor. La validación con esquemas externos (`zod`) sigue siendo deuda, pero ya existe una barrera runtime propia en `api/validation.ts`.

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
| `GET` | `/worlds/:worldId/world-clock` | `worldTimeMs`, `tick`, `tickMs`, `version` (sin campos de pausa: NC-101) |

Las tres consultas se hacen en paralelo con el mismo `AbortSignal`. Una sección caída no oculta las demás.

**Formato de moneda:** `@nemesis/domain.formatMinorUnits(minor, currency)` divide por 100 y usa `es-ES`. No se suma ni se convierte moneda en el cliente.

**Saciedad:** el campo del backend se llama `hunger`, pero su escala es 100 = saciado. La UI lo etiqueta «Saciedad» para no invertir el significado.

### 2.4 Perfil e inventario (`character/characterApi.ts`)

| Método | Ruta | Cuerpo | Respuesta usada |
|---|---|---|---|
| `GET` | `/worlds/:worldId/players/me/profile` | — | `ProfileView` con visibilidad por campo y `version` |
| `PUT` | `/worlds/:worldId/players/me/profile` | Campos opcionales + `expectedVersion` | `ProfileView` actualizado |
| `GET` | `/worlds/:worldId/players/me/inventory` | — | `{ items: InventoryItem[] }` |

**Perfil:** el `PUT` no usa `If-Match`; la versión optimista viaja en el cuerpo como `expectedVersion`. El servidor responde `409 profile_version_conflict` si no coincide. La UI conserva el formulario y muestra el mensaje «recárgalo»; no sobrescribe a ciegas ni reintenta automáticamente.

**Campos editables:** `bio` (280), `city`/`province`/`occupation` (80), `avatarKey` (64). Los campos vacíos se envían como `null` para borrarlos. `avatarKey` es una clave del catálogo de avatares; no se sube ninguna imagen ni se acepta una URL arbitraria.

**Visibilidad:** `showBio`, `showCity`, `showProvince`, `showOccupation`, `showAvatar`. Solo afecta lo que se muestra en el perfil público; el servidor sigue siendo la autoridad.

**Inventario:** solo lectura. Cada item trae `productId`, `displayName`, `category`, `unit`, `units` y `version`. La UI no calcula existencias ni permite editar cantidades. El E2E inserta dos filas de fixture en `economy_inventory` para comprobar que se muestran los nombres y cantidades reales del servidor.

---

## 3. Endpoints disponibles y no usados aún

| Dominio | Endpoints | Estado frontend |
|---|---|---|
| Vida | `POST .../players/me/rest` | `WorldApp` inicia una siesta de 30 s reales; el mundo y las necesidades siguen avanzando (NC-101/102) |
| Perfil | `GET/PUT .../players/me/profile` | COMPLETED (Entrega 2) |
| Inventario | `GET .../players/me/inventory` | COMPLETED (Entrega 2), solo lectura |
| Economía | CADECA, mercado estatal, Revolico, vivienda, transferencias | Implementado en backend y apps integradas por fases; no inferir que cada flujo tenga UI completa |
| Social | Perfiles, amigos, solicitudes, visitas, resumen | IMPLEMENTED en el shell de teléfono; revisar cada endpoint/acción por cobertura real |
| Chat | Conversaciones, mensajes, WebSocket | IMPLEMENTED; contratos y pruebas en docs/architecture/CHAT.md |
| Misiones | `GET .../missions`, `POST .../claim` | Backend y app integrados; verificar ventanas/tutoriales de cada historia |
| Eventos | `GET /worlds/:id/events` | PENDING |
| NPC | Estado, decisiones, acciones | PENDING |
| Políticas | Administración | COMPLETED en `/admin` con sesión MFA y RBAC |
| Administración | Auditoría, reloj, economía, social, chat, editorial | COMPLETED en `/admin`; extracción a `apps/admin` pendiente |

---

## 4. Contratos comprobados en ejecución

La suite E2E (`tools/e2e/run.mjs`) levanta PostgreSQL real, la API real y el frontend compilado en cinco viewports (360×640, 390×844, 768×1024, 1280×720, 1366×768). Comprueba:

- Portal público completo, navegación, estado, estadísticas, noticias, anuncios y eventos.
- Registro, verificación por correo de pruebas, login y cookie de sesión.
- Recuperación de contraseña con enlace real, cambio y login con la contraseña nueva.
- Onboarding del personaje en seis pasos y persistencia tras recargar.
- Posición autoritativa y movimiento por teclado y táctil.
- Persistencia de posición tras recarga.
- **Estado del jugador:** la energía y la saciedad mostradas coinciden con `life`; el saldo CUP coincide con `economy/me`; el reloj se muestra; «Actualizar» provoca una nueva petición.
- **Perfil:** se edita biografía, ciudad, provincia, ocupación, avatar y visibilidad; `PUT profile` devuelve los valores; la ciudad oculta no aparece en la vista previa; el perfil persiste tras recargar.
- **Inventario:** se insertan dos filas de fixture en `economy_inventory`; la UI muestra los dos tipos, sus nombres y cantidades reales.
- **Layout:** cada paso comprueba `scrollWidth <= innerWidth + 1`; también se comprueba durante la edición del perfil.
- Logout revoca la sesión (`GET /auth/session` → 401).
- Sin errores de consola distintos de los 401 esperados.

Artefactos: `artifacts/e2e/<run>/<viewport>/*.png` y `network.json`.

---

## 5. Bloqueos y límites reales

| Necesidad de UI | Bloqueo | Decisión |
|---|---|---|
| Historial de movimientos del banco | No hay endpoint de movimientos del jugador | No inventarlo; documentar y pedir contrato |
| Mapa nacional, provincias y costas | Catálogo territorial y piloto geográfico existen por fases; la experiencia nacional completa aún no está implementada | No dibujar geometría o rutas no verificadas como reales |
| Iniciar siesta | `POST /rest` está conectado desde `WorldApp`; NC-101/102 y la migración 0032 del reloj continuo están integradas en main. El overlay visual de referencia y su validación completa siguen pendientes | Entrega de UI/UX; no marcar la migración backend como pendiente |
| Precios y compras | Contratos de economía existen, pero requieren flujo de confirmación | Entrega de economía |
| Notificaciones | Bandeja persistente, preferencias, worker y sincronización HTTP | Implementado; ver docs/notifications/README.md |
| Administración | La consola funciona en `/admin`, pero `apps/admin` sigue siendo un shell sin integrar | Extraer la consola sin duplicarla |
| Inventario paginado | `GET inventory` devuelve la lista completa | Añadir contrato de paginación si crece |
| Subida de avatar | Solo existe `avatarKey` del catálogo; no hay endpoint de archivos | No inventar una subida; mantener la clave |

---

## 6. Seguridad

- La sesión nunca se guarda en `localStorage` ni en memoria más allá de los datos públicos de `AuthSession`.
- El token CSRF se lee de cookie; no se persiste.
- Los tokens de verificación/reset viajan en la URL y se limpian con `replaceState` al autenticar; no se registran en consola.
- El frontend no decide saldos, precios, recompensas, propiedad ni permisos.
- El perfil solo edita los campos permitidos; el servidor valida longitudes, visibilidad y versión.
- El inventario es de solo lectura: la UI no envía cantidades ni productId para modificarlos.
- `avatarKey` se valida contra el patrón del contrato; no se aceptan URLs ni HTML.
- Los errores de UI no muestran trazas, SQL ni cadenas de conexión.
- Los fixtures de prueba no se importan desde código de producción; el inventario E2E se inserta directamente en la base de pruebas.


---

## 7. Portal público y onboarding (Entrega 3)

### 7.1 Cliente

- `api/publicApi.ts`: estado, estadísticas, debates, respuestas, reacciones,
  sugerencias, votos, consentimiento y reportes.
- `api/useApi.ts`: carga con cancelación, reintento manual y estados
  `loading | ready | error`.
- `character/onboardingApi.ts`: vista y guardado del personaje.

Todas las respuestas se validan con `api/validation.ts`. Una respuesta con otra
forma se convierte en `invalid_response`; la UI muestra un estado de error con
reintento y nunca inventa cifras.

### 7.2 Endpoints consumidos

| Método | Ruta | Uso |
|---|---|---|
| `GET` | `/public/status` | Portada y `/estado` |
| `GET` | `/public/stats` | Portada y panel de estadísticas |
| `GET` | `/public/content/:kind` | Portada, `/novedades`, `/noticias`, `/anuncios`, `/eventos` |
| `GET` | `/public/content/:kind/:slug` | Ficha individual de noticia, anuncio o evento |
| `GET` | `/public/debates` | Portada, `/comunidad` y listado |
| `GET` | `/public/debates/:slug` | Detalle del debate |
| `POST` | `/public/debates` | Publicar debate |
| `POST` | `/public/debates/:slug/replies` | Responder |
| `POST` | `/public/debates/:slug/reactions` | Reaccionar |
| `GET` | `/public/suggestions` | Sugerencias públicas |
| `GET` | `/public/suggestions/mine` | Sugerencias propias |
| `POST` | `/public/suggestions` | Crear sugerencia |
| `POST` | `/public/suggestions/:id/votes` | Votar |
| `POST` | `/public/suggestions/:id/consent` | Publicar o retirar consentimiento |
| `POST` | `/public/reports` | Crear reporte privado |
| `GET` | `/public/reports/mine` | Historial propio de reportes |
| `GET` | `/worlds/:worldId/players/me/onboarding` | Configuración inicial |
| `PUT` | `/worlds/:worldId/players/me/onboarding` | Guardar configuración |

### 7.3 Reglas de cliente

- El formulario de sugerencias envía `consentPublic` explícito y explica que sin
  consentimiento la propuesta no se publica.
- El reporte muestra el código de seguimiento solo después de un `201` real.
- El onboarding no envía el cuerpo hasta que el paso 6 se confirma; el botón se
  desactiva durante la petición para evitar dobles envíos.
- Si el servidor responde `409 onboarding_locked`, la UI explica que la
  configuración ya está confirmada y no insiste.
- Los tokens de verificación y recuperación se consumen una vez y se eliminan de
  la URL con `history.replaceState`.
