# Preflight y registro del despliegue de staging — Worker y assets

**Corte:** 2027-01-02 UTC · `main@61009d39ca2a724f5e8c7eb2e3f7cef4ad313eba`
**Estado:** el despliegue **se ejecutó** (run `53308003681`) y el Worker publicó
`main@61009d39`. El run quedó en `failure` por el smoke E2E remoto, no por el
despliegue. Este documento es la **fuente canónica** del preflight, del estado
publicado y del rollback; el procedimiento operativo de ejecución se documenta
en `docs/operations/STAGING_DEPLOY_RUNBOOK.md` (PR #194, pendiente de fusión).

**Alcance:** nada de este documento despliega, sincroniza Render, aprueba un
plan de Blueprint ni escribe en Neon. Lo que se marca como «workflow» lo ejecuta
`deploy-cloudflare.yml`; lo que se marca como «titular» solo puede hacerlo él.

## 1. Hechos verificados en este corte

| Hecho | Evidencia | Quién |
|---|---|---|
| `main` apunta a `61009d39` (squash de #185) | `git rev-parse origin/main` | agente |
| Los 14 checks obligatorios del workflow existen y están en `success` para ese SHA | §3 | agente |
| La lista `required` de `deploy-cloudflare.yml` no está desfasada | `node --test tools/ci/workflow-consistency.test.mjs` → 11/11 | agente |
| El gate de derechos de assets pasa en `main@61009d39` | `node tools/assets-gallery/distribution-gate.mjs` → `PASS — 8 recursos` | agente |
| El contrato del borde pasa localmente | `npm run test:edge` → 13/13 | agente |
| El verificador de bundle pasa sus pruebas | `npm run test:release` → 28/28 | agente |
| El despliegue se ejecutó sobre `61009d39` | run `53308003681` (`workflow_dispatch`), job `165088583335` | agente |
| Gate de assets, build, upload de 49 archivos, smoke HTTP y verificador del bundle: `success` | pasos 6, 7, 9, 10 y 11 del job `165088583335` | agente |
| El run terminó en `failure` por **dos respuestas 503** en el smoke E2E remoto (`1280x720`) | paso 13 del job `165088583335`; §6 | agente |
| El Worker publicó la versión **7** (`5bb3a70b-30b2-4717-9970-93ac3b11a3ac`), deployment `6f4d2158-632c-4746-a62b-b7473161afce`, 100 % de tráfico | API de Cloudflare (lectura del titular) | titular |
| `release.json` público declara `commit: 61009d39` | marcador `/release.json` | titular |
| Artifact `staging-deploy-53308003681` = `18470156441`, caduca 2027-01-16 | API de Actions | agente |

La versión 7, su deployment y el `release.json` son **evidencia de solo lectura
del titular**: este agente no tiene token de Cloudflare y no consultó esa API ni
ejecutó `wrangler`.

## 2. Estado por capas: Worker, backend, base de datos y Blueprint

Son cuatro superficies distintas que **no se sincronizan entre sí**. Un
despliegue correcto del Worker no actualiza el backend; un backend antiguo no
invalida la base de datos; y el Blueprint no es el servicio en ejecución.

| Capa | Estado al 2027-01-02 | Evidencia | Límite |
|---|---|---|---|
| **Worker de borde (Cloudflare)** | versión **7**, `5bb3a70b-30b2-4717-9970-93ac3b11a3ac`, deployment `6f4d2158-632c-4746-a62b-b7473161afce`, 100 % de tráfico, `release.json` = `61009d39` | run `53308003681` + API de Cloudflare (titular) | el smoke E2E remoto del mismo run falló por dos 503; no se identificó el recurso (§6) |
| **Backend autoritativo (Render)** | servicio `srv-dcdjqi6k1f9s738rt16g` activo, rama `main`, `autoDeployTrigger: off`; el deploy live sigue en **`77ba3931`**, **18 commits por detrás** de `main` | panel de Render (titular) | el código de la API **no** es `61009d39`; publicarlo requiere una acción del titular |
| **Base de datos (Neon)** | Render arranca contra el endpoint `ep-lingering-term-bd271k1j`, que Neon mapea al proyecto `nemesis-cuba-test`, rama **`staging`** (`br-misty-sky-bdjuwvex`); logs de Render del 2-ene: **32 migraciones already applied, 0 pending**, kernel `READY` | logs de Render + consola de Neon (titular) | confirma el **esquema**; no demuestra que el código de Render sea el de `main` |
| **Blueprint de Render** | `exs-dcdjg1d9fdbs739rgm80` **pausado**, `autoSync: false`, rama antigua `feature/frontend-progressive-development`, última sincronización el 11-dic | panel de Render (titular) | no es la fuente del servicio en ejecución; **no aprobar un plan** sin revisar qué cambia (§5) |

Consecuencias operativas:

- El portal público ya sirve el bundle de `main@61009d39`; la frase «Worker sin
  bundle nuevo publicado» ya no es cierta y no debe repetirse.
- La reconciliación de Neon **sí está confirmada en la rama que usa Render**
  (32/32 y kernel `READY`), incluidos `0018 → 0025` y `0019 → 0026` archivados.
  Lo que sigue pendiente es el **código** del backend, no el esquema.
- El Blueprint pausado con una rama inexistente no puede considerarse
  configuración vigente. Sincronizarlo o aprobar su plan es decisión del
  titular, fuera de `deploy-cloudflare.yml`.

## 3. Auditoría de los 14 gates contra los checks reales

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
El despliegue `53308003681` volvió a comprobarlos antes de publicar. Por eso este
preflight no cambia `deploy-cloudflare.yml` ni añade ningún bypass.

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

Ejecución local en este corte: **11/11 en verde**. Si un nombre cambia en el
workflow que lo produce, este test falla antes de que el despliegue espere 30
minutos un check inexistente.

## 4. Runbook paso a paso

### 4.1 Antes de disparar (solo titular)

1. Confirmar que el SHA que se va a desplegar es el `HEAD` de `main` y que es el
   build que se quiere publicar. Un `main` que se mueve durante la espera de
   checks no se despliega: el workflow fija `DEPLOY_SHA` al SHA del dispatch.
2. Verificar que el Environment `staging` de GitHub conserva
   `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `STAGING_SITE_ORIGIN`,
   `E2E_USERNAME` y `E2E_PASSWORD`. El workflow comprueba su presencia sin
   imprimir valores; el agente no debe leerlos.
3. Elegir una ventana sin otros despliegues. La concurrencia `deploy-staging` es
   `cancel-in-progress: false`: dos dispatches se serializan.
4. No sincronizar el Blueprint de Render ni activar `autoDeployTrigger`
   (§2 y §5). Este workflow no toca Render.

### 4.2 Preflight reproducible (lo puede ejecutar el agente)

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

### 4.3 Verificar los checks del SHA (lo puede ejecutar el agente)

```bash
SHA="$(git rev-parse origin/main)"
gh api --paginate --slurp \
  "repos/Lean031110/NEMESIS_Cuba/commits/$SHA/check-runs?filter=all&per_page=100" \
| jq -r '.[].check_runs[]
    | select(.app.slug == "github-actions")
    | [.name, .status, (.conclusion // "-")] | @tsv' \
| sort
```

Deben aparecer los 14 nombres de §3 en `completed`/`success`. El workflow repite
esta comprobación con reintentos y falla si alguno queda `missing` o `pending`
tras 30 minutos.

### 4.4 Disparar el workflow (solo titular)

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

### 4.5 Qué ejecuta el workflow automáticamente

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
| `Smoke E2E remoto` | portal público y sesión si hay credenciales; registra cada respuesta `>= 400` (§6) | falla el job |
| `Resumen del despliegue` y artifact | `staging-deploy-<run_id>` con `deploy.log` y `artifacts/e2e-remote`, retención 14 días | — |

### 4.6 Marcador de commit del Worker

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
despliegue no debe darse por bueno. En el corte actual devuelve `61009d39`.

### 4.7 Evidencia que hay que conservar

- URL del run de `deploy-cloudflare.yml` y su `head_sha`.
- Artifact `staging-deploy-<run_id>` (14 días) y `release-verification.json`.
- `GITHUB_STEP_SUMMARY` con commit, URL y resultado.
- Respuesta de `/release.json` con el commit esperado.
- Resultado del smoke E2E remoto y, si falla,
  `artifacts/e2e-remote/<run>/network-<viewport>.json`. Si no hay
  `E2E_USERNAME`/`E2E_PASSWORD`, el workflow valida el portal público pero no la
  sesión: hay que decirlo, no presentarlo como sesión probada.

## 5. Preflight de Render, Neon y Blueprint (solo lectura)

Checklist que el titular recorre **antes** de aprobar o sincronizar cualquier
cosa en Render. Todo es lectura: no se aprueba ningún plan, no se sincroniza el
Blueprint y no se pulsa «Deploy».

1. **Revisar el plan del Blueprint antes de aprobarlo.** El Blueprint
   `exs-dcdjg1d9fdbs739rgm80` está pausado, con `autoSync: false` y la rama
   antigua `feature/frontend-progressive-development`. Al reanudarlo, Render
   propone un plan que puede **recrear** el servicio: leer la lista de cambios
   (servicio nuevo, borrado, variables, disco, plan) y rechazar el plan si no
   coincide con `render.yaml`. No aprobar un plan a ciegas.
2. **Preservar las claves.** Antes de aplicar cualquier cambio, exportar la
   lista de variables del servicio (nombres, no valores) y compararla con
   `render.yaml`: `DATABASE_URL`, `MIGRATION_DATABASE_URL`, `EDGE_PROXY_SECRET`,
   `ADMIN_SECRET_KEY`, `BREVO_API_KEY`, `MAIL_FROM`, `APP_ORIGIN`, `WORLD_ID`,
   `DB_POOL_MAX`, `MAIL_TRANSPORT`, `ECONOMY_RULE_SET_ALLOW_TEST_ONLY`,
   `EMAIL_VERIFICATION_REQUIRED`, `NODE_ENV`. Un plan que borre variables o las
   sustituya por valores vacíos rompe el borde (`403`/`503`) aunque el servicio
   arranque.
3. **Confirmar el SHA del deploy.** En Render → servicio
   `srv-dcdjqi6k1f9s738rt16g` → *Deploys*: el live actual es `77ba3931` y **no**
   es `main@61009d39`. Para publicar el código de `main` hace falta un deploy
   explícito del titular (`autoDeployTrigger` está en `off`).
4. **Revisar el migrador como no-op.** En los logs del arranque debe aparecer
   `32 migraciones already applied, 0 pending` y ningún `applying`. Un
   `applying` inesperado significa que el código desplegado espera migraciones
   distintas: detenerse antes de continuar.
5. **`/ready` debe responder `200`** con
   `{"database":"ok","migrations":{"applied":32,"expected":32},"kernel":"READY"}`
   a través del Worker. Un `503` con `reason` enumera la causa
   (`database_unavailable`, `migrations_pending`, `kernel_not_ready`, …); no se
   interpreta ni se rodea.
6. **Kernel en `READY`.** `kernel: READY` en `/ready` y, si hace falta detalle,
   `/health/kernel` (protegido por el secreto del borde). Un módulo `DEGRADED`
   se documenta; un `FAILED` es un despliegue fallido.
7. **Smoke a través del Worker, no del backend directo.** El backend solo acepta
   peticiones con `x-nemesis-edge-secret`; probar `https://<render>/...` a mano
   devuelve `403` y no dice nada del producto. El smoke válido es `/health`,
   `/ready`, `/public/status`, `/public/stats`, `/robots.txt`, `/sitemap.xml` y
   las rutas HTML a través del Worker.
8. **Rollback definido antes de empezar.** Worker: versión anterior en
   Cloudflare (§7). Backend: el deploy anterior en Render (*Deploys* →
   *Rollback*). Base de datos: no se revierte; las migraciones son solo de
   avance.

## 6. Smoke E2E remoto: qué falló en `53308003681` y qué falta

- El paso «Smoke E2E remoto» recibió **dos** errores de consola en el viewport
  `1280x720`:
  `Failed to load resource: the server responded with a status of 503 ()`.
- El mensaje de Chromium **no incluye la URL** y el artifact del run solo
  contenía capturas y `deploy.log`, así que **el recurso afectado no se
  identificó**. No se atribuye al Worker, a Render ni a un asset concreto.
- Los logs de request de Render del mismo E2E no muestran 503, y `/ready` y el
  contenido público responden `200`; `/auth/session` `401` sin cookie es normal.
  Eso **no** descarta al backend: los logs de request no cubren el intervalo
  completo ni el arranque en frío del servicio.
- Re-medición de solo lectura del 2027-01-02 con el smoke público (sin
  credenciales, solo `GET`): `result: PASS` en `360x640` y `1280x720`, **0
  respuestas 5xx**. Es decir, el fallo no se reproduce hoy.
- La instrumentación que permitirá identificar el recurso en la próxima
  ejecución está en `tools/e2e/network-log.mjs` y `tools/e2e/remote.mjs`
  (`page.on('response')` y `page.on('requestfailed')`, ruta sin query). Un `5xx`
  sigue haciendo fallar el smoke.
- **No se repitió el E2E autenticado**: crea sesión y navega el juego. La
  próxima ejecución autenticada la decide el titular al disparar el despliegue.

## 7. Rollback conocido

Cloudflare conserva las versiones del Worker. La versión publicada es la **7**
(`5bb3a70b-30b2-4717-9970-93ac3b11a3ac`, deployment
`6f4d2158-632c-4746-a62b-b7473161afce`, 100 % de tráfico). La anterior conocida
es la **6** (`e8bbbf57-668f-485c-a25f-8b35fb49df6f`, 2026-12-11 00:50:58 UTC).
Un rollback devuelve el script y los assets anteriores; **no** revierte Render,
Neon ni migraciones.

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

## 8. Automático frente a titular

| Acción | Quién |
|---|---|
| Elegir el SHA y la ventana | titular |
| Mantener secretos y variables del Environment `staging` | titular |
| Disparar `workflow_dispatch` con `confirm_deploy=true` | titular |
| Decidir un rollback | titular |
| Reanudar, sincronizar o aprobar el plan del Blueprint de Render | titular; fuera de este workflow |
| Desplegar el backend de Render desde `main` | titular; fuera de este workflow |
| Reconciliar o migrar Neon | titular; fuera de este workflow |
| Verificar los 14 gates y ejecutar preflight local | agente |
| Gate de derechos, build, deploy, smoke, verificador y E2E remoto | workflow |
| Conservar y citar la evidencia | agente y titular |

## 9. Matriz de fallos

| Síntoma | Causa probable | Acción |
|---|---|---|
| `Checks fallidos: …` | un gate del SHA no está verde | no desplegar; arreglar el gate y volver a ejecutar CI |
| `Tiempo agotado esperando checks: …` | un nombre no se publica o sigue `pending` | revisar `tools/ci/workflow-consistency.test.mjs`; no añadir un bypass |
| `DISTRIBUTION GATE BLOCKED` | un recurso de ejecución no tiene derechos aprobados | no publicar; el titular revisa evidencia; no cambiar `rights-cleared`/`approved` |
| `/public/status` ≠ 200 | Render o el secreto del borde | revisar Render y `NEMESIS_EDGE_SECRET`; no inventar URL |
| `/auth/session` ≠ 401 | el borde no llega a la API | revisar `BACKEND_ORIGIN` y el proxy |
| `/ready` con `503` | base no disponible, migraciones pendientes o kernel no listo | leer el `reason`; no desplegar código distinto al esquema |
| `/release.json` devuelve HTML | el bundle publicado no es el nuevo | tratarlo como despliegue fallido y evaluar rollback |
| Verificador `FAIL` por SHA-256 | HTML cacheado o assets distintos | repetir la verificación; no purgar caché sin decisión del titular |
| E2E remoto falla con `5xx` | fallo del Worker, del backend o de un asset | abrir `network-<viewport>.json` del artifact: trae método, ruta, estado y tipo de recurso |
| E2E remoto falla solo en sesión | faltan credenciales | declarar «portal público, sesión no probada» |

## 10. Límites de este documento

- No se ejecutó `workflow_dispatch`, `wrangler deploy`, `wrangler rollback`,
  Render deploy/sync, plan de Blueprint ni SQL en Neon.
- No se leyeron valores de secretos ni variables del Environment `staging`.
- No se consultó la API de Cloudflare en esta sesión: la versión 7, su
  deployment y el `release.json` son evidencia del titular.
- El estado de Render, sus logs, el endpoint de Neon y el Blueprint son
  evidencia del titular. El agente no tiene token de Render ni de Neon.
- Que el Worker sirva `61009d39` **no** demuestra que el backend de Render corra
  desde `main`: el deploy live sigue en `77ba3931`. La base de datos sí está
  confirmada en la rama `staging` con 32/32 y kernel `READY`.

Véase también [CLOUDFLARE_DEPLOYMENT.md](./CLOUDFLARE_DEPLOYMENT.md) y
[STAGING_READINESS_2026-12-30.md](./STAGING_READINESS_2026-12-30.md).
