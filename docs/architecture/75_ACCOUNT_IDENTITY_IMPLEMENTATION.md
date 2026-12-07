# 75 — Implementación de identidad y conexión con el mundo

**Fecha:** 2026-12-07
**Estado:** IMPLEMENTED y VALIDATED (PostgreSQL real + navegador real).
**Ámbito:** P2.1. No incluye economía, pagos, inventario ni múltiples personajes.

---

## 1. Superficie HTTP

| Método y ruta | Autenticación | Respuesta |
|---|---|---|
| `POST /auth/register` | pública (+ origen) | 201 `{account, verification.required}` |
| `POST /auth/verify-email` | pública (+ origen) | 200 `{verified}` / 400 `invalid_token` |
| `POST /auth/resend-verification` | pública (+ origen) | 202 `{status:'accepted'}` |
| `POST /auth/login` | pública (+ origen) | 200 `{account, character, csrfToken, expiresAt}` + cookies |
| `GET /auth/session` | cookie | 200 `{account, character, expiresAt}` / 401 |
| `POST /auth/logout` | cookie + CSRF | 204 |
| `POST /auth/password/forgot` | pública (+ origen) | 202 uniforme |
| `POST /auth/password/reset` | pública (+ origen) | 200 `{reset:true}` / 400 |
| `GET /auth/test/mailbox` | bucle local + no producción | mensajes capturados |

Errores estables: `invalid_request`, `invalid_credentials`, `email_not_verified`,
`email_unavailable`, `username_taken`, `email_taken`, `invalid_token`, `invalid_csrf`,
`forbidden_origin`, `rate_limited`, `unauthenticated`.

## 2. Flujo completo

1. **Registro**: valida usuario/correo/contraseña, calcula Argon2id y crea `account` + `character`
   en una transacción. Genera un token de verificación (32 bytes, hash en BD, 24 h) y lo envía.
   Si el envío falla, la cuenta se elimina: no quedan cuentas inutilizables.
2. **Verificación**: enlace `/?verify=<token>`; el cliente envía el token en el cuerpo (nunca en la
   URL de la API ni en logs). Marca `email_verified_at` e invalida los tokens restantes.
3. **Login**: usuario o correo normalizado + contraseña. Rota la sesión previa, emite cookie
   `__Host-` y token CSRF; devuelve cuenta y personaje.
4. **Mundo**: `SessionPrincipalResolver` convierte la cookie en `{playerId: characterId,
   worldIds:[character.worldId]}`. La API de movimiento no acepta `playerId`.
5. **Recarga**: `GET /auth/session` restaura la sesión; `GET /worlds/.../position` devuelve la
   posición persistida.
6. **Logout**: revoca la sesión y borra cookies.

## 3. Código

| Archivo | Responsabilidad |
|---|---|
| `services/api/src/auth.ts` | Contraseñas, tokens, almacén, correo, cookies, rutas, guardia CSRF/origen y resolver de sesión |
| `services/api/src/app.ts` | Registro de la guardia y las rutas; contrato de error sin filtrar detalles |
| `services/api/src/server.ts` | Transportista de correo según entorno y resolver de sesión como principal |
| `services/api/src/env.ts` | `APP_ORIGIN`, `MAIL_TRANSPORT`, `SMTP_URL` y TTL con validación estricta |
| `apps/web/src/auth/authApi.ts` | Cliente HTTP de identidad y lectura del token CSRF |
| `apps/web/src/auth/AuthPanel.tsx` | Registro, login, verificación, recuperación y reenvío |
| `apps/web/src/App.tsx` | Recuperación de sesión, mundo y cierre de sesión |
| `apps/web/src/game/GameView.tsx` | HUD, canvas Phaser y controles táctiles con sesión |
| `tools/auth-lab/run.mjs` | 16 pruebas de seguridad e integración con PostgreSQL real |
| `tools/e2e/run.mjs` | Recorrido real en Chromium headless |

## 4. Decisiones de seguridad

- No se guarda ni se registra la contraseña; no se devuelve en ninguna respuesta.
- Los tokens de sesión, CSRF, verificación y recuperación solo existen en claro en la cookie o en
  el correo; en BD se guarda SHA-256.
- Comparaciones de tokens en tiempo constante (`timingSafeEqual`).
- La cookie `Secure` se mantiene también en desarrollo sobre `localhost` (contexto seguro del
  navegador); no se rebaja a `false` por variable de entorno.
- `capture` está prohibido en producción y solo se inspecciona desde bucle local.
- Sin transportista de correo válido, el registro público queda deshabilitado (503).

## 5. Extensiones previstas (no implementadas)

- Verificación de correo obligatoria ya existe; falta política de reenvío con plantillas.
- Múltiples personajes por cuenta: la restricción `UNIQUE (account_id)` habrá de sustituirse por
  un `active` con índice parcial, en una migración aditiva.
- La identidad se conectará con necesidades, inventario y vivienda mediante el `character_id`, sin
  mezclar esos módulos en esta fase.
