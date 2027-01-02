# Runbook de despliegue de staging

Procedimiento operativo para publicar staging y para decidir si el resultado es
**PASS** o **FAIL**. Es un documento de ejecución, no de estado.

**Fuente canónica del preflight:** [DEPLOY_STAGING_PREFLIGHT.md](./DEPLOY_STAGING_PREFLIGHT.md)
(PR #195). Allí viven la auditoría de los 14 checks, el estado publicado por
capas, el preflight de Render/Neon/Blueprint de solo lectura y el rollback
conocido. Este runbook **no los repite**: describe qué hace el titular, cuándo
un resultado es PASS o FAIL y qué evidencia queda.

Estado vivo: [CURRENT_STATUS](../status/CURRENT_STATUS.md) y
[STAGING_READINESS_2026-12-30.md](./STAGING_READINESS_2026-12-30.md).

Ninguna afirmación de este runbook sustituye a una comprobación real. Un
despliegue omitido, abortado o no verificado **no es** un despliegue correcto.

## 0. Cuatro capas distintas

Staging son **cuatro** superficies independientes que no se sincronizan entre
sí. Confundirlas produce diagnósticos falsos: un Worker publicado no arregla el
backend, y un backend antiguo no invalida la base de datos.

| Capa | Qué publica | Cómo se publica | Estado al 2027-01-02 |
|---|---|---|---|
| Cloudflare Worker `nemesis-cuba-edge` | `apps/web/dist` (HTML, JS, CSS, assets) y proxy de rutas dinámicas | `.github/workflows/deploy-cloudflare.yml`: **manual y protegido** (`workflow_dispatch` desde `main`, solo `Lean031110`, `confirm_deploy=true`) | versión **7** (`5bb3a70b`), `release.json` = `61009d39`, 100 % de tráfico |
| API Fastify en Render `srv-dcdjqi6k1f9s738rt16g` | `services/api` + migrador | dashboard de Render; `autoDeployTrigger: off` en `render.yaml` | deploy live **`77ba3931`**, 18 commits por detrás de `main` |
| Base de datos Neon | esquema y datos | migrador del `startCommand` en cada arranque | endpoint `ep-lingering-term-bd271k1j` → `nemesis-cuba-test`, rama `staging` (`br-misty-sky-bdjuwvex`); 32/32, kernel `READY` |
| Blueprint de Render `exs-dcdjg1d9fdbs739rgm80` | configuración declarada del servicio | sync del Blueprint | **pausado**, `autoSync: false`, rama antigua `feature/frontend-progressive-development`, última sync 11-dic |

Consecuencias que hay que tener presentes:

- Publicar el Worker **no** actualiza la API. Un bundle nuevo contra una API
  vieja es un estado mixto y se reporta como tal.
- Un `git push` a `main` **no** despliega ninguna de las cuatro.
- Fusionar `render.yaml` **no** sincroniza el Blueprint ni el servicio real.
- Un despliegue de Render es una acción de dashboard reservada al titular.
- El Blueprint pausado no es la fuente de la configuración vigente: reanudarlo
  exige leer antes el plan (puede recrear el servicio).

## 1. Requisitos previos

1. El SHA a desplegar es el HEAD de `main` y está identificado por su SHA
   completo. No se despliega desde una rama.
2. Todos los checks obligatorios de ese SHA están en `success`. El workflow los
   exige por nombre y espera hasta 30 minutos; si falta uno, falla.
3. El Environment `staging` de GitHub tiene `CLOUDFLARE_API_TOKEN`,
   `CLOUDFLARE_ACCOUNT_ID`, `STAGING_SITE_ORIGIN`, `E2E_USERNAME` y
   `E2E_PASSWORD`. Si falta el token, `preflight` falla con error explícito.
4. El gate de derechos de assets pasa en local:

   ```bash
   node tools/assets-gallery/distribution-gate.mjs
   ```

   Un FAIL aquí es un **aborto** previo: no se compila ni se publica.

## 2. Checks obligatorios que el workflow verifica por nombre

El workflow exige los 14 nombres **por nombre exacto**. La lista vigente, la
auditoría check por check y la guarda contra la deriva están en
[DEPLOY_STAGING_PREFLIGHT.md](./DEPLOY_STAGING_PREFLIGHT.md) §3; aquí solo queda
la regla operativa: si un job se renombra en otro workflow, el despliegue se
bloquea con `missing` y no se añade un bypass.

`Actualización 0001 → 0032` es correcto mientras el historial de `main` llegue a
`0032`. Si se integra una PR con migraciones nuevas, el nombre del check debe
actualizarse en el mismo cambio o el despliegue quedará bloqueado.

Los checks de Android (`Compilar APK y pruebas unitarias`, `Prueba
instrumentada en emulador`) están verdes en `main` pero **no** son requisito del
workflow de despliegue. Incluirlos es una decisión del titular.

## 3. Ejecución

1. GitHub → Actions → **Desplegar staging — Worker y assets** → *Run workflow*.
2. Ref: `main`. `confirm_deploy`: `true`. `site_origin`: vacío salvo que se
   quiera forzar otro origen canónico.
3. El workflow ejecuta, en orden: autorización → preflight de secretos →
   espera de checks → `npm ci` → gate de derechos → `npm run build` →
   `wrangler@4 deploy` → smoke HTTP → verificación de bundle → E2E remoto.

No se ejecuta desde este repositorio por agentes ni por CI automática.

## 4. Criterios de PASS

Un despliegue es **PASS** solo si se cumplen **todos** estos puntos sobre la URL
real:

| Comprobación | PASS |
|---|---|
| `/health` | `200` |
| `/ready` | `200` con `applied` = `expected` y `kernel: READY` |
| `/release.json` | `200 application/json` con `commit` **igual** al SHA desplegado |
| Bundles del HTML | los mismos nombres de entrada que el build local |
| Chunks y assets referenciados | `200` y SHA-256 igual al build local |
| HTML | revalida (`max-age=0, must-revalidate`); la copia cacheada del borde se reporta como aviso |
| Smoke de rutas públicas | todas `200` y `text/html` |
| `/auth/session` sin sesión | `401` con JSON `unauthenticated` (prueba que el proxy llega a la API) |
| `/public/status` por el Worker | `200` |
| `/public/status` directo en Render | `403` |
| E2E remoto | verde |

`tools/release/verify-deployed-bundle.mjs` es quien acredita la identidad del
artefacto. Devuelve `PASS` solo cuando el origen sirve el build local; compara
contenido, no solo códigos HTTP. Un smoke de códigos `200` con un `index.html`
anterior es un **FAIL** aunque parezca correcto.

## 5. Criterios de FAIL

Es FAIL, y no se anuncia como release actualizado, cualquiera de estos casos:

- Falta un check obligatorio o está en `failure`/`cancelled`.
- Falta `CLOUDFLARE_API_TOKEN` o el SHA (el `preflight` falla).
- El gate de derechos de assets falla.
- `/release.json` devuelve HTML del SPA o un `commit` distinto.
- El HTML servido referencia bundles distintos de los compilados.
- Un chunk o asset responde `404` o un SHA-256 distinto.
- `/auth/session` no devuelve `401` JSON (proxy o API mal configurados).
- `503 backend_not_configured` o `403` en el Worker.
- El E2E remoto falla.
- El run se canceló o se omitió.

## 6. Aborto y reversión

**Antes de publicar** (autorización, preflight, checks, gate, build): abortar es
seguro y no cambia nada. El entorno sigue sirviendo el build anterior. Un run
abortado se documenta como *no desplegado*, nunca como éxito.

**Después de publicar**: el Worker no tiene «deshacer» en este workflow. La
reversión es volver a una versión anterior del Worker con
`npx -y wrangler@4 rollback`, o publicar el build de un SHA anterior
conocido-bueno. Las versiones concretas, el comando y los efectos sobre
`/release.json` están en
[DEPLOY_STAGING_PREFLIGHT.md](./DEPLOY_STAGING_PREFLIGHT.md) §7.

Reglas que no cambian:

1. Identificar la versión o el SHA anterior que sí pasó los criterios de §4.
2. Repetir §4 completo sobre la URL real. La reversión solo cuenta como
   completada con verificación de bundle y smoke.
3. Registrar el incidente y el SHA restaurado.

**Render** no se revierte desde aquí: es una acción de dashboard del titular, y
la base de datos no se revierte (las migraciones son solo de avance).

## 6.1 Ejecución real del 2027-01-02 (run `53308003681`)

Sirve de ejemplo de un resultado **mixto**, que es el caso que más se presta a
error de lectura:

| Paso | Resultado |
|---|---|
| Autorización, secretos y rama, espera de los 14 checks | `success` |
| Gate de derechos de assets, `npm ci`, build completo | `success` |
| `wrangler deploy` | `success` — 49 archivos, versión 7 publicada |
| Smoke HTTP posterior al despliegue | `success` |
| Verificación del bundle publicado (`release.json` = `61009d39`) | `success` |
| Smoke E2E remoto | **`failure`** — dos respuestas `503` en `1280x720` |

Lectura correcta: **el bundle se publicó** (el Worker sirve `61009d39`), y el
run **no es PASS** porque el E2E remoto falló. No se declara «despliegue
fallido» ni «no publicado»: se declara *publicado con verificación E2E
pendiente*. El recurso de los dos `503` no se identificó: el mensaje de consola
no incluye la URL y el artifact solo tenía capturas y `deploy.log`. Desde el PR
#200 el smoke registra método, ruta sin query, estado y tipo de recurso en
`artifacts/e2e-remote/<run>/network-<viewport>.json`.

Un `5xx` sigue siendo FAIL. No se reintenta el run para ocultarlo y no se
relajan los criterios de §5.

## 7. Artefactos que deja el run

| Artefacto | Contenido | Retención |
|---|---|---|
| `staging-deploy-<run_id>` | `deploy.log`, `artifacts/e2e-remote` (capturas y, desde el PR #200, `network-<viewport>.json`) | 14 días |
| Step summary | commit, URL, resultado del job, nota de Render | el run |

`deploy.log` contiene la salida de `wrangler deploy` y de ahí se extrae la URL.
No contiene secretos: los valores salen del Environment y nunca se imprimen.

## 8. Qué cambia el estado

| Acción | Cambia |
|---|---|
| `git push` a `main` | Nada desplegado |
| Fusionar `render.yaml` | Nada en Render |
| `workflow_dispatch` con `confirm_deploy=true` y PASS | Bundle del Worker |
| `workflow_dispatch` con FAIL o abortado | Nada; el bundle anterior sigue sirviendo |
| Deploy desde el dashboard de Render | Solo la API |
| Sync del Blueprint de Render | Solo la configuración declarada, no el código |

## 9. Registro posterior

Después de un PASS, actualizar [CURRENT_STATUS](../status/CURRENT_STATUS.md) con
fecha, SHA, URL y el resultado literal de `verify-deployed-bundle.mjs`. Si no se
actualiza, el siguiente lector no puede distinguir un despliegue real de uno
omitido.
