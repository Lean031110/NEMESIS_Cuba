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
despliegue. El despliegue es **manual y protegido**: `workflow_dispatch` desde
`refs/heads/main`, solo por el titular `Lean031110` y con `confirm_deploy=true`;
no tiene trigger por push ni por otra rama. El Environment `staging` de GitHub
es el que guarda `CLOUDFLARE_API_TOKEN`. No se declara el portal como release
actualizado hasta completar ese despliegue y repetir el smoke.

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
| `.github/workflows/deploy-cloudflare.yml` | despliegue manual protegido: dispatch desde `main` por `Lean031110` con `confirm_deploy=true`, checks verdes, gate de derechos, smoke y verificación del bundle |
| `render.yaml` | blueprint del backend con `autoDeployTrigger: off`, rama `main` y variables |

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

### Staging público frente a preview de QA

- **Staging (`deploy-cloudflare.yml`) es un entorno público de distribución.** El Worker expone el portal y el juego en una URL pública (`workers.dev` o `STAGING_SITE_ORIGIN`). Por eso el workflow ejecuta obligatoriamente `node tools/assets-gallery/distribution-gate.mjs` antes de compilar y publicar. En `main@61009d39` el gate pasa con los 8 packs de ejecución integrados en #172; sigue bloqueando cualquier recurso nuevo sin derechos aprobados para el alcance del juego. El gate verde no es aprobación visual ni autoriza packs fuera del producto.
- **Las previews locales y de CI son QA protegido, no distribución.** `npm run build -w @nemesis/web`, las pruebas, Vitest y E2E local sirven arte en `draft` solo para revisión técnica. No tienen URL pública de distribución y no pasan por el gate. No se debe publicar ese build en un host público sin ejecutar el gate.
- **`npm run deploy:edge`** ejecuta `predeploy:edge` (`distribution-gate.mjs`) automáticamente antes de compilar y llamar a `wrangler deploy`; no existe una ruta npm que publique sin el gate.
- El deploy directo con `npx wrangler deploy` fuera de npm o del workflow es un uso manual no soportado: debe ejecutarse antes `node tools/assets-gallery/distribution-gate.mjs`. El smoke con los checks de staging no sustituye esa comprobación.

Requisitos:

1. `CLOUDFLARE_API_TOKEN` con `Workers Scripts:Edit` y
   `Account Settings:Read`, guardado como secreto del Environment `staging`.
2. `CLOUDFLARE_ACCOUNT_ID` como variable del Environment. Si falta, el workflow
   la resuelve con la API usando el token; nunca imprime el token.
3. `BACKEND_ORIGIN` en `wrangler.toml` y `APP_ORIGIN` en Render apuntando al
   Worker. Son el mismo origen visto desde cada lado. `render.yaml` fija
   `APP_ORIGIN` y conserva `MAIL_TRANSPORT` con `sync: false`.

```bash
npm run build            # incluye los paquetes workspace que consume @nemesis/web
npx -y wrangler@4 deploy --config wrangler.toml
```

`npm run build -w @nemesis/web` **no** sirve en un checkout limpio: `vite`
falla con `Failed to resolve entry for package "@nemesis/territory"` porque los
`dist` de los paquetes workspace aún no existen (run 52147444394).

El workflow `Desplegar staging — Worker y assets` **solo** se ejecuta por
`workflow_dispatch` desde `main`, por `Lean031110` y con `confirm_deploy=true`.
No se dispara al terminar `CI` ni por `push`. Antes de desplegar espera a que
los 14 checks obligatorios del mismo SHA estén verdes (CI, E2E, PostgreSQL
17/18, P1, P2, economía, migraciones, contenedor y secretos), ejecuta el gate de
derechos de assets, compila el portal, despliega y ejecuta smoke HTTP más el E2E
remoto. El procedimiento completo, con la auditoría de esos 14 checks y el
rollback conocido, está en
[DEPLOY_STAGING_PREFLIGHT.md](./DEPLOY_STAGING_PREFLIGHT.md).

Si falta `CLOUDFLARE_API_TOKEN`, el `preflight` **falla** con un error
explícito. Antes emitía un aviso y dejaba el run en verde con el job de
despliegue omitido; esa omisión silenciosa mantuvo staging cinco días con un
bundle anterior mientras los runs de `main` parecían correctos. La ejecución
manual `workflow_dispatch` mantiene el mismo control de checks y secretos.

### Verificación del release publicado

El despliegue y el smoke diario ejecutan
`tools/release/verify-deployed-bundle.mjs`, que compara el build local con el
contenido servido:

1. Lee los bundles que referencia `apps/web/dist/index.html` y los chunks que
   esos bundles importan.
2. Pide el HTML con una URL provista de nonce para obtener la copia del origen
   aunque el borde tenga HTML cacheado. No purga caché, no usa credenciales y
   no escribe nada remoto.
3. Exige que el HTML servido referencie exactamente esos bundles, que cada
   archivo responda `200` y que su SHA-256 coincida con el del build.
4. Compara el commit de `/release.json` con el commit desplegado.
5. Rechaza HTML reutilizable sin revalidar y reporta aparte la copia cacheada
   del borde (`cf-cache-status`) como aviso, nunca como falso PASS.

Los assets llevan hash de contenido y hoy responden
`cache-control: public, max-age=0, must-revalidate`; el HTML debe seguir
revalidando para que un despliegue nuevo no quede oculto. No hay service worker
que invalide.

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

## 7. Observabilidad del Worker

`[observability] enabled = true` solo declara la observabilidad; en Wrangler 4
los logs y las trazas tienen su propio bloque. Sin ellos el panel muestra ambas
pestañas desactivadas aunque `enabled` sea `true`, que es lo que pasa con la
versión desplegada el 2026-12-11:

```toml
[observability]
enabled = true

[observability.logs]
enabled = true
invocation_logs = true
persist = true

[observability.traces]
enabled = true
persist = true
```

La configuración se comprueba antes de desplegar:

```bash
npm run test:edge                      # incluye wrangler-config.test.mjs
npx -y wrangler@4 deploy --dry-run     # valida el esquema sin publicar
```

`--dry-run` no habla con la cuenta ni aplica la configuración. **Estado real
verificado el 2026-12-31:** la configuración del Worker se actualizó directamente
mediante la API de Cloudflare y el GET de `script-settings` confirmó
`observability.enabled=true`, `logs.enabled=true`, `logs.invocation_logs=true`,
`logs.persist=true`, `traces.enabled=true` y `traces.persist=true`. Por tanto,
los logs y las trazas ya están habilitados para el Worker actualmente activo.
Esto no publica un bundle nuevo: la versión de código sigue siendo la del
2026-12-11. La publicación del nuevo bundle ya no está bloqueada por el gate de
derechos —el gate pasa en `main@61009d39`— sino por la decisión del titular de
ejecutar el despliegue manual.

## 8. Estado de despliegue y bloqueos

Actualizado el 2027-01-02 con evidencia de solo lectura del titular:

| Elemento | Estado |
|---|---|
| Gate de derechos de assets | **PASA** en `main@61009d39` con 8 packs de ejecución aprobados para el alcance del juego |
| Worker | sirve la versión **6** (`e8bbbf57-668f-485c-a25f-8b35fb49df6f`), creada el 2026-12-11 00:50:58 UTC, 100 % de tráfico |
| Publicación de `main@61009d39` | **no realizada**. No hay run de `deploy-cloudflare.yml` para ese SHA |

Siguen siendo límites reales:

- **Historial legado 0018/0019 en Neon:** la rama `staging`
  (`br-misty-sky-bdjuwvex`) del proyecto `nemesis-cuba-test`
  (`frosty-resonance-96688864`) muestra 32 migraciones canónicas 0001–0032 y
  `schema_migration_legacy` con `0018_public_portal.sql → 0025` y
  `0019_admin_presence_editorial.sql → 0026`, archivadas el
  2026-12-30T22:30:18Z. Eso confirma la reconciliación **en esa rama**. **No
  está demostrado que Render use esa rama.** No se ejecutó SQL ni se escribió en
  Neon.
- **Despliegue desde `main`:** no realizado. `render.yaml` declara
  `branch: main` y `autoDeployTrigger: off`; el Blueprint no se sincroniza y
  fusionar el archivo no aplica configuración.
- **Worker:** sin bundle nuevo publicado. El marcador `/release.json` sigue sin
  acreditar un build de `main`. La preparación exacta está en
  [DEPLOY_STAGING_PREFLIGHT.md](./DEPLOY_STAGING_PREFLIGHT.md).

El Environment `staging` sí tiene `CLOUDFLARE_API_TOKEN`,
`CLOUDFLARE_ACCOUNT_ID`, `STAGING_SITE_ORIGIN`, `E2E_USERNAME` y
`E2E_PASSWORD`. El backend, la base de datos, el secreto del borde y el correo
de staging responden. Estos bloqueos son externos y verificables. No se
sustituyen por una URL inventada ni por un despliegue simulado.
