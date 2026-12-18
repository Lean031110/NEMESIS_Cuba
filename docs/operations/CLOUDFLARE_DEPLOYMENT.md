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

<!-- coderabbit-ai-generated-section:v1:2225a82c7cf07630bdc7f73f8e690a2578626bfbc9dfb068c53daf8011f3329b -->

| Archivo | Función |
|---|---|
| `wrangler.toml` | nombre, assets, vars no secretas y `run_worker_first` |
| `infrastructure/cloudflare/src/proxy.mjs` | proxy, SPA, `robots.txt` y `sitemap.xml` |
| `infrastructure/cloudflare/src/proxy.test.mjs` | 10 pruebas del contrato del borde |
| `infrastructure/cloudflare/.dev.vars.example` | variables para `wrangler dev` |
| `.github/workflows/deploy-cloudflare.yml` | despliegue manual con checks y smoke |
| `render.yaml` | blueprint del backend, publicación automática desactivada y variables |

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
2. `CLOUDFLARE_ACCOUNT_ID` como variable del Environment. Si falta, el workflow
   la resuelve con la API usando el token; nunca imprime el token.
3. `BACKEND_ORIGIN` en `wrangler.toml` y `APP_ORIGIN` en Render apuntando al
   Worker. Son el mismo origen visto desde cada lado. `render.yaml` fija
   `APP_ORIGIN` y conserva `MAIL_TRANSPORT` con `sync: false`.

```bash
npm run build -w @nemesis/web
npx -y wrangler@4 deploy --config wrangler.toml
```

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:8842a711d317618ec06b18185d75903edfcc1ce466262550cb7054b2414cc985 -->

En esta candidata se despacha manualmente desde main. Primero cotejar el SHA completo de Render en el proveedor con el commit de main. El campo backend_sha es una confirmación del operador; no consulta Render. El preflight falla si falta el token o el SHA difiere. El despliegue espera los checks del commit, incluida la actualización 0016 → 0030 en PG17/18.

El [run 49194977096](https://github.com/Lean031110/NEMESIS_Cuba/actions/runs/49194977096) omitió la publicación por falta de CLOUDFLARE_API_TOKEN. El 18/12 el Worker aún mostraba acceso TEST_ONLY en vez del portal. El smoke 50060212357 esperó el lema ausente. Mantener la aserción.

### Control previo de PostgreSQL

Con el runtime compilado y STAGING_READONLY_URL de un rol de lectura, ejecutar `node tools/migrations/inspect-history.mjs`. Mantener el informe en privado. Salida 1: diagnóstico incompleto; 2: historial ajeno a la candidata. La huella incluye columnas, índices y restricciones de public, no contenido, funciones ni permisos. Comparar con una referencia del mismo motor. Ni la coincidencia ni /ready autorizan una transición.

Reproducir con `node --test tools/migrations/inspect-history.test.mjs` tras instalar el laboratorio embebido. El linaje 6c4cd77 coincide hasta 0017 y difiere en 0018 y 0019. No renombrar filas ni sustituir checksums. Exigir copia recuperable, restauración aislada y conciliación de orígenes y datos del portal antes de mover escritores. Ante un fallo aislar la candidata, conservar ambas copias y volver al par binario/base compatible solo tras conciliar escrituras posteriores al corte.


<!-- /coderabbit-ai-generated:v1 -->## 6. Verificación manual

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

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:622bcbdc253e756d3f8c8198591c0e975652e911a06427a2f4e27426628b45a3 -->

| Bloqueo | Consecuencia |
|---|---|
| Environment `staging` sin `CLOUDFLARE_API_TOKEN` visible | el preflight falla y bloquea el despliegue; el Worker conserva el bundle anterior |
| Bundle anterior en el Worker | el smoke remoto de portada falla; no se anuncia como release actualizado |
| `CLOUDFLARE_ACCOUNT_ID` ausente | se resuelve con la API; si el token no tiene permiso, el despliegue falla de forma explícita |
| Sin `E2E_USERNAME`/`E2E_PASSWORD` | el smoke remoto valida el portal público, no la sesión autenticada |

<!-- /coderabbit-ai-generated:v1 -->

El backend, la base de datos, el secreto del borde y el correo de staging sí
responden. Estos bloqueos son externos y verificables. No se sustituyen por una
URL inventada ni por un despliegue simulado.
