# Estado verificado de staging — 2026-12-30 (revisado 2027-01-02)

Documento de comprobación, no de intención. Solo se afirma lo que se pudo leer
o ejecutar. Lo que no se pudo verificar se marca como **NO VERIFICADO** o
**PENDIENTE**. Sustituye a las afirmaciones de estado anteriores que no estaban
respaldadas por evidencia de solo lectura.

## 0. Separación de conceptos (no confundirlos)

| Concepto | Estado | Evidencia |
|---|---|---|
| Migraciones 0001–0032 aplicadas en la base que usa el backend | **VERIFICADO (solo lectura)** | `GET /ready` de Render y del Worker: `{"status":"ready","database":"ok","migrations":{"applied":32,"expected":32},"kernel":"READY"}` |
| Historial legado 0018/0019 reconciliado (`schema_migration_legacy`) | **VERIFICADO (solo lectura, 2027-01-02)** | Consola de Neon en modo lectura sobre la rama `staging` (`br-misty-sky-bdjuwvex`): `0018_public_portal.sql → 0025` y `0019_admin_presence_editorial.sql → 0026`, archivadas el 2026-12-30T22:30:18Z. Los logs de arranque de Render del 2-ene informan `32 migraciones already applied, 0 pending`. No se ejecutó SQL ni escritura alguna. |
| Backend operativo | **VERIFICADO (solo lectura)** | `GET /health/live` 200, `GET /ready` 200 (`kernel: READY`), `/public/status` 200 a través del Worker (`32 migraciones aplicadas y verificadas`, 9 módulos listos) |
| Backend desplegado desde el `main` actual | **NO REALIZADO** | El deploy live del servicio `srv-dcdjqi6k1f9s738rt16g` sigue en `77ba3931`, 18 commits por detrás de `main@61009d39` (panel de Render, solo lectura). `autoDeployTrigger: off` en `render.yaml` y el Blueprint no se sincroniza. |
| Worker público con bundle nuevo | **VERIFICADO** | Run `53308003681`: versión **7** (`5bb3a70b-30b2-4717-9970-93ac3b11a3ac`), deployment `6f4d2158-632c-4746-a62b-b7473161afce`, 100 % de tráfico. `GET /release.json` declara `commit: 61009d39`. El run quedó en `failure` por el smoke E2E remoto (dos `503`), no por el despliegue. |

Que el backend informe `applied: 32` solo prueba que las 32 migraciones
canónicas figuran como aplicadas en la base consultada. La evidencia de las
filas legadas viene aparte: la lectura de `schema_migration_legacy` en la rama
`staging` muestra las dos entradas archivadas, y el endpoint de Neon que usa
Render (`ep-lingering-term-bd271k1j`) mapea a esa misma rama del proyecto
`nemesis-cuba-test`. Con eso, el **esquema** de la capa de datos está confirmado;
lo que sigue sin desplegarse es el **código** del backend.

Las cuatro capas —Worker, backend de Render, base de datos y Blueprint— se
gestionan por separado; el detalle está en
[DEPLOY_STAGING_PREFLIGHT.md](./DEPLOY_STAGING_PREFLIGHT.md) §2.

Nota de coherencia: `CLOUDFLARE_DEPLOYMENT.md` §8 todavía contiene la viñeta
«Worker: sin bundle nuevo publicado», que esta tabla deja sin efecto. Su
corrección vive en la PR #195, que es la única que edita ese archivo, para no
tocar el mismo documento desde dos ramas.

Las versiones anteriores de este documento y del bloque 0.0a de
`CURRENT_STATUS.md` afirmaban un ensayo (`rehearsal PASS`), una reconciliación
aplicada (`active staging RECONCILED PASS`) y un deploy live con identificadores
de ramas y de deploy. Esas afirmaciones no están respaldadas por evidencia de
solo lectura disponible y contradicen el último informe del titular. Quedan
**retiradas como estado vigente**; no se usan como prueba.

## 1. Comprobaciones HTTP de solo lectura — 2027-01-01 (UTC)

| Petición | Respuesta observada |
|---|---|
| `GET https://nemesis-cuba-test-api-74wj.onrender.com/ready` | `200` JSON `applied:32 / expected:32 / kernel:READY / database:ok` |
| `GET https://nemesis-cuba-test-api-74wj.onrender.com/health/live` | `200` |
| `GET https://nemesis-cuba-edge.lean031110-lba.workers.dev/health` | `200` JSON |
| `GET https://nemesis-cuba-edge.lean031110-lba.workers.dev/ready` | `200` JSON `applied:32 / expected:32 / kernel:READY` |
| `GET https://nemesis-cuba-edge.lean031110-lba.workers.dev/public/status` | `200` JSON `status: operational`, `32 migraciones aplicadas y verificadas`, 9 módulos listos |
| `GET https://nemesis-cuba-edge.lean031110-lba.workers.dev/auth/session` | `401` JSON (proxy a la API, correcto sin sesión) |
| `GET https://nemesis-cuba-edge.lean031110-lba.workers.dev/release.json` | `200 text/html` (fallback SPA: marcador ausente) |
| `GET https://nemesis-cuba-test-api-74wj.onrender.com/public/status` (directo) | `403` (solo alcanzable a través del borde) |

Que el backend directo rechace `/public/status` con 403 y el Worker lo sirva con
200 confirma que el secreto del borde está compartido y que el proxy no está
abierto a Internet. Ninguna de estas peticiones escribe datos ni consulta tablas
internas de Neon.

## 2. Neon e historial de migraciones

Lo que se puede afirmar con solo lectura:

- El backend en ejecución informa 32 migraciones aplicadas de 32 esperadas.
- `main` contiene las migraciones canónicas 0001–0032.
- La herramienta `--reconcile-legacy-portal` existe y está probada en
  PostgreSQL desechable con los fixtures de `tools/migrations/fixtures/legacy-portal/`
  (ver `STAGING_RECONCILIATION_2026-12-17.md`).

Lo que **no** se puede afirmar con la evidencia disponible:

- Que las filas legadas 0018/0019 estén archivadas en `schema_migration_legacy`.
- Que existan copias restaurables concretas o que se haya ejecutado un ensayo.
- Que el historial legado esté reconciliado. **Sigue pendiente.**

No se ejecutaron migraciones, reconciliaciones, restauraciones ni escrituras en
Neon en esta fase. Confirmar o completar la reconciliación requiere acceso de
solo lectura a las tablas internas o una ejecución autorizada por el titular;
ninguna de las dos se hizo aquí.

## 3. Render y Blueprint

- `render.yaml` declara `branch: main`, `autoDeployTrigger: off` y
  `startCommand: node packages/runtime/dist/migrate-cli.js && node services/api/dist/server.js`.
- Antes de esta alineación, el archivo de `main` declaraba
  `branch: feature/frontend-progressive-development` (rama que no existe en
  `origin`) y `autoDeployTrigger: checksPass`.
- **Fusionar `render.yaml` no sincroniza Render.** El Blueprint no se ha
  sincronizado con el servicio y no se activa `checksPass`. Cualquier sync es
  decisión del propietario.
- Con `autoDeployTrigger: off`, un avance de `main` no despliega el backend.
- El `startCommand` usa el migrador normal, sin flag. Si la historia legada
  siguiera pendiente, un despliegue desde `main` no podría superar el migrador
  hasta resolverla; por eso el despliegue desde `main` no debe darse por hecho.
- `--reconcile-legacy-portal` queda para entornos legacy, en una PR aparte.
- `EDGE_PROXY_SECRET` en Render y `NEMESIS_EDGE_SECRET` en el Worker son el
  mismo secreto con dos nombres; no se renombra ninguno.

## 4. Derechos de assets y distribución

El gate `tools/assets-gallery/distribution-gate.mjs` exige que los 8 packs
runtime tengan `status: approved`, `licenseStatus: rights-cleared`,
`distributionReady: true`, `reviewedBy`, `reviewedAt` y `licenseEvidence`
coherentes en manifiesto y registro, además de hashes correctos.

**Actualización 2027-01-02:** #172 se integró en `main` el 2027-01-01
(`7f23f299ac82`). Sobre `main@61009d39` el gate **PASA**:

```text
$ node tools/assets-gallery/distribution-gate.mjs
DISTRIBUTION GATE PASS — 8 recursos de ejecución aprobados con evidencia de derechos.
```

El registro tiene 8 recursos `approved`/`rights-cleared` y 30
`draft`/`owner-review-required` que no son de ejecución. Por tanto el gate ya
**no** bloquea el despliegue; la afirmación anterior («8 packs en `draft`
detienen el job») queda retirada. El gate sigue siendo obligatorio y volverá a
fallar si se añade un recurso runtime sin aprobación.

El workflow `deploy-cloudflare.yml` es manual y protegido: `workflow_dispatch`
desde `main`, solo por `Lean031110` y con `confirm_deploy=true`, después de los
checks obligatorios, el gate de derechos, el smoke y la verificación del bundle.

## 5. Pasos pendientes

1. Confirmar con evidencia de solo lectura (o ejecutar con autorización) la
   reconciliación de la historia legada 0018/0019. **Pendiente.**
2. Derechos de assets autorizados (#172): **integrado** el 2027-01-01; el gate
   pasa con 8 recursos runtime. Mantener el gate cerrado a cualquier recurso
   nuevo sin aprobación del titular.
3. Sincronizar el Blueprint de Render solo con decisión del propietario; no se
   sincroniza en esta fase.
4. Desplegar desde `main` con autorización explícita: el **Worker** ya se
   desplegó el 2027-01-02 (versión 7, `61009d39`); el **backend de Render**
   sigue en `77ba3931` y su publicación es una acción del titular.
   El Worker público sigue sin bundle nuevo hasta entonces.
