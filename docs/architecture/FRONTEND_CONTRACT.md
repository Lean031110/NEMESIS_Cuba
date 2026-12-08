# Contrato para el frontend

**Estado:** backend estable para los dominios implementados; los dominios no
implementados se marcan explícitamente.
**Base:** `http://localhost:3000` en local.
**Versionado:** prefijo `/worlds/:worldId`; cambios incompatibles requieren una
versión nueva de contrato.

## 1. Autenticación

El registro crea cuenta y personaje. El login devuelve una sesión opaca.

```http
POST /auth/register
Content-Type: application/json

{"username":"lean","email":"lean@example.invalid","password":"..."}
```

```http
POST /auth/login
Content-Type: application/json

{"identifier":"lean","password":"..."}
```

La sesión se envía como cookie `HttpOnly` `__Host-nemesis_session`; no hay
Bearer token en esta versión. El login también devuelve `csrfToken` y fija la
cookie `__Host-nemesis_csrf`. Las peticiones que cambian estado deben enviar
`X-CSRF-Token` con ese valor. El cliente **nunca** envía `playerId`, saldo,
permisos ni precios: el servidor los deriva de la sesión y de las reglas.

```http
POST /auth/verify-email   {"token":"..."}
GET  /auth/session
POST /auth/logout
```

En desarrollo con `MAIL_TRANSPORT=capture`, el token se lee de
`GET /auth/test/mailbox` (solo fuera de producción). El registro no inicia
sesión: primero se verifica el correo.

## 2. Salud

```http
GET /health/live   -> 200 {"status":"ok",...}
GET /health/ready  -> 200 {"status":"ready",...} | 503 {"status":"not_ready","reason":"..."}
```

## 3. Mundo, posición y movimiento

```http
GET /worlds/:worldId/players/me/position
POST /worlds/:worldId/players/me/movement
If-Match: "<version>"
Idempotency-Key: <8-128 caracteres>
Content-Type: application/json

{"destinationId":"zone-02","mode":"walk"}
```

Reglas:

- `If-Match` obligatorio; sin él, `428`.
- `Idempotency-Key` obligatoria; un reintento devuelve el mismo resultado.
- El servidor valida distancia, energía, ruta y estado; no confía en el cliente.
- Respuesta incluye `version`, `locationId`, `energy`, `updatedAt`.

## 4. Economía

```http
GET  /worlds/:worldId/economy/me
POST /worlds/:worldId/economy/transfers
GET  /worlds/:worldId/economy/cadeca/rate
POST /worlds/:worldId/economy/cadeca/quotes
POST /worlds/:worldId/economy/cadeca/conversions
GET  /worlds/:worldId/economy/state-market/products
POST /worlds/:worldId/economy/state-market/purchases
GET  /worlds/:worldId/economy/revolico/listings
POST /worlds/:worldId/economy/revolico/listings
POST /worlds/:worldId/economy/revolico/listings/:listingId/purchases
POST /worlds/:worldId/economy/revolico/listings/:listingId/cancellation
POST /worlds/:worldId/economy/housing/transfers
GET  /worlds/:worldId/economy/admin/overview
GET  /worlds/:worldId/economy/admin/journals/:journalId
POST /worlds/:worldId/economy/admin/adjustments
```

Compra estatal:

```http
POST /worlds/nemesis-cuba/economy/state-market/purchases
Cookie: __Host-nemesis_session=<sesión>
X-CSRF-Token: <csrfToken>
Idempotency-Key: buy-001
Content-Type: application/json

{"productId":"aceite","units":1}
```

```json
{
  "purchaseId": "...",
  "productId": "aceite",
  "units": 1,
  "unitPriceMinor": 12000,
  "taxMinor": 600,
  "totalMinor": 12600,
  "cupBalanceMinor": 2400,
  "replayed": false
}
```

Los importes son enteros en unidades menores. El frontend solo formatea; no
calcula impuestos ni saldos.

## 5. Errores

Formato estable:

```json
{"error":"insufficient_funds","reason":"..."}
```

| HTTP | Código | Acción del cliente |
|---|---|---|
| 400 | `invalid_request` | corregir payload |
| 401 | `unauthenticated` | iniciar sesión |
| 403 | `forbidden` | no reintentar |
| 404 | `world_not_found` / `account_not_found` | corregir ruta |
| 409 | `idempotency_conflict` | no reutilizar la clave |
| 428 | `precondition_required` | enviar `If-Match` |
| 429 | `rate_limited` | esperar |
| 503 | `world_not_bootstrapped` | reintentar tras arranque |

## 6. Dominios aún sin contrato

- personajes múltiples y editor visual;
- metabolismo, hambre, energía y siesta persistida;
- NPC, misiones, eventos, social;
- producción, empresas y nómina;
- gobierno y motor de políticas;
- pagos reales (desactivados por diseño).

El frontend no debe inventar estos endpoints ni leer tablas directamente.

## 7. OpenAPI

La especificación viva se genera a partir de las rutas Fastify. Mientras no se
publique un `openapi.json` versionado, este documento y las pruebas de contrato
de `services/api/src/app.test.ts` son la referencia ejecutable. Cualquier nuevo
endpoint debe añadir su prueba y actualizar esta tabla.
