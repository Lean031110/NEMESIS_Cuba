# Estado verificado de staging — 2026-12-30

Documento de comprobación, no de intención. Todo lo que sigue se leyó o se
ejecutó en la fecha indicada; lo que no se pudo verificar se marca como tal.
Sustituye a las afirmaciones de estado que quedaron obsoletas en
[`docs/status/CURRENT_STATUS.md`](../status/CURRENT_STATUS.md).

## 1. Qué hay desplegado

| Pieza | Estado observado |
|---|---|
| `main` | `d1a0ccd` (#155) |
| Worker `nemesis-cuba-edge` | versión activa al 100 % creada el **2026-12-11**; sirve el bundle `index-bCnzDH2K.js` |
| Worker `/release.json` | `200 text/html`: el fallback SPA responde, así que el marcador **no existe** en lo publicado |
| Render `nemesis-cuba-test-api-74wj` | último deploy correcto `fe4dd71` (11 dic); intento manual `ecaeaa2` terminó `update_failed` (14 dic) |
| Neon `nemesis-cuba-test` / rama `staging` (`br-misty-sky-bdjuwvex`) | 19 migraciones aplicadas (0001–0017 + dos legadas), `ready`, sin protección |

Comprobaciones HTTP del 2026-12-30:

```
worker /health         -> 200 application/json
worker /ready          -> 200 application/json
worker /public/status  -> 200 application/json
worker /auth/session   -> 401 application/json   (proxy a la API, correcto sin sesión)
worker /release.json   -> 200 text/html          (fallback SPA: marcador ausente)
render /ready          -> 200 application/json
render /health/live    -> 200 application/json
render /public/status  -> 403 application/json   (solo alcanzable a través del borde)
```

Que el backend directo rechace `/public/status` con `403` y el Worker lo sirva
con `200` confirma que el secreto del borde está compartido y que el proxy no
está abierto a Internet.

## 2. Por qué el deploy no publica nada

`deploy-cloudflare.yml` ejecuta `node tools/assets-gallery/distribution-gate.mjs`
**antes** de compilar y desplegar. Hoy ese gate sale con código 1 y 96
bloqueos sobre 8 packs, así que el job se detiene ahí y no hay build, ni
publicación, ni smoke posterior. El fallo es explícito: no es un despliegue
omitido que se reporte en verde.

Credenciales: el `Environment staging` **sí** tiene `CLOUDFLARE_API_TOKEN`,
`CLOUDFLARE_ACCOUNT_ID`, `STAGING_SITE_ORIGIN`, `E2E_USERNAME` y
`E2E_PASSWORD`; el preflight pasa. El token debe seguir siendo un token de
Workers limitado a la cuenta (rol *Workers Editor*); *Workers Routes* solo hace
falta si se modifica una ruta o un dominio, que no es el caso.

## 3. Bloqueo de derechos de assets

Requisitos que exige el gate en **ambos** archivos y que hoy no se cumplen en
ninguno de los 8 packs:

| Campo | Valor exigido | Valor actual |
|---|---|---|
| `status` | `approved` | `draft` |
| `licenseStatus` | `rights-cleared` | `owner-review-required` |
| `distributionReady` | `true` | `false` |
| `reviewedBy` | texto no vacío, igual en manifiesto y registro | `null` |
| `reviewedAt` | fecha ISO, igual en manifiesto y registro | `null` |
| `licenseEvidence` | objeto no vacío, igual en manifiesto y registro | `null` |
| `sha256` | igual en manifiesto, registro y PNG real | coherente |

Archivos a editar: `tools/assets-gallery/manifest.json` (`assets[]`) y
`tools/world-content/content/assets/registry.json` (`assets[]`, clave
`assetId`).

Packs bloqueados (los 8 con `status=draft`, `licenseStatus=owner-review-required`
y `distributionReady=false`):

1. `buildings-community-v002`
2. `characters-citizens-v002`
3. `effects-ambient-v001`
4. `interiors-furniture-v001`
5. `props-urban-v002`
6. `terrain-caribbean-v002`
7. `ui-icons-v001`
8. `vehicles-cuban-v001`

`ownerVisualReview: accepted-for-mvp` es una nota de calidad visual: no es
aprobación legal, no abre el gate y no se debe usar como evidencia de derechos.
El titular debe aportar, por cada pack, la licencia concreta con su fuente y
la fecha y el revisor de la revisión. Mientras falte, el gate sigue cerrado y
este repositorio no despliega.

## 4. Backend: Render y el historial de la base

La configuración efectiva del servicio Render (`srv-dcdjqi6k1f9s738rt16g`) es
rama `main`, `autoDeploy` desactivado. El `render.yaml` de `main` declara en
cambio `branch: feature/frontend-progressive-development` y
`autoDeployTrigger: checksPass`. Esa rama **ya no existe** en `origin`, de modo
que el Blueprint está desincronizado con el servicio real.

No se sincroniza el Blueprint hasta que el historial de la base esté
reconciliado: un deploy de Render ejecuta `node packages/runtime/dist/migrate-cli.js`
al arrancar y, con la historia actual de staging, el migrador aborta por el
nombre distinto de la migración 0018. Mantener `autoDeploy` apagado es la
opción segura y es la que está activa.

El estado de Neon confirma la divergencia documentada el 17 de diciembre:

```
0001–0017  canónicas
0018_public_portal.sql                d9bbb854866de236de1ea963513cf0c305a6422479ea39a9092cbef67c0a8409
0019_admin_presence_editorial.sql     9705ee30f59397568b71fc7ecec6ae7ec2c1e13722acb6902fd30ca707bea2b8
public.schema_migration_legacy        no existe
```

Los checksums coinciden con los fixtures del repositorio
(`tools/migrations/fixtures/legacy-portal/`), así que la prueba automatizada
reproduce exactamente el estado real de la historia de staging.

La reconciliación sigue sin aplicarse. El procedimiento no destructivo está en
[`STAGING_RECONCILIATION_2026-12-17.md`](STAGING_RECONCILIATION_2026-12-17.md):
copia restaurable, `--reconcile-legacy-portal --dry-run` sobre la copia,
aplicación en la copia, validación de datos y de idempotencia, y solo después
la ventana de mantenimiento sobre la base activa. Nada de eso se ha ejecutado
en esta tarea, y no se debe ejecutar sobre `staging` sin copia previa.

Cubierto hoy por CI: el check «Actualización 0001 → 0030 · PostgreSQL 17/18»
lanza `npm run test:migrations`, que monta el estado legado desde los fixtures
y prueba dry-run, reconciliación, preservación de datos e idempotencia. Lo que
**no** cubre ninguna prueba es la base real de staging: hace falta la copia
restaurable y el ensayo sobre ella.

`EDGE_PROXY_SECRET` en Render y `NEMESIS_EDGE_SECRET` en el Worker son el mismo
secreto con dos nombres: deben tener el valor literal idéntico. No se renombra
ninguno de los dos.

## 5. Pasos que faltan

En este orden; los tres primeros son del titular y ninguno se puede ejecutar
desde el repositorio:

1. Aportar evidencia de derechos por cada uno de los 8 packs y rellenar los dos
   archivos indicados. Sin esto, el gate permanece cerrado.
2. Crear una copia restaurable de la rama Neon `staging` y ensayar la
   reconciliación sobre la copia según el procedimiento de 2026-12-17.
3. Tras el ensayo con evidencia, reconciliar la base activa en ventana de
   mantenimiento y desplegar el backend con el SHA en `main`.
4. Alinear `render.yaml` con la rama real cuando el punto 3 esté hecho; hasta
   entonces, no sincronizar el Blueprint ni activar `checksPerDeploy`.
5. Con el gate abierto, ejecutar el workflow de despliegue: compila, publica y
   verifica `/release.json`, los hashes del bundle y el smoke E2E remoto. La
   observabilidad del Worker (`logs` y `traces`) se aplica en ese despliegue.

Ningún paso de esta lista se marca como hecho en este documento.
