# Preflight del despliegue de staging — Worker y assets

**Corte:** 2027-01-02 UTC · `main@61009d39ca2a724f5e8c7eb2e3f7cef4ad313eba`
**Alcance:** preparar el despliegue manual de `.github/workflows/deploy-cloudflare.yml`
sin ejecutarlo. Este documento no despliega, no sincroniza Render y no escribe
en Neon. Lo que aquí se marca como «automático» lo ejecuta el workflow cuando el
titular lo dispara; lo que se marca como «titular» solo puede hacerlo él.

## 1. Hechos verificados en este corte

| Hecho | Evidencia |
|---|---|
| `main` apunta a `61009d39` (squash de #185) | `git rev-parse origin/main` |
| Los 14 checks obligatorios del workflow existen y están en `success` para ese SHA | §2, consulta `GET /commits/61009d39…/check-runs?filter=all` con el mismo filtro del workflow |
| La lista `required` de `deploy-cloudflare.yml` no está desfasada | `node --test tools/ci/workflow-consistency.test.mjs` → 11/11 |
| El gate de derechos de assets pasa en `main@61009d39` | `node tools/assets-gallery/distribution-gate.mjs` → `PASS — 8 recursos` |
| El contrato del borde pasa localmente | `npm run test:edge` → 13/13 |
| El verificador de bundle pasa sus pruebas | `npm run test:release` → 28/28 |
| Cloudflare sirve una versión anterior a este `main` | última versión: **6**, ID `e8bbbf57-668f-485c-a25f-8b35fb49df6f`, creada **2026-12-11 00:50:58 UTC**, tráfico 100 % |
| No hay evidencia de publicación de `main@61009d39` | no existe run de `deploy-cloudflare.yml` para ese SHA; el `release.json` público sigue sin corresponder a un bundle nuevo |

La afirmación «Cloudflare sirve la versión 6» es del titular y de solo lectura.
Este agente no consultó la API de Cloudflare ni ejecutó `wrangler`.

## 2. Auditoría de los 14 gates contra los checks reales

El job `deploy` espera cada nombre con
`check-runs?filter=all&per_page=100`, filtrando `app.slug == github-actions` y
`head_sha == DEPLOY_SHA`, y toma el último por `id`. La consulta de auditoría usó
el mismo filtro. Resultado para `61009d39`:

| # | Check obligatorio | Conclusión | Workflow run | Check run / job |
|---|---|---|---|---|
| 1 | `Node 22 — formato, diseño, lint, tipos, pruebas y build` | success | 53205309946 | 164761529330 |
| 2 | `Chromium headless · 5 viewports` | success | 53205309960 | 164761528958 |
| 3 | `Economía PG17` | success | 53205310002 | 164761529057 |
| 4 | `Laboratorio P1 · PostgreSQL 17` | success | 53205310027 | 164761529905 |
| 5 | `Laboratorio P2 · PostgreSQL 17` | success | 53205310042 | 164761529720 |
| 6 | `Laboratorio PG17` | success | 53205310021 | 164761529726 |
| 7 | `Economía PG18` | success | 53205310002 | 164761529410 |
| 8 | `Laboratorio P1 · PostgreSQL 18` | success | 53205310027 | 164761529843 |
| 9 | `Laboratorio P2 · PostgreSQL 18` | success | 53205310042 | 164761529451 |
| 10 | `Laboratorio PG18` | success | 53205310021 | 164761529792 |
| 11 | `Escaneo de secretos (árbol actual)` | success | 53205309946 | 164761528869 |
| 12 | `Imagen de contenedor y Compose` | success | 53205310027 | 164761529662 |
| 13 | `Actualización 0001 → 0032 · PostgreSQL 17` | success | 53205310021 | 164761529643 |
| 14 | `Actualización 0001 → 0032 · PostgreSQL 18` | success | 53205310021 | 164761529338 |

**Resultado:** 14/14 nombres coinciden exactamente y 14/14 están en `success`.
No falta ningún gate y ningún nombre está desfasado. Por eso esta PR no cambia
`deploy-cloudflare.yml` ni añade ningún bypass.

El SHA tiene 26 check-runs en total. Los 12 restantes no son gates del
despliegue: CodeQL `Analyze (actions)` ×2 y `Analyze (javascript-typescript)`
×2, `SonarCloud Code Analysis`, `Dependabot` ×4, `Compilar APK y pruebas
unitarias`, `Build web para la prueba de emulador` y `Prueba instrumentada en
emulador`.

### Guarda automática contra la deriva

`tools/ci/workflow-consistency.test.mjs` ya ata los dos extremos:

- la lista `required` no puede perder ni cambiar ningún nombre;
- cada nombre lo debe producir un job real, con la matriz expandida;
- cada nombre debe pertenecer a un workflow que corre en `push` a `main`;
- el despliegue no puede esperar sus propios jobs;
- el trigger no puede volver a ser `push`/`pull_request`/`schedule`;
- `confirm_deploy` es booleano y `false` por defecto;
- las guardas de rama, actor, `triggering_actor` y confirmación siguen presentes.

Ejecución local en este corte: **11/11 en verde**. Si en el futuro un nombre
cambia en el workflow que lo produce, este test falla antes de que el
despliegue espere 30 minutos un check inexistente. No hay que confiar en una
revisión manual.

## 3. Runbook paso a paso

### 3.1 Antes de disparar (solo titular)

1. Confirmar que el SHA que se va a desplegar es el `HEAD` de `main` y que es
   el build que se quiere publicar. Un `main` que se mueve durante la espera de
   checks no se despliega: el workflow fija `DEPLOY_SHA` al SHA del dispatch.
2. Verificar que el Environment `staging` de GitHub conserva
   `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `STAGING_SITE_ORIGIN`,
   `E2E_USERNAME` y `E2E_PASSWORD`. El workflow comprueba su presencia sin
   imprimir valores; el agente no debe leerlos.
3. Elegir una ventana sin otros despliegues. La concurrencia
   `deploy-staging` es `cancel-in-progress: false`: dos dispatches se serializan.
4. No sincronizar el Blueprint de Render ni activar `autoDeployTrigger`.
   `render.yaml` declara `branch: main` y `autoDeployTrigger: off`. Este
   workflow no toca Render.

### 3.2 Preflight reproducible (lo puede ejecutar el agente)

```bash
git fetch origin
git rev-parse origin/main                    # debe imprimir el SHA elegido

npm ci
node tools/assets-gallery/distribution-gate.mjs   # DISTRIBUTION GATE PASS
npm run test:edge                            # 13/13
npm run test:release                         # 28/28
node --test tools/ci/workflow-consistency.test.mjs # 11/11
npm run build                                # build completo de workspaces
```

`npm run build -w @nemesis/web` aislado no basta en un checkout limpio: falla
si los `dist` de los workspaces aún no existen. El workflow usa `npm run build`
completo.

Esta ejecución local es QA, no distribución. No publica nada y no sustituye al
gate del workflow ni al smoke remoto.

### 3.3 Verificar los checks del SHA (lo puede ejecutar el agente)

```bash
SHA="$(git rev-parse origin/main)"
gh api --paginate --slurp \
  "repos/Lean031110/NEMESIS_Cuba/commits/$SHA/check-runs?filter=all&per_page=100" \
| jq -r '.[].check_runs[]
    | select(.app.slug == "github-actions")
    | [.name, .status, (.conclusion // "-")] | @tsv' \
| sort
```

Deben aparecer los 14 nombres de §2 en `completed`/`success`. El workflow
repite esta comprobación con reintentos y falla si alguno queda `missing` o
`pending` tras 30 minutos.

### 3.4 Disparar el workflow (solo titular)

```bash
gh workflow run deploy-cloudflare.yml \
  --repo Lean031110/NEMESIS_Cuba \
  --ref main \
  -f confirm_deploy=true
```

El agente **no** ejecuta este comando. Requiere `refs/heads/main`, actor y
`triggering_actor` `Lean031110`, y `confirm_deploy=true`. `site_origin` es
opcional; si se omite se usa `vars.STAGING_SITE_ORIGIN` o la URL de
`wrangler.toml`.

### 3.5 Qué ejecuta el workflow automáticamente

| Paso | Qué comprueba | Si falla |
|---|---|---|
| `autorizacion` | rama `main`, actor y `triggering_actor` `Lean031110`, `confirm_deploy=true` | no arranca nada |
| `preflight` | `CLOUDFLARE_API_TOKEN` presente y SHA no vacío | error explícito; no se omite en silencio |
| `Esperar los checks obligatorios del SHA` | los 14 gates en `success` para `DEPLOY_SHA` | error con los nombres pendientes o fallidos |
| `Instalar dependencias` | `npm ci` reproducible | aborta antes de tocar Cloudflare |
| `Gate de derechos de assets` | 8 packs de ejecución aprobados y `distributionReady` coherentes | bloquea la distribución, exit 1 |
| `Compilar el build completo` | todos los workspaces | aborta |
| `Resolver cuenta de Cloudflare` | solo si falta `CLOUDFLARE_ACCOUNT_ID` | aborta |
| `Desplegar Worker y assets` | `wrangler deploy` con `wrangler.toml` | aborta |
| `Smoke posterior al despliegue` | `/health`, `/robots.txt`, `/sitemap.xml`, `/public/status`, 24 rutas HTML y `/auth/session` 401 con `unauthenticated` | falla el job |
| `Verificar que el Worker publicó el bundle compilado` | HTML servido, chunks, SHA-256 de cada asset, `/release.json` y commit esperado | falla el job |
| `Smoke E2E remoto` | portal público y sesión si hay credenciales | falla el job |
| `Resumen del despliegue` y artifact | `staging-deploy-<run_id>` con `deploy.log` y `artifacts/e2e-remote`, retención 14 días | — |

### 3.6 Marcador de commit del Worker

`apps/web/vite.config.ts` escribe `apps/web/dist/release.json` en cada build con
`schema: 1`, `commit` (`GITHUB_SHA` o `git rev-parse HEAD`) y `builtAt`. El
workflow hace checkout del SHA exacto y ejecuta:

```bash
node tools/release/verify-deployed-bundle.mjs \
  --base-url "$EDGE_URL" \
  --expect-commit "$DEPLOY_SHA" \
  --attempts 6 --delay-ms 5000
```

Para acreditarlo a mano, sin credenciales:

```bash
curl -fsS "https://<worker>/release.json?nemesis_release_probe=$(date +%s)"
```

Debe devolver JSON con `commit` igual al SHA desplegado. Si devuelve HTML del
SPA, el Worker está sirviendo un bundle sin `release.json` (build anterior) y el
despliegue no debe darse por bueno.

### 3.7 Evidencia que hay que conservar

- URL del run de `deploy-cloudflare.yml` y su `head_sha`.
- Artifact `staging-deploy-<run_id>` (14 días) y `release-verification.json`.
- `GITHUB_STEP_SUMMARY` con commit, URL y resultado.
- Respuesta de `/release.json` con el commit esperado.
- Resultado del smoke E2E remoto. Si no hay `E2E_USERNAME`/`E2E_PASSWORD`, el
  workflow valida el portal público pero no la sesión: hay que decirlo, no
  presentarlo como sesión probada.

## 4. Rollback conocido

Cloudflare conserva las versiones del Worker. La última versión anterior
conocida es la **6** (`e8bbbf57-668f-485c-a25f-8b35fb49df6f`, 2026-12-11
00:50:58 UTC, 100 % de tráfico). Un rollback devuelve el script y los assets
anteriores; no revierte Render, Neon ni migraciones.

```bash
# Solo titular, y solo si el smoke o el verificador fallan tras publicar.
npx -y wrangler@4 deployments list --config wrangler.toml
npx -y wrangler@4 rollback e8bbbf57-668f-485c-a25f-8b35fb49df6f --config wrangler.toml
```

También está en el panel de Cloudflare: Workers & Pages → `nemesis-cuba-edge` →
Deployments → versión anterior → Rollback.

Después de un rollback:

- `/release.json` volverá a faltar o a declarar el commit antiguo; es lo
  esperado, no un fallo nuevo.
- El smoke remoto de portada puede volver a fallar por el bundle antiguo.
- Hay que registrar el rollback con hora, versión y motivo. No se borra la
  evidencia del intento fallido.

Este agente no ejecutó ningún rollback.

## 5. Automático frente a titular

| Acción | Quién |
|---|---|
| Elegir el SHA y la ventana | titular |
| Mantener secretos y variables del Environment `staging` | titular |
| Disparar `workflow_dispatch` con `confirm_deploy=true` | titular |
| Decidir un rollback | titular |
| Sincronizar Render o cambiar `autoDeployTrigger` | titular; fuera de este workflow |
| Reconciliar la historia legada de Neon | titular; fuera de este workflow |
| Verificar los 14 gates y ejecutar preflight local | agente |
| Gate de derechos, build, deploy, smoke, verificador y E2E remoto | workflow |
| Conservar y citar la evidencia | agente y titular |

## 6. Matriz de fallos

| Síntoma | Causa probable | Acción |
|---|---|---|
| `Checks fallidos: …` | un gate del SHA no está verde | no desplegar; arreglar el gate y volver a ejecutar CI |
| `Tiempo agotado esperando checks: …` | un nombre no se publica o sigue `pending` | revisar `tools/ci/workflow-consistency.test.mjs`; no añadir un bypass |
| `DISTRIBUTION GATE BLOCKED` | un recurso de ejecución no tiene derechos aprobados | no publicar; el titular revisa evidencia; no cambiar `rights-cleared`/`approved` |
| `/public/status` ≠ 200 | Render o el secreto del borde | revisar Render y `NEMESIS_EDGE_SECRET`; no inventar URL |
| `/auth/session` ≠ 401 | el borde no llega a la API | revisar `BACKEND_ORIGIN` y el proxy |
| `/release.json` devuelve HTML | el bundle publicado no es el nuevo | tratarlo como despliegue fallido y evaluar rollback |
| Verificador `FAIL` por SHA-256 | HTML cacheado o assets distintos | repetir la verificación; no purgar caché sin decisión del titular |
| E2E remoto falla solo en sesión | faltan credenciales | declarar «portal público, sesión no probada» |

## 7. Límites de este documento

- No se ejecutó `workflow_dispatch`, `wrangler deploy`, `wrangler rollback`,
  Render deploy/sync ni SQL en Neon.
- No se leyeron valores de secretos ni variables del Environment `staging`.
- No se consultó la API de Cloudflare en esta sesión: la versión 6 y su ID son
  evidencia del titular.
- La rama Neon `br-misty-sky-bdjuwvex` está reconciliada según lectura del
  titular, pero **no está demostrado que Render use esa rama**. Ese vínculo
  sigue pendiente y no se afirma aquí.
- Un despliegue correcto del Worker no demuestra que Render corra desde `main`
  ni que Neon esté reconciliado en la rama que usa Render.

Véase también [CLOUDFLARE_DEPLOYMENT.md](./CLOUDFLARE_DEPLOYMENT.md) y
[STAGING_READINESS_2026-12-30.md](./STAGING_READINESS_2026-12-30.md).
