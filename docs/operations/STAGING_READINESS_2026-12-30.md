# Estado verificado de staging — 2026-12-30

Documento de comprobación, no de intención. Todo lo que sigue se leyó o se
ejecutó en la fecha indicada; lo que no se pudo verificar se marca como tal.
Sustituye a las afirmaciones de estado que quedaron obsoletas en
[`docs/status/CURRENT_STATUS.md`](../status/CURRENT_STATUS.md).

**Actualización del 2026-12-30 (tarde):** `main` avanzó a `77ba3931` (#166).
La rama activa de Neon `staging` **ya está reconciliada** (32 migraciones
canónicas) y el deploy manual de Render terminó **live** sobre ese mismo commit.
Ver §1b, que separa **active staging RECONCILED PASS** de **Render live PASS**.

**Actualización del 2026-12-31:** esta comprobación se repite sobre
`main@21c2269731a0904db5cd92ccf33414a82dbc48f8` (#179). Tres estados, con
etiquetas exactas y sin mezclarlos:

| Pieza | Etiqueta | Commit desplegado |
|---|---|---|
| Neon, rama activa `staging` | **active staging RECONCILED PASS** (32/32) | no aplica (base de datos) |
| Render `nemesis-cuba-test-api-74wj` | **Render live PASS** | `77ba3931` (#166), **no** `21c22697` ni `507aaee0` |
| Bundle público del Worker `nemesis-cuba-edge` | **Worker public bundle pending** | versión del **2026-12-11** |

Ni `21c22697` ni `507aaee0` **están desplegados en Render**. Render sirve
`77ba3931` porque el deploy `dep-dcqoelbrjlhs738vg9rg` se lanzó sobre ese commit y
`autoDeployTrigger` sigue en `off`: `main` no arrastra el servicio, por mucho que
avance. El Worker público tampoco sirve ninguno de los dos; su despliegue sigue
bloqueado por el gate (ver §2).

## 1. Qué hay desplegado

| Pieza | Estado observado |
|---|---|
| `main` | `d1a0ccd` (#155) al hacer la comprobación; hoy `21c22697` (#179) |
| Worker `nemesis-cuba-edge` | versión activa al 100 % creada el **2026-12-11**; sirve el bundle `index-bCnzDH2K.js`. Sigue siendo el bundle vivo el 2026-12-31 |
| Worker `/release.json` | `200 text/html`: el fallback SPA responde, así que el marcador **no existe** en lo publicado |
| Render `nemesis-cuba-test-api-74wj` | **live** sobre `77ba3931` (#166) por el deploy `dep-dcqoelbrjlhs738vg9rg`: build successful, `migrate pending=[]` y `kernel.started READY` en los logs, `mailTransport=brevo_api`. Historial: último deploy correcto antes de esto `fe4dd71` (11 dic) y el intento `ecaeaa2`, `update_failed` (14 dic) |
| Neon `nemesis-cuba-test` / rama `staging` (`br-misty-sky-bdjuwvex`) | 19 migraciones al inicio del día; **reconciliada el 2026-12-30 a 32 canónicas** (0001–0032), `ready`, sin protección |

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

## 1b. Reconciliación de Neon y despliegue de Render — 2026-12-30

Tres estados distintos, con etiquetas exactas y sin mezclarlos:

| Estado | Etiqueta | Objeto |
|---|---|---|
| Ensayo sobre copia desechable | **rehearsal PASS** | `staging-reconcile-rehearsal-2026-12-30` (`br-mute-pond-bd7uzzwu`) |
| Rama que sirve la aplicación | **active staging RECONCILED PASS** | `staging` (`br-misty-sky-bdjuwvex`) |
| Backend Render | **Render live PASS** | `dep-dcqoelbrjlhs738vg9rg` sobre `77ba3931` |

Ramas de Neon creadas el 2026-12-30. Ninguna se borra: son la copia restaurable
y la evidencia del ensayo.

| Rama | Identificador | Origen | Propósito |
|---|---|---|---|
| `staging-pre-reconcile-2026-12-30` | `br-polished-leaf-bdvh1d6m` | `staging` | Copia restaurable previa a cualquier escritura |
| `staging-reconcile-rehearsal-2026-12-30` | `br-mute-pond-bd7uzzwu` | copia anterior | Ensayo de la reconciliación completa |

### rehearsal PASS

Sobre la rama de ensayo (PostgreSQL 18) se ejecutó, en una sola transacción con
advisory lock, la secuencia completa de `--reconcile-legacy-portal`: archivo de
las dos filas legadas y aplicación de las migraciones canónicas 0018–0032,
incluidas `0031_player_destination_route.sql` y
`0032_continuous_world_clock.sql`, con la reparación de
`character_origin.province_id` antes de aplicar 0025.

| Comprobación | Antes | Después |
|---|---|---|
| `schema_migrations` | 19 filas (0001–0017 + `0018_public_portal.sql` + `0019_admin_presence_editorial.sql`) | 32 filas canónicas, 0001–0032 |
| `schema_migration_legacy` | no existía | 2 filas archivadas con `applied_at` y `duration_ms` originales |
| `municipality_reference` | 167 | 167 |
| Cuentas / personajes | 3 / 3 | 3 / 3 |
| `character_origin` | 1 | 1 |
| Reportes / sugerencias | 0 / 0 | 0 / 0 |
| Orígenes sin territorio canónico | — | 0 |
| `character_origin.province_id` | presente | retirada; el valor se trasladó a `character.origin_territory_id` |

Los checksums de las 32 migraciones resultantes coinciden con las 32 de `main`.

### active staging RECONCILED PASS

El 2026-12-30 se suspendió reversiblemente el servicio Render
`nemesis-cuba-test-api-74wj` (`srv-dcdjqi6k1f9s738rt16g`) para que no hubiera
escritores durante la ventana y se aplicó a la rama activa `staging`
(`br-misty-sky-bdjuwvex`) el mismo lote transaccional de 214 sentencias que había
pasado en la copia. La transacción completó sin errores.

Comprobación posterior sobre la base activa:

| Comprobación | Resultado |
|---|---|
| `schema_migrations` | 32 filas; versión, nombre y checksum coinciden exactamente con la rama de ensayo |
| `schema_migration_legacy` | 2 filas, con `applied_at` y `duration_ms` originales preservados |
| `municipality_reference` | 167 |
| Cuentas / personajes / `character_origin` | 3 / 3 / 1 |
| Reportes / sugerencias | 0 / 0 |
| Orígenes sin territorio canónico | 0 |
| `origin_territory_id` histórico | conservado y resuelto |
| `character_origin.province_id` | ya no existe |
| `staging-pre-reconcile-2026-12-30` y `staging-reconcile-rehearsal-2026-12-30` | intactas |

La rama activa **ya no está en 19 migraciones**. El migrador normal, sin flag,
encuentra 0 pendientes y `/ready` debe informar 32 esperadas.

### Render live PASS

Tras reanudar el servicio se lanzó un deploy manual del commit `77ba3931`
(`dep-dcqoelbrjlhs738vg9rg`). Resultado verificado el 2026-12-31:

| Comprobación | Resultado |
|---|---|
| Estado del deploy | **live**, build successful |
| Log de migración | `migrate pending=[]` — el migrador normal no encontró trabajo, como exige el historial 0001–0032 |
| Log de arranque | `kernel.started READY` |
| Health check | `/ready` responde **200** y queda confirmado en los logs del servicio |
| Transporte de correo | `mailTransport=brevo_api` (no `disabled`) |
| Commit desplegado | `77ba3931` (#166) |

El migrador normal informa `pending=[]` contra las **32** migraciones canónicas:
el backend live confirma el historial 0001–0032 de §1b, no un subconjunto.
El id live vigente es `dep-dcqoelbrjlhs738vg9rg`.

`77ba3931` es el commit del servicio, no el `main` actual. `main` está en
`21c22697` (#179) y **no se ha desplegado a Render**: con `autoDeployTrigger:
off`, un avance de `main` no arrastra el backend. Cualquier afirmación de que
`21c22697`, `507aaee0` o cualquier otro commit de `main` corre en Render sería
falsa.

`autoDeployTrigger` sigue en `off` por decisión del propietario y el Blueprint
no se sincroniza. El estado live no cambia esa decisión: no se activa
`checksPass` en esta fase.

## 2. Por qué el deploy no publica nada

`deploy-cloudflare.yml` ejecuta `node tools/assets-gallery/distribution-gate.mjs`
**antes** de compilar y desplegar. Hoy ese gate sale con código 1 y 96
bloqueos sobre 8 packs, así que el job se detiene ahí y no hay build, ni
publicación, ni smoke posterior. El fallo es explícito: no es un despliegue
omitido que se reporte en verde.

Consecuencia para el borde público: el Worker `nemesis-cuba-edge` sigue sirviendo
la versión creada el **2026-12-11**. No hay bundle nuevo del 2026-12-30 ni del
2026-12-31. El deploy de `main` (`21c22697`, antes `507aaee0`) está **bloqueado
por el gate** hasta que se integren los derechos de assets (#172) y el resto de
la seguridad pendiente, y la CI complete en el SHA que se despliegue. **Worker public bundle
pending** no es «Worker actualizado».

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
rama `main`, `autoDeploy` desactivado. El `render.yaml` de `main` declaraba
`branch: feature/frontend-progressive-development` y
`autoDeployTrigger: checksPass`; esa rama **ya no existe** en `origin`, de modo
que el Blueprint estaba desincronizado con el servicio real. La PR que acompaña
a este documento alinea el archivo con `main`, conserva `autoDeployTrigger: off`
y deja el `startCommand` en el migrador normal seguido de Fastify. El Blueprint
**no** se sincroniza en esta fase.

La discrepancia entre archivo y servicio existe **solo mientras esa PR no esté
fusionada**: en `main` el archivo sigue declarando la rama retirada. Cuando se
fusione, `render.yaml` y el servicio coinciden en `branch: main` y
`autoDeployTrigger: off`. Aun así, **no se sincroniza el Blueprint** con el
servicio: fusionar el archivo no aplica configuración. Cualquier sync queda
pendiente de decisión del propietario y de la evidencia de este documento.

El historial de la rama activa se reconcilió el 2026-12-30 (§1b). Por eso el
migrador normal, sin ningún flag, encuentra el historial canónico completo y no
aborta: 32 filas 0001–0032, ninguna fila legada en `schema_migrations` y las dos
legadas archivadas en `schema_migration_legacy`. El `startCommand` de este
servicio no necesita `--reconcile-legacy-portal`; ese flag queda disponible para
entornos legacy futuros, en una PR aparte.

Estado del historial antes de la reconciliación (17 de diciembre), conservado
como diagnóstico:

```
0001–0017  canónicas
0018_public_portal.sql                d9bbb854866de236de1ea963513cf0c305a6422479ea39a9092cbef67c0a8409
0019_admin_presence_editorial.sql     9705ee30f59397568b71fc7ecec6ae7ec2c1e13722acb6902fd30ca707bea2b8
public.schema_migration_legacy        no existía
```

Los checksums coinciden con los fixtures del repositorio
(`tools/migrations/fixtures/legacy-portal/`), así que la prueba automatizada
reproduce exactamente el estado legado de staging. El procedimiento no
destructivo está en
[`STAGING_RECONCILIATION_2026-12-17.md`](STAGING_RECONCILIATION_2026-12-17.md).

Cubierto hoy por CI: el check «Actualización 0001 → 0030 · PostgreSQL 17/18»
lanza `npm run test:migrations`, que monta el estado legado desde los fixtures
y prueba dry-run, reconciliación, preservación de datos e idempotencia hasta
0032. Ese check se complementa con `npm run check:render-config` y
`npm run test:render-config`, que impiden que el Blueprint vuelva a la rama
retirada, que active `autoDeploy` antes de tiempo, que pierda el migrador normal
del `startCommand` o que introduzca un valor de secreto en el archivo.

`EDGE_PROXY_SECRET` en Render y `NEMESIS_EDGE_SECRET` en el Worker son el mismo
secreto con dos nombres: deben tener el valor literal idéntico. No se renombra
ninguno de los dos.

## 5. Pasos que faltan

En este orden. Los puntos 1, 5 y 6 dependen del titular; 2, 3 y 4 ya están hechos:

1. Aportar evidencia de derechos por cada uno de los 8 packs y rellenar los dos
   archivos indicados. Sin esto, el gate permanece cerrado. **Pendiente.**
2. Crear una copia restaurable de la rama Neon `staging` y ensayar la
   reconciliación sobre la copia. **Hecho el 2026-12-30: rehearsal PASS** (§1b).
3. Reconciliar la base activa en ventana de mantenimiento, con los escritores
   detenidos. **Hecho el 2026-12-30: active staging RECONCILED PASS** (§1b).
4. Verificar el deploy de Render: `dep-dcqoelbrjlhs738vg9rg` sobre `77ba3931`.
   **Hecho el 2026-12-31: Render live PASS** (§1b) — build successful,
   `migrate pending=[]`, `kernel.started READY` y `mailTransport=brevo_api`.
   Ese deploy corresponde a `77ba3931`, no a `21c22697` ni a `507aaee0`; el
   backend no sigue a `main` mientras `autoDeployTrigger` esté en `off`.
5. Sincronizar el Blueprint de Render y, solo entonces y con decisión del
   propietario, activar `autoDeployTrigger: checksPass`. **Pendiente.** Fusionar
   la alineación del archivo no es sincronizar el Blueprint.
6. Con el gate abierto, integrar los derechos de assets (#172) y la seguridad
   pendiente, y ejecutar el workflow de despliegue del Worker: compila, publica y
   verifica `/release.json`, los hashes del bundle y el smoke E2E remoto. La
   observabilidad **ya está activa** en el Worker actual: se actualizó la
   configuración por la API de Cloudflare y `script-settings` confirma
   `observability.enabled=true`, `logs.enabled=true`, `logs.invocation_logs=true`,
   `logs.persist=true`, `traces.enabled=true` y `traces.persist=true`. Ese ajuste
   no publica código: la versión viva sigue siendo la del 2026-12-11. **Pendiente:
   Worker public bundle pending.**

Resumen de etiquetas vigentes al 2026-12-31: **active staging RECONCILED PASS**
(32/32) y **Render live PASS** (en `77ba3931`) están verificados; **Worker public
bundle pending** sigue abierto. No se declara `21c22697` ni `507aaee0`
desplegados en Render, ni un release nuevo del Worker.
