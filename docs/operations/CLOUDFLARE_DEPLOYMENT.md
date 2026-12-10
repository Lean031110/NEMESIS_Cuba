# Despliegue del borde en Cloudflare

**Estado real (2026-12-10):** existe un Worker previo `nemesis-cuba-edge` en
`https://nemesis-cuba-edge.lean031110-lba.workers.dev`. La inspección de su
configuración encontró Static Assets y los bindings de texto, pero
`BACKEND_ORIGIN` todavía apunta a un origen temporal y no hay
`NEMESIS_EDGE_SECRET` configurado. Por tanto, **no se considera un staging
válido ni se debe anunciar como operativo**. La PR #44 incorpora un workflow
para reemplazar ese estado tras crear el backend Render correcto.

La validación local de la nueva implementación sigue siendo: 10 pruebas del
Worker y `wrangler deploy --dry-run` (40 assets, Worker 7,80 KiB). Un dry-run
no equivale a un despliegue remoto funcional.

## 1. Arquitectura

```mermaid
graph LR
  U[Navegador] -->|HTTPS mismo origen| CF[Cloudflare Worker<br/>assets + proxy]
  CF -->|/auth /worlds /public /admin /ws /health /ready| API[Fastify en Render]
  API --> PG[(Neon PostgreSQL)]
  CF -->|resto de rutas| WEB[apps/web/dist + SPA fallback]
```

- El **Worker** sirve `apps/web/dist` y reenvía solo las rutas dinámicas.
- **Fastify** sigue siendo la autoridad: sesiones, CSRF, permisos, economía y
  persistencia. El Worker no interpreta ni cachea respuestas privadas.
- **Neon** se conecta solo desde Render. El Worker nunca abre SQL.
- **Brevo** se llama por HTTPS desde Render; Render Free bloquea SMTP 25/465/587.

## 2. Archivos versionados

| Archivo | Función |
|---|---|
| `wrangler.toml` | nombre, assets, vars no secretas y `run_worker_first` |
| `infrastructure/cloudflare/src/proxy.mjs` | proxy, SPA, `robots.txt` y `sitemap.xml` |
| `infrastructure/cloudflare/src/proxy.test.mjs` | 10 pruebas del contrato del borde |
| `infrastructure/cloudflare/.dev.vars.example` | variables para `wrangler dev` |
| `.github/workflows/deploy-cloudflare.yml` | despliegue manual y verificación |
| `render.yaml` | blueprint del backend y variables |

No se versiona ningún token. `wrangler.toml` solo contiene `BACKEND_ORIGIN` y
`SITE_ORIGIN` como valores públicos.

## 3. Secreto compartido del borde

`NEMESIS_EDGE_SECRET` debe ser **idéntico** en el Worker y en Render. Se genera y provisiona mediante las integraciones de cada cuenta; no se introduce en GitHub ni en el repositorio.

- La API exige `x-nemesis-edge-secret` en todas las rutas salvo `/health`,
  `/health/live` y `/ready`.
- Sin el secreto, una ruta privada responde `403 forbidden`.
- Si el Worker no tiene el secreto, responde `503 edge_secret_not_configured`.
- El navegador nunca ve este secreto: lo añade el Worker al reenviar.

```bash
npx -y wrangler@4 secret put NEMESIS_EDGE_SECRET --config wrangler.toml
```

## 4. Configuración del Worker

`wrangler.toml` usa:

- `BACKEND_ORIGIN`: URL HTTPS de Render, sin barra final.
- `SITE_ORIGIN`: origen público canónico; vacío usa el origen de la petición.
- `[assets].directory = "apps/web/dist"`.
- `not_found_handling = "single-page-application"` para recargas profundas.
- `run_worker_first` limitado a `/auth/*`, `/worlds/*`, `/public/*`, `/admin/*`,
  `/ws/*`, `/health*` y `/ready`. `/admin` exacto sigue siendo la SPA.

## 5. Despliegue

Requisitos:

1. `CLOUDFLARE_API_TOKEN` con `Workers Scripts:Edit` y
   `Account Settings:Read`, guardado como secreto de GitHub.
2. Environment `staging` en GitHub con `CLOUDFLARE_API_TOKEN` como Environment secret. El workflow ya no necesita `EDGE_PROXY_SECRET`.
3. `BACKEND_ORIGIN` apuntando a Render y `APP_ORIGIN` en Render apuntando al
   Worker. Son el mismo origen visto desde cada lado.

```bash
npm run build -w @nemesis/web
npx -y wrangler@4 deploy --config wrangler.toml
```

En CI:

```text
Actions → Desplegar borde en Cloudflare → Run workflow
```

El workflow compila, despliega el Worker (sin escribir ni leer secretos) y verifica `/health`,
`/robots.txt`, `/sitemap.xml` y `/public/status` (200 solo a través del Worker).

## 6. Verificación manual

```bash
curl -fsS https://<worker>/health
curl -fsS https://<worker>/ready
curl -fsS https://<worker>/sitemap.xml
curl -s -o /dev/null -w '%{http_code}\n' https://<worker>/public/status
curl -s -o /dev/null -w '%{http_code}\n' https://<render>/public/status
```

Resultados esperados:

- Worker `/public/status` → `200`.
- Render directo `/public/status` → `403`.
- Render directo `/health` → `200`.
- Cualquier `503 backend_not_configured` no es un despliegue correcto.

## 7. Bloqueos actuales

| Bloqueo | Consecuencia |
|---|---|
| Environment `staging` sin `CLOUDFLARE_API_TOKEN` | el workflow no puede reemplazar/verificar el Worker |
| Sin `EDGE_PROXY_SECRET` compartido | el proxy no autoriza rutas privadas |
| Sin backend Render confirmado | el Worker conserva un origen temporal; no se debe desplegar |
| Sin `BREVO_API_KEY` ni dominio autenticado | correo transaccional real bloqueado |
| Sin URL del Worker comprobada | `STAGING_BASE_URL` y el smoke remoto no están listos |

Estos bloqueos son externos y verificables. No se sustituyen por una URL
inventada ni por un despliegue simulado.
