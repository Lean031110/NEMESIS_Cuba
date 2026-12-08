# Despliegue en Cloudflare

**Estado real:** plantilla creada; **no desplegada**. No hay token de Cloudflare
disponible en esta sesión y la GitHub App de Cloudflare no está autorizada para
el repositorio. No se declara ninguna URL, preview ni despliegue exitoso.

## 1. Arquitectura elegida

```mermaid
graph LR
  U[Usuario] --> CF[Cloudflare Worker<br/>assets + /api proxy]
  CF -->|/api/*| API[Backend Fastify<br/>contenedor o VM]
  API --> PG[(PostgreSQL<br/>Neon u otro)]
  CF -->|assets| WEB[apps/web/dist]
```

- El **Worker** sirve el frontend y reenvía `/api/*` y `/health/*`.
- El **backend Fastify** sigue siendo la autoridad y necesita TCP a PostgreSQL.
  No se ejecuta dentro del Worker: Fastify y `pg` no son un runtime Workers
  completo sin un adaptador probado.
- **Neon** es la opción de PostgreSQL gestionado. La URL pooled se usa para la
  aplicación y la directa para migraciones. Si no hay credenciales, el backend
  funciona igual contra PostgreSQL local.

### WebSocket

El chat usa `GET /ws/chat`. El Worker actual solo reenvía HTTP; un WebSocket
requiere una ruta compatible (Durable Object o proxy WebSocket) y no se declara
desplegado. Mientras no exista esa ruta, el frontend debe usar HTTP y polling
con `afterSeq`; el historial y los cursores son la fuente de verdad. No se debe
activar `CHAT_ENABLED` en producción hasta verificar el upgrade WebSocket, el
límite de conexiones y el aislamiento por mundo.

## 2. Archivos

| Archivo | Función |
|---|---|
| `infrastructure/cloudflare/wrangler.toml.example` | plantilla sin secretos |
| `infrastructure/cloudflare/src/index.ts` | gateway `/api` y assets |
| `docs/operations/NEON_CLOUDFLARE_FOUNDATION.md` | estado histórico de Neon/Cloudflare |

No se versiona `wrangler.toml` real ni secretos. Copia la plantilla a
`wrangler.toml` solo en tu entorno local/CI.

## 3. Configuración

```bash
cp infrastructure/cloudflare/wrangler.toml.example infrastructure/cloudflare/wrangler.toml
```

Sustituye:

- `name`, `routes.pattern`, `zone_name`;
- `BACKEND_ORIGIN` por la URL HTTPS real del backend;
- `[assets].directory` si el build del frontend cambia.

Secretos:

```bash
npx wrangler secret put BACKEND_AUTH_TOKEN
```

Nunca escribas el token en `wrangler.toml`, en el repositorio ni en logs.

## 4. Backend y base de datos

1. Aprovisiona PostgreSQL (Neon u otro) y guarda `DATABASE_URL` y
   `DATABASE_URL_DIRECT` como secretos del entorno del backend.
   Opcionalmente define `ADMIN_TOKEN` (32-256 caracteres) como secreto; sin él
   los endpoints administrativos responden 403.
2. Ejecuta `npm run migrate` con la URL directa.
3. Arranca la API y el worker con `NODE_ENV=production` y una regla
   `APPROVED`. `ECONOMY_RULE_SET_ALLOW_TEST_ONLY` está prohibida en producción.
4. Verifica `GET /health/live` y `GET /health/ready` desde el backend.
5. Solo entonces configura `BACKEND_ORIGIN` en el Worker.

## 5. Despliegue de staging

```bash
npm run build -w @nemesis/web
# Copiar wrangler.toml.example a wrangler.toml y ajustar BACKEND_ORIGIN.
npx wrangler deploy --config wrangler.toml
```

Verificación obligatoria:

```bash
curl -fsS https://<preview>/health/live
curl -fsS https://<preview>/health/ready
```

Criterios:

- `/health/live` responde 200.
- `/health/ready` responde 200 con migraciones al día.
- Un `503 backend_not_configured` **no** es un despliegue correcto.
- No se exponen secretos en la respuesta ni en el bundle.

## 6. Producción

Solo con aprobación del propietario:

```bash
# Producción solo con BACKEND_ORIGIN real y aprobación del propietario.
npx wrangler deploy --config wrangler.toml --env production
```

Antes:

- regla económica `APPROVED` con checksum revisado;
- migraciones aplicadas y verificadas;
- backups/restauración probados;
- rate limiting y CORS revisados;
- `apps/admin` no publicado hasta tener MFA/RBAC.

## 7. CI

El workflow `ci.yml` valida build, lint, formato y pruebas. La validación de
Cloudflare requiere un token con permisos mínimos (`Workers Scripts:Edit`,
`Account Settings:Read`) y debe ejecutarse solo en la rama de despliegue. Si el
token no existe, el paso queda como `if: ${{ secrets.CLOUDFLARE_API_TOKEN != '' }}`
y no se afirma que el despliegue ocurrió.

## 8. Bloqueos actuales

| Bloqueo | Consecuencia |
|---|---|
| Sin `CLOUDFLARE_API_TOKEN` | no se puede crear ni verificar el Worker |
| GitHub App de Cloudflare no autorizada | Workers Builds no ve el repo |
| Sin credenciales de Neon en la sesión | no se probó conexión remota |
| Backend no containerizado en un registry | falta imagen y origen HTTPS |

Ninguno de estos bloqueos se resuelve inventando una URL o un despliegue.
