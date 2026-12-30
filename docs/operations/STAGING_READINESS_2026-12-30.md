# Estado verificado de staging — 2026-12-30

Documento de comprobación, no de intención. Todo lo que sigue se leyó o se
ejecutó en la fecha indicada; lo que no se pudo verificar se marca como tal.
Sustituye a las afirmaciones de estado que quedaron obsoletas en
[`docs/status/CURRENT_STATUS.md`](../status/CURRENT_STATUS.md).

## 1. Qué hay desplegado

| Pieza | Estado observado |
|---|---|
| `main` | `77ba393` (2026-12-30) |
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
**antes** de compilar y desplegar. En `main` `77ba393` el gate sigue saliendo
con código 1 y 96 bloqueos sobre los 8 packs de ejecución, así que el job se
detiene ahí y no hay build, ni publicación, ni smoke posterior. El fallo es
explícito: no es un despliegue omitido que se reporte en verde.

La rama de assets de este PR corrige ese estado: el gate sale con código 0 y
`8 recursos de ejecución aprobados con evidencia de derechos`. Hasta que la
rama se fusione y el workflow se ejecute sobre `main`, el deploy de `main`
sigue detenido. Este documento no declara publicado ningún build.

Credenciales: el `Environment staging` **sí** tiene `CLOUDFLARE_API_TOKEN`,
`CLOUDFLARE_ACCOUNT_ID`, `STAGING_SITE_ORIGIN`, `E2E_USERNAME` y
`E2E_PASSWORD`; el preflight pasa. El token debe seguir siendo un token de
Workers limitado a la cuenta (rol *Workers Editor*); *Workers Routes* solo hace
falta si se modifica una ruta o un dominio, que no es el caso.

## 3. Derechos de assets

El titular aportó la autorización `NEMESIS-ASSET-RIGHTS-2026-12-30-02` en el
comentario [#8236571736](https://github.com/Lean031110/NEMESIS_Cuba/pull/122#issuecomment-8236571736),
con commit de fuente `77ba393179ccbcf040e0734643c3623308902e39`. El registro
`tools/assets-gallery/owner-rights-authorizations.json` vincula cada grant a
ruta, formato, SHA-256 real, proveedor, procedencia y validación técnica. El
mismo objeto `licenseEvidence` se escribe byte-idéntico en manifiesto y registro
y no se deriva de `ownerVisualReview`.

Los 8 packs de ejecución quedan `status=approved`, `licenseStatus=rights-cleared`
y `distributionReady=true` solo porque están integrados y validados:

1. `buildings-community-v002`
2. `characters-citizens-core-v002` (recorte determinista de las 6 filas con NPC)
3. `effects-ambient-core-v001` (recorte determinista de los 7 frames con consumidor)
4. `interiors-furniture-v001`
5. `props-urban-v002`
6. `terrain-caribbean-v002`
7. `ui-icons-world-v001` (solo `door`; la UI React sigue en `packages/design-system/Icon.tsx`)
8. `vehicles-cuban-v001` (decoración estática aparcada; no hay conducción ni colisión de tráfico)

Los atlas maestros `characters-citizens-v002`, `effects-ambient-v001` y
`ui-icons-v001`, y los packs `characters-citizens-spare-v002`,
`effects-ambient-future-v001` y `ui-icons-phone-v001`, quedan en `draft` o
`prepared`, fuera de `apps/web/src/game/assets.ts` y fuera del gate. No se
aprueban por conveniencia ni se presentan como integrados.

`ownerVisualReview: accepted-for-mvp` sigue siendo una nota de calidad visual:
no es aprobación legal y no abre el gate. La aprobación de derechos exige el
registro anterior y que el PNG real conserve el SHA-256 declarado.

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

El repositorio contiene 32 migraciones (`0001`–`0032`). La base activa de
staging sigue en 19 migraciones aplicadas; no se ha tocado en esta tarea.

Cubierto hoy por CI: el check «Actualización 0001 → 0032 · PostgreSQL 17/18»
lanza `npm run test:migrations`, que monta el estado legado desde los fixtures
y prueba dry-run, reconciliación, preservación de datos e idempotencia. Lo que
**no** cubre ninguna prueba es la base real de staging: hace falta la copia
restaurable y el ensayo sobre ella. El ensayo Neon sobre una copia restaurable
sigue pendiente y no se marca como ejecutado.

`EDGE_PROXY_SECRET` en Render y `NEMESIS_EDGE_SECRET` en el Worker son el mismo
secreto con dos nombres: deben tener el valor literal idéntico. No se renombra
ninguno de los dos.

## 5. Pasos que faltan

En este orden:

1. Fusionar la rama de assets revisada y confirmar que el gate pasa sobre
   `main`. El gate local ya pasa, pero el deploy de `main` sigue detenido hasta
   que el cambio esté fusionado.
2. Crear una copia restaurable de la rama Neon `staging` y ensayar la
   reconciliación sobre la copia según el procedimiento de 2026-12-17. La base
   activa sigue en 19 migraciones.
3. Tras el ensayo con evidencia, reconciliar la base activa en ventana de
   mantenimiento y desplegar el backend con el SHA en `main`.
4. Alinear `render.yaml` con la rama real cuando el punto 3 esté hecho; hasta
   entonces, no sincronizar el Blueprint ni activar `checksPerDeploy`.
5. Ejecutar el workflow de despliegue: compila, publica y verifica
   `/release.json`, los hashes del bundle y el smoke E2E remoto. La
   observabilidad del Worker (`logs` y `traces`) se aplica en ese despliegue.

Ningún paso de esta lista se marca como hecho en este documento.
