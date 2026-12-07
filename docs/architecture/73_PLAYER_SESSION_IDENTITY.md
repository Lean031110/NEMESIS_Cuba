# 73 — Identidad de sesión de jugador: diseño mínimo seguro y bloqueo actual

**Fecha:** 2026-12-07
**Estado:** DISEÑO. **No implementado.** La autenticación jugable en producción sigue bloqueada.

---

## 1. Regla que no se rompe

El `player_id` **siempre** lo determina el servidor. Ningún endpoint público lo acepta del cliente.
Producción responde **401** mientras no exista un proveedor de identidad configurado, mediante
`DenyAllPrincipalResolver`, que es el valor por defecto en `services/api/src/server.ts`.

Los resolvers de tokens estáticos existen **solo** en pruebas: se construyen dentro del propio
laboratorio (`tools/p1-foundation/run.mjs`, `tools/p2-movement/run.mjs`) y no se pueden activar por
variable de entorno en producción. No hay bandera de modo desarrollo ni bypass.

## 2. Opciones evaluadas

| Opción | Ventaja | Coste / riesgo |
|---|---|---|
| **Sesión anónima con token opaco emitido por el servidor** | No depende de terceros; sin datos personales; encaja con «entrar y jugar» | Hay que decidir política de abuso (un token = un jugador, sin recuperación de cuenta) |
| **OIDC con proveedor externo** | Identidad verificable, cuentas recuperables | Requiere credenciales y configuración que el proyecto no tiene; más superficie |
| Aceptar `player_id` del cliente | Trivial | **Inaceptable**: permite suplantar a cualquier jugador |
| Token estático compartido en el frontend | Trivial | **Inaceptable**: secreto público |

## 3. Mecanismo mínimo propuesto (sesión anónima, servidor como autoridad)

1. **Alta de sesión** — `POST /session` (mismo origen, rate limit por IP, sin datos personales):
   - el servidor genera `player_id` (UUIDv4) y un token opaco de **32 bytes** de `crypto.randomBytes`
     en base64url; el token se devuelve **una sola vez**;
   - se guarda **solo** `sha256(token)` junto con `player_id`, `world_id` permitido, `created_at`,
     `expires_at` y `revoked_at` (migración `0004_player_session.sql`, aditiva).
2. **Resolución** — `PlayerPrincipalResolver` lee `Authorization: Bearer <token>`, calcula el hash y
   lo compara en **tiempo constante** (`crypto.timingSafeEqual`) contra `player_session`; devuelve
   `{ playerId, worldIds }` o `null` (→ 401). Sin token válido no hay principal.
3. **Cliente** — el token vive en memoria del proceso de la pestaña; se descarta al recargar y se
   pide uno nuevo (lo que el juego necesita hoy: la posición persiste en el servidor por `player_id`,
   no por sesión). Si se prefiere conservarlo, cookie `HttpOnly; SameSite=Strict; Secure`.
4. **Ciclo de vida** — `POST /session/logout` marca `revoked_at`; expiración por `expires_at`.
5. **Producción** — `DenyAllPrincipalResolver` **sigue siendo el valor por defecto** hasta que el
   propietario autorice lo anterior. El mecanismo no se activa por variable de entorno accidental.
6. **Si se elige OIDC** — el resolver valida `id_token` (firma con JWKS, `iss`, `aud`, `exp`, `nbf`)
   y mapea `sub` → `player_id`; exige credenciales del proveedor que hoy no existen en el proyecto.

## 4. Criterios de aceptación (cuando el propietario lo autorice)

- `POST /movement` sin token → 401; con token de otro jugador → 403; el `player_id` enviado en el
  cuerpo se ignora o se rechaza con 400.
- Token desconocido, caducado o revocado → 401. Token de un mundo → 403 en otro mundo.
- Dos sesiones distintas sobre el mismo `player_id` respetan versión optimista (1 × 200, 1 × 409).
- El token nunca aparece en logs, ni en el bundle del cliente, ni en las tablas en claro.
- Pruebas contra PostgreSQL real en CI, con datos sintéticos.

## 5. Por qué está bloqueado

Falta una decisión del propietario (sesión anónima propia frente a proveedor OIDC) y, en el segundo
caso, credenciales que no están en el repositorio ni en el entorno. **No se simula la identidad ni se
añade un bypass para que las pruebas pasen.** El movimiento está validado con identidades de prueba
aisladas; eso no equivale a una experiencia jugable autenticada y así se declara en el PR #17.
