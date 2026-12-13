# 73 — Identidad propia de jugador: arquitectura implementada

**Fecha:** 2026-12-07
**Estado:** IMPLEMENTED (`services/api/src/auth.ts`, migración `0004_account_identity.sql`).
**Validado:** laboratorio de identidad contra PostgreSQL 17.7 (16/16) y prueba de navegador real
(3 tamaños de pantalla). Ver `docs/status/76_E2E_BROWSER_VALIDATION.md`.

La decisión del propietario (P2.1) es **identidad propia**: sin dependencia obligatoria de Google,
Discord u otro proveedor, y sin jugadores anónimos como sustituto del registro.

---

## 1. Regla que no se rompe

El `player_id` **siempre** lo determina el servidor: es el `character_id` del personaje asociado a
la cuenta autenticada. Ningún endpoint público acepta un identificador de personaje enviado por el
cliente; el cuerpo del movimiento con `playerId` se rechaza con 400.

El resolver de tokens estáticos (`StaticTokenPrincipalResolver`) sigue existiendo **solo** para los
laboratorios aislados. El servidor de producción usa `SessionPrincipalResolver`; no hay bandera de
entorno que active un bypass.

## 2. Modelo de datos (migración aditiva 0004)

| Tabla | Función | Claves y restricciones |
|---|---|---|
| `account` | Credenciales y correo | `username_normalized` y `email_normalized` únicos; hash Argon2id |
| `account_private_profile` | Nombre completo y teléfono opcionales | 1:0..1 con `account`; nunca se piden en el registro |
| `character` | Personaje jugable | `UNIQUE (account_id)`: un personaje activo por cuenta; `world_id` |
| `player_session` | Sesión administrada | `token_hash` único (SHA-256), `csrf_token_hash`, `expires_at`, `revoked_at` |
| `email_verification_token` | Verificación de correo | `token_hash` único, `expires_at`, `used_at` |
| `password_reset_token` | Recuperación | Igual, un solo uso |
| `auth_rate_limit` | Límite de intentos | Ventana fija atómica `(scope, window_start)` |

La cuenta y el personaje son entidades distintas. El correo y el hash de contraseña viven en
`account`; las respuestas de sesión devuelven solo `account` (usuario/correo propio) y `character`
(id, nombre y mundo). El personaje usa inicialmente el nombre de usuario como nombre visible.

No se modifican las migraciones 0001–0003. Se probó instalación desde cero y actualización desde
`0003` (ver laboratorio).

## 3. Contraseñas

- Argon2id mediante `@node-rs/argon2` (biblioteca mantenida, binarios para Node 22).
- Parámetros OWASP: `m = 19 456 KiB`, `t = 2`, `p = 1`, salida de 32 bytes. El hash resultante
  empieza por `$argon2id$`.
- Longitud mínima 12, máxima 128. Nunca SHA-256 directo, nunca texto plano.
- Coste medido en el entorno del agente (12 muestras): hash p50 43,6 ms (21,9–91,1); verificación
  p50 29,4 ms. Reproducible con `npm run bench:auth`.
- El login verifica contra un hash de relleno cuando la cuenta no existe, para no distinguir por
  tiempo.

## 4. Sesiones

- Token de 32 bytes de `crypto.randomBytes` en base64url. En PostgreSQL solo se guarda SHA-256.
- Cookie `__Host-nemesis_session` con `HttpOnly; Secure; SameSite=Lax; Path=/`, host-only.
- Expiración configurable (`SESSION_TTL_MS`, 7 días por defecto), revocación y rotación al
  autenticarse (se revoca la sesión previa de la cookie).
- El cambio/restablecimiento de contraseña revoca **todas** las sesiones de la cuenta.
- Logout real: `POST /auth/logout` marca `revoked_at` y borra las cookies.
- El token de sesión nunca se escribe en `localStorage`, en respuestas JSON ni en logs.
- El token CSRF vive en `__Host-nemesis_csrf` (legible por JS del mismo origen) y su hash en la
  sesión; cada mutación exige `x-csrf-token` coincidente.
- `Origin`/`Sec-Fetch-Site` se comprueban en toda mutación. En producción solo se acepta el origen
  configurado (`APP_ORIGIN`, HTTPS obligatorio); `http://localhost` se tolera únicamente fuera de
  producción.

## 5. Registro, verificación y recuperación

| Ruta | Comportamiento |
|---|---|
| `POST /auth/register` | Crea cuenta + personaje. Con `EMAIL_VERIFICATION_REQUIRED=true` envía verificación y responde 201 sin sesión; con `false` inicia sesión y responde `verification.required=false` |
| `POST /auth/verify-email` | Token de un solo uso con expiración; 200 o 400 `invalid_token` |
| `POST /auth/resend-verification` | 202 uniforme, límites por IP y por correo; 409 `verification_not_required` si el despliegue no exige verificación |
| `POST /auth/login` | Usuario **o** correo + contraseña; 401 uniforme; 403 si el correo no está verificado |
| `GET /auth/session` | Restaura la sesión desde la cookie (recarga de página) |
| `POST /auth/logout` | CSRF obligatorio; 204 y revocación |
| `POST /auth/password/forgot` | 202 uniforme aunque la cuenta no exista; límites |
| `POST /auth/password/reset` | Token de un solo uso; revoca sesiones; 400 `invalid_token` |

Los errores de login y recuperación no distinguen cuenta inexistente de contraseña incorrecta
(mismo cuerpo y mismo coste). El estado `email_not_verified` es necesario para que el jugador sepa
qué hacer y está protegido por límites de intentos.

## 6. Correo

`EmailTransport` desacopla el envío:

| Adaptador | Uso | Regla |
|---|---|---|
| `capture` | Pruebas y desarrollo | Guarda los mensajes; `GET /auth/test/mailbox` solo responde en bucle local y fuera de producción |
| `smtp` | Producción | Requiere `SMTP_URL` y `MAIL_FROM`; el proveedor y el remitente los elige el propietario, no se inventan credenciales |
| `disabled` | Valor por defecto en producción | Registro público y recuperación responden 503 `email_unavailable`; nunca descarta mensajes en silencio |

La falta de correo real **no** impide que el flujo completo se pruebe con el capturador, pero
impide afirmar que el registro público funciona en producción.

`EMAIL_VERIFICATION_REQUIRED=false` permite operar un despliegue sin correo: el registro crea
la cuenta y la sesión en una sola transacción lógica. Es una decisión explícita de operación,
no un valor por defecto silencioso. En producción, si la verificación sigue activa y el correo
está deshabilitado, el servidor rechaza el registro con `email_unavailable` y no deja cuentas
a medias.

## 7. Límites de intentos

Ventana fija respaldada por PostgreSQL (sobrevive reinicios y es compartida entre instancias):
registro 5/hora por IP; login 20/15 min por IP y 10/15 min por identificador; reenvío 5/15 min por
IP y 3/15 min por correo; recuperación 5/hora por IP y por correo; verificación y reset 10–20/15 min
por IP. Al superarse: 429 `rate_limited`.

## 8. Criterios de aceptación comprobados

- Sin sesión → 401; personaje de otra cuenta inaccesible (el `playerId` sale de la sesión).
- Token inválido, sesión caducada o revocada → 401.
- Dos sesiones de la misma cuenta: 1 × 200 y 1 × 412 en movimientos simultáneos.
- CSRF ausente/ajeno → 403; origen extraño → 403.
- Duplicados normalizados → 409; verificación reutilizada/expirada → 400.
- Ningún token ni contraseña aparece en respuestas ni en logs.

Evidencia: `tools/auth-lab/run.mjs` (16 pruebas contra PostgreSQL real), `services/api/src/auth.test.ts`
(contraseñas, normalización, cookies y origen) y `tools/e2e/run.mjs` (recorrido real en navegador).
