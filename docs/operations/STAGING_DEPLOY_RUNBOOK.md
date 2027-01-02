# Runbook de despliegue de staging

Procedimiento operativo para publicar staging y para decidir si el resultado es
**PASS** o **FAIL**. Es un documento de ejecución, no de estado: el estado vivo
se consulta en [CURRENT_STATUS](../status/CURRENT_STATUS.md) y en
[STAGING_READINESS_2026-12-30.md](./STAGING_READINESS_2026-12-30.md).

Ninguna afirmación de este runbook sustituye a una comprobación real. Un
despliegue omitido, abortado o no verificado **no es** un despliegue correcto.

## 0. Dos servicios distintos

Staging son **dos** despliegues independientes que no se sincronizan entre sí:

| Servicio | Qué publica | Cómo se publica | Estado del disparo |
|---|---|---|---|
| Cloudflare Worker `nemesis-cuba-edge` | `apps/web/dist` (HTML, JS, CSS, assets) y proxy de rutas dinámicas | `.github/workflows/deploy-cloudflare.yml` | **Manual y protegido**: `workflow_dispatch` desde `main`, solo `Lean031110`, `confirm_deploy=true` |
| API Fastify en Render `nemesis-cuba-test-api` | `services/api` + migrador | Dashboard/Blueprint de Render | `autoDeployTrigger: off` en `render.yaml`; no hay despliegue automático |

Consecuencias que hay que tener presentes:

- Publicar el Worker **no** actualiza la API. Un bundle nuevo contra una API
  vieja es un estado mixto y se reporta como tal.
- Un `git push` a `main` **no** despliega ninguno de los dos.
- Fusionar `render.yaml` **no** sincroniza el Blueprint con el servicio real.
- Un despliegue de Render es una acción de dashboard reservada al titular.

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

Sobre `main@61009d39ca2a724f5e8c7eb2e3f7cef4ad313eba` los 14 nombres del
workflow existen y están en `success`. Si se renombra un job en otro workflow,
el despliegue se bloquea con `missing`.

```text
Node 22 — formato, diseño, lint, tipos, pruebas y build
Chromium headless · 5 viewports
Economía PG17
Laboratorio P1 · PostgreSQL 17
Laboratorio P2 · PostgreSQL 17
Laboratorio PG17
Economía PG18
Laboratorio P1 · PostgreSQL 18
Laboratorio P2 · PostgreSQL 18
Laboratorio PG18
Escaneo de secretos (árbol actual)
Imagen de contenedor y Compose
Actualización 0001 → 0032 · PostgreSQL 17
Actualización 0001 → 0032 · PostgreSQL 18
```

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
reversión es publicar de nuevo un SHA anterior conocido-bueno:

1. Identificar el SHA anterior que sí pasó los criterios de §4.
2. Ejecutar el mismo workflow con ese SHA como `main` **no** es posible sin
   mover `main`; por eso la reversión se hace con
   `npx -y wrangler@4 rollback --config wrangler.toml` desde un entorno
   autorizado, o publicando el build de ese SHA con `wrangler deploy`.
3. Repetir §4 completo sobre la URL real. La reversión solo cuenta como
   completada con verificación de bundle y smoke.
4. Registrar el incidente y el SHA restaurado.

**Render** no se revierte desde aquí: es una acción de dashboard del titular.

## 7. Artefactos que deja el run

| Artefacto | Contenido | Retención |
|---|---|---|
| `staging-deploy-<run_id>` | `deploy.log` y `artifacts/e2e-remote` | 14 días |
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
