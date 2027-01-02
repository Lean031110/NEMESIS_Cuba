# Despliegue del borde en Cloudflare

**Estado observado (2026-12-11, histórico).** En ese corte el Worker
`nemesis-cuba-edge` respondía en
`https://nemesis-cuba-edge.lean031110-lba.workers.dev` y el backend Render
`https://nemesis-cuba-test-api-74wj.onrender.com` informaba `/ready` con **19**
migraciones aplicadas. Ese dato es del build de entonces y ya no describe la
base en uso: la referencia vigente es `applied:32 / expected:32`, verificada por
GET y registrada en
[STAGING_READINESS_2026-12-30.md](./STAGING_READINESS_2026-12-30.md). El
secreto compartido del borde funcionaba: `/public/status` devolvía 200 a través
del Worker y 403 directamente en Render, y el `APP_ORIGIN` de Render aceptaba
exactamente el origen del Worker.

El bundle estático que sirve el Worker sigue siendo el del 2026-12-11. El
despliegue es **manual y protegido**: `workflow_dispatch` desde
`refs/heads/main`, solo por el titular `Lean031110` y con `confirm_deploy=true`;
**no** tiene trigger por push ni por otra rama. El Environment `staging` de
GitHub es el que guarda `CLOUDFLARE_API_TOKEN`. No se declara el portal como
release actualizado hasta completar ese despliegue y repetir el smoke. Los
pasos, los criterios de PASS/FAIL y la reversión están en
[STAGING_DEPLOY_RUNBOOK.md](./STAGING_DEPLOY_RUNBOOK.md).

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

- **Staging (`deploy-cloudflare.yml`) es un entorno público de distribución.** El Worker expone el portal y el juego en una URL pública (`workers.dev` o `STAGING_SITE_ORIGIN`). Por eso el workflow ejecuta obligatoriamente `node tools/assets-gallery/distribution-gate.mjs` antes de compilar y publicar. Mientras los recursos de ejecución sigan en `draft`, el gate bloquea el despliegue aunque los checks de CI estén verdes.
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

En CI, el workflow `Desplegar staging — Worker y assets` **solo** se ejecuta por
`workflow_dispatch` desde `main`, por el titular y con `confirm_deploy=true`. No
se dispara al terminar `CI` ni por push, ni en `main` ni en ninguna otra rama.
Cuando se ejecuta, espera a que todos los checks obligatorios del mismo SHA
estén verdes (CI, E2E, PostgreSQL 17/18, P1, P2, economía, migraciones,
contenedor y secretos), ejecuta el gate de derechos de assets, compila el
portal, despliega y ejecuta smoke HTTP más el E2E remoto.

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
2026-12-11, y la publicación del nuevo bundle continúa bloqueada por el gate
de derechos de assets. El próximo deploy autorizado publicará el código nuevo
con esta observabilidad ya habilitada.

## 8. Bloqueos actuales

Estado re-verificado el 2027-01-02 sobre
`main@61009d39ca2a724f5e8c7eb2e3f7cef4ad313eba`. El detalle de solo lectura está
en [`STAGING_READINESS_2026-12-30.md`](STAGING_READINESS_2026-12-30.md):

| Bloqueo | Consecuencia |
|---|---|
| Bundle anterior en el Worker (2026-12-11) | el smoke remoto de portada falla; no se anuncia como release actualizado |
| Ningún despliegue ejecutado desde el `main` actual | el Worker no sirve `/release.json` con el SHA vigente |

El gate de derechos de assets **ya no bloquea**. La afirmación anterior («8 packs
en `draft` detienen el job») quedó obsoleta al integrarse #172: sobre
`main@61009d39` el registro tiene 8 recursos `approved`/`rights-cleared` y 30
`draft`/`owner-review-required` que no son de ejecución, y

```text
$ node tools/assets-gallery/distribution-gate.mjs
DISTRIBUTION GATE PASS — 8 recursos de ejecución aprobados con evidencia de derechos.
```

El gate sigue siendo obligatorio y puede volver a fallar si se añade un recurso
runtime sin aprobación; lo que se retira es la afirmación de que hoy bloquea.

Siguen siendo bloqueos reales:

- **Historial legado 0018/0019:** reconciliación pendiente / no demostrada. Los
  GET solo muestran 32/32 migraciones aplicadas de la base en uso; no exponen
  `schema_migration_legacy`. No se ejecutaron escrituras en Neon.
- **Despliegue desde `main`:** no realizado. El backend está operativo, pero no
  se demostró que corra desde `main`. `render.yaml` declara `branch: main` y
  `autoDeployTrigger: off`; el Blueprint no se sincroniza y fusionar el archivo
  no aplica configuración.
- **Worker:** sin bundle nuevo publicado.

El Environment `staging` sí tiene `CLOUDFLARE_API_TOKEN`,
`CLOUDFLARE_ACCOUNT_ID`, `STAGING_SITE_ORIGIN`, `E2E_USERNAME` y
`E2E_PASSWORD`. El backend, la base de datos, el secreto del borde y el correo
de staging responden. Estos bloqueos son externos y verificables. No se
sustituyen por una URL inventada ni por un despliegue simulado.
