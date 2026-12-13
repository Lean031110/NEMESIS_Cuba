# Despliegue del borde en Cloudflare

**Estado real (2026-12-11):** el Worker `nemesis-cuba-edge` responde en
`https://nemesis-cuba-edge.lean031110-lba.workers.dev`, el backend Render
`https://nemesis-cuba-test-api-74wj.onrender.com` está listo (`/ready` con 19
migraciones aplicadas y base de datos OK) y el secreto compartido del borde
funciona: `/public/status` devuelve 200 a través del Worker y 403 directamente
en Render. El `APP_ORIGIN` de Render acepta exactamente el origen del Worker y
rechaza un origen ajeno.

El bundle estático que sirve el Worker es anterior a los últimos cambios de
autenticación; por eso el smoke remoto de portada falla hasta ejecutar el
despliegue. El despliegue automático está implementado, pero el Environment
`staging` de GitHub no expone `CLOUDFLARE_API_TOKEN` en este entorno de
ejecución. No se declara el portal como release actualizado hasta completar
ese despliegue y repetir el smoke.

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

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:0fcc878ca1f51c248e8af81f9d86fe50ff9945f727b6f941c6bf7029c8e8d462 -->

| Archivo | Función |
|---|---|
| `wrangler.toml` | nombre, assets, vars no secretas y `run_worker_first` |
| `infrastructure/cloudflare/src/proxy.mjs` | proxy, SPA, `robots.txt` y `sitemap.xml` |
| `infrastructure/cloudflare/src/proxy.test.mjs` | 10 pruebas del contrato del borde |
| `infrastructure/cloudflare/.dev.vars.example` | variables para `wrangler dev` |
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:0a3e2c1019d5b1dd1fbf537935d036e0726c0f80482400e47dd5621544f482dc -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:bc0be1096e47490c4ef4ded35129c104844538f715e49aa851eac5788e142104 -->

| `.github/workflows/deploy-cloudflare.yml` | despacho manual desde main o la rama de QA; comprobar SHA |

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->
| `render.yaml` | blueprint del backend, publicación manual y variables |

<!-- /coderabbit-ai-generated:v1 -->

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

- `BACKEND_ORIGIN`: `https://nemesis-cuba-test-api-74wj.onrender.com`, sin barra final.
  Es el hostname real de Render, no el nombre lógico sin sufijo.
- `SITE_ORIGIN`: `https://nemesis-cuba-edge.lean031110-lba.workers.dev`.
- `[assets].directory = "apps/web/dist"`.
- `not_found_handling = "single-page-application"` para recargas profundas.
- `run_worker_first` limitado a `/auth/*`, `/worlds/*`, `/public/*`, `/admin/*`,
  `/ws/*`, `/health*` y `/ready`. `/admin` exacto sigue siendo la SPA.

## 5. Despliegue

Requisitos:

1. `CLOUDFLARE_API_TOKEN` con `Workers Scripts:Edit` y
   `Account Settings:Read`, guardado como secreto del Environment `staging`.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:b27790afedc88ad8282b3fd74249b80bcd9c61aab81d5192dcf90a99f8726ee3 -->

2. `CLOUDFLARE_ACCOUNT_ID` debe identificar explícitamente la cuenta de QA en el Environment `staging`. No se elige una cuenta por orden de respuesta.


<!-- /coderabbit-ai-generated:v1 -->3. `BACKEND_ORIGIN` en `wrangler.toml` y `APP_ORIGIN` en Render apuntando al
   Worker. Son el mismo origen visto desde cada lado. `render.yaml` fija
   `APP_ORIGIN` y conserva `MAIL_TRANSPORT` con `sync: false`.

```bash
npm run build -w @nemesis/web
npx -y wrangler@4 deploy --config wrangler.toml
```

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:f0a961ffd686dadcd4c4d8396f43a6ea0a239e76066570a5a044e7bdf423105b -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:a57efb6cd8566c2a4dc5748ce12bfdebd7a886fabce35414ac409e521f5a1432 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:680cb1c52733ab38f20e4a081e4c8cb2b9bf09c7e92964cf3fa8c9fa88ff2abc -->

En la candidata solo se permite `workflow_dispatch` desde `main` o `feature/frontend-progressive-development`, con `backend_sha` igual al SHA solicitado. Es una declaración manual: verificar antes el binario en Render y el aislamiento y origen sintético de Neon. Verificar el workflow de la referencia efectiva antes de actualizar ramas.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

El `preflight` omite el despliegue con un aviso explícito si falta
`CLOUDFLARE_API_TOKEN`; no finge un despliegue. La ejecución manual
`workflow_dispatch` mantiene el mismo control de checks y secretos.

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
| Environment `staging` sin `CLOUDFLARE_API_TOKEN` visible | el workflow omite el despliegue; el Worker conserva el bundle anterior |
| Bundle anterior en el Worker | el smoke remoto de portada falla; no se anuncia como release actualizado |
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:7b8f80e03fa7884f872e5db68c7c5b4725d7902c6fbafb9a91d16ae9b0169e94 -->

| Cuenta de QA ausente o inválida | el preflight falla antes de publicar |

<!-- /coderabbit-ai-generated:v1 -->
| Sin `E2E_USERNAME`/`E2E_PASSWORD` | el smoke remoto valida el portal público, no la sesión autenticada |

El backend, la base de datos, el secreto del borde y el correo de staging sí
responden. Estos bloqueos son externos y verificables. No se sustituyen por una
URL inventada ni por un despliegue simulado.
