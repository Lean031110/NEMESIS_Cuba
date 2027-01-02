# Estado actual de NÉMESIS CUBA


**Actualización 2027-01-01 — base `main@61009d39ca2a724f5e8c7eb2e3f7cef4ad313eba`.** Integradas por squash: #181 (despliegue solo manual), #171 (`render.yaml` sin auto-deploy), #172 (ocho packs runtime y gate de derechos), #118 (APK debug en emulador), #186 (CSRF) y #185 (DTO compartidos, con CI verde sobre `8b4e2bdc`). Pendiente: reconciliar #143/#142/#139 (propuesta en PR #189, sin fusionar), actualizar la evidencia de Android en dispositivos físicos (matriz de emuladores API 26/34/35 en PR #190) y resolver CodeQL Java/Kotlin (#187; #188 requiere cambio manual de Settings). No se desplegó, no se sincronizó Render, no se tocó Neon ni Settings. Detalle en `docs/audit/AUDIT_2027-01-01.md` §0.

**Actualización 2027-01-02 — re-verificación sobre el mismo `main@61009d39ca2a724f5e8c7eb2e3f7cef4ad313eba`.** Este bloque es el estado vigente; los anteriores son historia.

- **CI de `main`:** 26 check-runs sobre el SHA exacto, todos `success`. Los 14 nombres que exige `deploy-cloudflare.yml` están presentes y verdes; también los de Android, SonarCloud, CodeQL JS/TS y Actions.
- **Gate de derechos de assets: PASA.** `node tools/assets-gallery/distribution-gate.mjs` devuelve `DISTRIBUTION GATE PASS — 8 recursos de ejecución aprobados`. Registro: 38 assets → 8 `approved`/`rights-cleared` (runtime) + 30 `draft`/`owner-review-required` (no runtime). El bloqueo de assets descrito el 2027-01-01 queda **retirado**.
- **Despliegue del Worker: REALIZADO el 2027-01-02** (run `53308003681`, `workflow_dispatch` sobre `61009d39`). Versión **7**, ID `5bb3a70b-30b2-4717-9970-93ac3b11a3ac`, deployment `6f4d2158-632c-4746-a62b-b7473161afce`, 100 % de tráfico; `/release.json` declara `commit: 61009d39`. Pasaron el gate de assets, el build, el upload de 49 archivos, el smoke HTTP y el verificador del bundle. El run quedó en `failure` **solo** por el smoke E2E remoto: dos respuestas `503` en consola a `1280x720` sin recurso identificado (el artifact no incluía la URL). Corrige el bloque del 2027-01-01, que decía «sigue sin ejecutarse» y «versión 6».
- **Backend de Render: sigue desfasado.** Servicio `srv-dcdjqi6k1f9s738rt16g` activo, rama `main`, `autoDeployTrigger: off`; el deploy live es **`77ba3931`**, 18 commits por detrás de `main`. `render.yaml` mantiene `branch: main` y `autoDeployTrigger: off`; el Blueprint no se sincronizó.
- **Blueprint de Render:** `exs-dcdjg1d9fdbs739rgm80` **pausado**, `autoSync: false`, rama antigua `feature/frontend-progressive-development`, última sincronización el 11-dic. No es la fuente de la configuración vigente; reanudarlo exige leer el plan antes.
- **Neon:** la rama `staging` (`br-misty-sky-bdjuwvex`) del proyecto `nemesis-cuba-test` (`frosty-resonance-96688864`) está **reconciliada**: 32 migraciones canónicas 0001–0032 y `schema_migration_legacy` con `0018_public_portal.sql → 0025` y `0019_admin_presence_editorial.sql → 0026`, archivadas el 2026-12-30T22:30:18Z. `staging-pre-reconcile` conserva 19 migraciones sin la tabla; `staging-reconcile-rehearsal` tiene 32 canónicas y los dos mappings. **Confirmado que Render usa esa rama:** su endpoint es `ep-lingering-term-bd271k1j`, y sus logs de arranque del 2-ene informan `32 migraciones already applied, 0 pending` y kernel `READY`. El **esquema** está confirmado; el **código** del backend no. No se escribió ni migró nada.
- **CodeQL:** #187 abierto. #188 tiene la parte técnica funcionando (Gradle/JDK17 compila Kotlin y CodeQL lo extrae), pero los tres `Analyze` fallan porque GitHub rechaza el SARIF mientras el **default setup** siga activo: `CodeQL analyses from advanced configurations cannot be processed when the default setup is enabled`. Requiere cambio manual en Settings; no se intentó.
- **Migraciones:** #143 (`3c466cf2d614`, base `61009d39`, `clean`), #142 (`1f43da0a9e67`, base `61009d39`, `clean`) y #139 (`97a7c318963e`, base `387e84ac`, `dirty`). Las tres proponen `0033` en adelante y su solapamiento es funcional sobre `world_player_state`; no se renumeró ni se modificó ninguna.
- **Android:** #190 en borrador, run `53226440941`, cinco jobs verdes, **13 pruebas por API** (26/34/35) con 0 fallos. En API 26 el WebView es Chromium 69 y el bundle moderno lanza `Unexpected token ?`, así que ese API **no valida el render**. Ningún teléfono físico.
- **Documentación de staging:** PR #195 es la fuente canónica del preflight y del estado por capas (Worker, backend Render, Neon, Blueprint); PR #194 queda como runbook operativo y remite a ella. Ambas en borrador. PR #200 añade al smoke E2E remoto el registro de método, ruta sin query, estado y tipo de recurso de cada fallo de red.
- **Guardián 2027-01-02:** informe declarado **INCOMPLETE** (no auditó a fondo 126 ramas ni 78 PR; no ejecutó varias suites PG/Playwright locales). Creó #192 (duplicados de `.env.example`), CI 18/18 verde en `c6736d28`, en borrador.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:250e963cee85825c14190514917489b5eb088d3d9b733e47f3f6e9a42e5efe80 -->

**Snapshot anterior — 2026-12-12, `959e93d`:** portal y territorio integrados; check de navegador `Chromium headless · 5 viewports`. Este corte se conserva como historia; no reemplaza el estado vigente que aparece a continuación.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:e2720925ae0d577345374c9fea6b29d2605ce48dfeee286c3ba95514ad5dbf5b -->

**Corte de integración: 2026-12-30.** La base verificada es `main@77ba393179ccbcf040e0734643c3623308902e39` (#166). El estado de las ramas se indica por separado. Los bloques del 17 y del 22 de diciembre son históricos.

<!-- /coderabbit-ai-generated:v1 -->

## 0.0a. Actualización 2027-01-01 — staging verificado en solo lectura; reconciliación legada pendiente

- **Historial SQL en `main`: 0001–0032**, incluidas
  `0031_player_destination_route.sql` y `0032_continuous_world_clock.sql`.
- **Migraciones aplicadas: 32/32 VERIFICADO por GET.** `GET /ready` de Render y
  del Worker devuelve `applied:32, expected:32, kernel:READY`. Eso no prueba la
  reconciliación de la historia legada.
- **Historial legado 0018/0019: PENDIENTE / NO DEMOSTRADO.** Ningún GET público
  expone `schema_migration_legacy`; el último informe de solo lectura del
  titular mantiene la reconciliación como pendiente. No se ejecutaron
  migraciones, reconciliaciones ni escrituras en Neon.
- **Backend operativo: VERIFICADO por GET.** `/health/live` 200, `/ready` 200 y
  `/public/status` 200 a través del Worker (`32 migraciones aplicadas y
  verificadas`). Esto no demuestra desde qué commit está desplegado.
- **Desplegado desde el `main` actual: NO VERIFICADO / NO REALIZADO.** No hubo
  despliegue de Render en este ciclo. `render.yaml` declara `branch: main` y
  `autoDeployTrigger: off`; el Blueprint no se sincroniza. Fusionar el archivo
  no aplica configuración al servicio.
- **Worker público:** `/release.json` devuelve HTML del SPA; no hay bundle nuevo
  publicado. El despliegue es manual y protegido (`workflow_dispatch` desde
  `main`, solo `Lean031110`, `confirm_deploy=true`).
- Las cifras de ensayo/reconciliación y el deploy concreto que afirmaban las
  versiones anteriores de este bloque quedan retiradas como estado vigente por
  falta de evidencia de solo lectura.

Evidencia: [STAGING_READINESS_2026-12-30.md](../operations/STAGING_READINESS_2026-12-30.md)
y [STAGING_RECONCILIATION_2026-12-17.md](../operations/STAGING_RECONCILIATION_2026-12-17.md).

## 0.0b. Actualización 2026-12-17 — consolidación y reconciliación de staging

Rama `integrate/engineering-close-2026-12-17` desde `main` `9676288`. Ver
[ENGINEERING_CLOSE_2026_12_17.md](ENGINEERING_CLOSE_2026_12_17.md) y
[STAGING_RECONCILIATION_2026-12-17.md](../operations/STAGING_RECONCILIATION_2026-12-17.md).

- Causa raíz del `update_failed` de Render comprobada: staging aplicó
  `0018_public_portal.sql`/`0019_admin_presence_editorial.sql` y `main` usa
  0018–0030 con el portal en 0025 y la administración en 0026.
- Reconciliación hacia delante explícita en `packages/runtime`
  (`--reconcile-legacy-portal`), con archivo completo en
  `schema_migration_legacy`, reparación de `character_origin` y transacción
  única. Probada en PG17 desechable. Su aplicación a la rama activa de Neon
  **sigue pendiente de confirmar**: no hay evidencia de solo lectura de la
  reconciliación legada 0018/0019 (ver bloque 0.0a).
- Los checks obligatorios de `deploy-cloudflare.yml` reflejan la actualización
  0001 → 0030 (hoy 0032). `render.yaml` **no** coincidía con el servicio real:
  el archivo declaraba `feature/frontend-progressive-development` (rama que ya
  no existe) y el servicio Render usa `main` con `autoDeploy` apagado. Estado
  verificado en
  [STAGING_READINESS_2026-12-30.md](../operations/STAGING_READINESS_2026-12-30.md);
  la alineación del Blueprint se registra en el bloque del 2026-12-30.
- Rescatados #99 completo y el commit accesible de #102.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:c8bc6555246f2a55d8b14eab34b53e48a1eb518518bda1f3aba3f89d729351a4 -->

- Al 17 de diciembre, NC-101–NC-105 no estaban implementadas en `main`. Staging no desplegado por
  falta de copia recuperable nueva, credenciales de Cloudflare y edición de rama
  en Render.

<!-- /coderabbit-ai-generated:v1 -->

## Historial hasta 2026-12-11

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:ee500ce976bed7eaa64b2184657494bbc59d9c17e7db4e8c91408af3aeba4ebc -->

## Estado operativo al 2026-12-22, antes del merge de #114

- **IMPLEMENTED en main:** #110 integrada en `30b8731`, incluida `0031_player_destination_route.sql`. Historial SQL: 0001–0031.
- **VERIFIED en [#114](https://github.com/Lean031110/NEMESIS_Cuba/pull/114) exclusivamente:** `50d1e169503c1c35ae02c98a6d630b07d5c60bc9`, 17/17 checks, [42 escenarios por resolución](https://github.com/Lean031110/NEMESIS_Cuba/actions/runs/51064548714). La rama aún no está integrada. La migración aditiva `0032_continuous_world_clock.sql` está probada en PostgreSQL 17/18 y pendiente de integración y aplicación fuera de pruebas.
- **VERIFIED en [#115](https://github.com/Lean031110/NEMESIS_Cuba/pull/115) exclusivamente:** `5b3005d4f9526c430fd999d8e26f599b89bb0834`, 17/17 checks sobre la base anterior al reloj. Tras #114 hay que reconciliar GameView, NeighborhoodScene, su prueba y el recorrido E2E y volver a validar el scheduler con 0032.

[Gobernanza documental](../DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md) · [Índice](../README.md)

<!-- /coderabbit-ai-generated:v1 -->

### Integrado en main

El HEAD inspeccionado contiene la base web/API y sus incrementos de identidad, administración, territorio y contenido, movimiento P2 de zona de prueba, teléfono, Gente/chat, notificaciones, NPC, misiones, economía/ledger y economía nacional viva. OMEGA II (#97) fue integrada como squash `d16260e`; el commit `9676288` registra después la evidencia de esa integración. La PR #106 se integró como squash `7332c8a` y añade moderación de chat, canales, jugadores, sesiones administrativas, seguridad MFA, estado del mundo y auditoría CSV. La PR #108 se integró como squash `a3e5bfd` con el archivo histórico de 98 ramas; sus copias viven bajo `docs/archive/` y no son documentación normativa. La PR #109 se integró como squash `3be4882`: endurece la reconciliación 0018/0019, corrige el laboratorio de migraciones en modo PostgreSQL externo y actualiza este corte documental. La PR #110 se integró como squash `30b8731`: movimiento por destino autoritativo (NC-103), cámara con zoom y gestos (NC-105) y las auditorías AUD-01 a AUD-08, con CI 18/18 sobre `ac60703`. La presencia de estos módulos no equivale a que el mundo nacional completo esté terminado ni a aprobación de producción.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:f0d864c817f65c4eb3a8648d913e18446fa4af2b003387ad90da4df4445bd3a9 -->

### Estado por decisión

- **NC-101/NC-102:** reloj global 1:1 sin pausa y siesta como actividad de 30 segundos, sin congelación ni compensación de hora individual. Estado en `main`: **SPECIFIED**. En la rama de la PR de v0.1 (`feat/v01-clock-offline`) está **VERIFIED en #114 (no en main)**: el dominio, el reloj, la vida, la API y la UI retiraron pausa, `timeOffsetMs`, `siestaWorldStartMs` y `characterWorldTimeAt`; los endpoints administrativos de pausa responden 404; la migración aditiva `0032` normaliza pausas abiertas y fija las columnas históricas a cero; la siesta avanza necesidades y reloj y aplica la recuperación una sola vez, también tras reinicio y en lecturas concurrentes.
- **NC-103:** movimiento por destino mediante toque/clic. Estado en `main`: **IMPLEMENTED por #110**: contrato de destino versionado, ruta persistente `player_movement_route` (0031), sustitución atómica, cancelación, controles táctiles direccionales retirados y E2E adaptado. La auditoría del 2026-12-19 separó lectura y escritura (`GET` deriva el avance sin versionar; solo la llegada escribe una vez), hizo que las mutaciones partan de la posición derivada y garantizó rutas ortogonales sin diagonales ni tramos sobre edificios (AUD-01 a AUD-03 del DECISION_LOG). La segunda revisión del propietario (2026-12-20) corrigió el doble cómputo del tiempo al interrumpir una ruta (AUD-06) y serializó todas las mutaciones del cliente en una sola cadena (AUD-07). El cierre de la revisión (2026-12-21) hizo que una ruta que ya llegó se registre como `arrived` aunque la cierre un paso cardinal, un destino nuevo o una cancelación sin lectura previa (AUD-08). Falta evidencia física en dispositivo real.
- **NC-104:** SPECIFIED. Pendiente validar las interacciones por proximidad en el servidor.
- **NC-105:** IMPLEMENTED en main por #110: seguimiento, cámara libre, arrastre, rueda, pellizco y límites. Pendientes las pruebas físicas y de rendimiento en hardware modesto.
- **Conectividad global (PR #112):** rescatada en la rama de v0.1. El módulo `apps/web/src/connectivity/` distingue `offline`, `server_unavailable` y `reconnecting` con sonda real `/ready` y aviso accesible. Sin confirmación del servidor, la cartera muestra `—` y las operaciones económicas quedan desactivadas. No hay PWA offline: sin service worker, Cache API ni IndexedDB. Estado: **VERIFIED en #114, no integrado en main**.

<!-- /coderabbit-ai-generated:v1 -->
- **Interfaz Cubita Life:** la composición de siesta, el Inicio del teléfono con dock fijo y la pantalla de entrada por etapas se documentaron en PR #104. Estado documental: **SPECIFIED / NOT VERIFIED**; no equivale a implementación.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:c6ab60ce4300d81c84a32a9637e8d8083067112a8a2d9926375c2cf47689d8ac -->

### Archivo de PR y verificaciones del 2026-12-18 (no vigente)

<!-- /coderabbit-ai-generated:v1 -->

- **#74:** candidata técnica grande, abierta y no fusionada; mergeable=false en la consulta. Su propio expediente indica que NC-101/102 quedan fuera y que `0031` sigue candidata. No se debe tratar como main ni copiar su estado como implementación vigente.
- **#75:** trabajo de geografía nacional abierto, no integrado.
- **#104:** cambios documentales de referencia UI y gobernanza; su integración se verifica en GitHub y no se infiere de este documento.
- Otras PR abiertas permanecen fuera de este corte. Sus ramas, SHA, checks y estados deben consultarse en GitHub antes de cualquier integración.

### Verificación y límites

El árbol contiene 424 archivos Markdown: 225 documentos activos y 199 copias de archivo histórico bajo `docs/archive/`. De los activos, 184 están dentro de `docs/`. La consulta de estado combinado para el HEAD de main no devolvió un conjunto de status checks utilizable en esta auditoría; por eso **no se declara CI PASS para el HEAD actual**. Los resultados 19/19 de OMEGA II y 738/738 + 28/28 posteriores al merge se refieren a los SHA documentados en la evidencia OMEGA, no se extrapolan al HEAD actual.

No se declara despliegue productivo ni ejecución de migración 0031. Los informes fechados de staging, CI, browser, PostgreSQL y ramas son snapshots con su SHA y fecha originales; para pruebas actuales, consultar el workflow correspondiente en GitHub.

---

## Historial de entregas y snapshots previos a 2026-12-17

Las secciones siguientes conservan reportes y estados de su fecha original. Para saber qué está integrado hoy, prevalece exclusivamente el bloque «Estado operativo actual» al inicio de este archivo. Los SHA, resultados CI y evidencias históricas no se trasladan al HEAD actual.

### 0.0a. Actualización 2026-12-12 — OMEGA II: endurecimiento económico

PR #97, integrada en `main` como squash `d16260e`. Corrige
defectos funcionales del cierre OMEGA ECONOMY y completa las pantallas
económicas del teléfono sin crear un sistema paralelo:

- la orden de producción ya no se programa dos veces;
- `maxStepBp` se aplica como límite duro del precio final;
- la API usa el reloj persistido (`runtime_world`) y no un tick local de
  60.000 ms;
- los ciclos atrasados conservan ciclo, fecha y período según `runAtTick`;
- la nómina concurrente sobre un día sin liquidar paga una sola vez;
- el consumidor de outbox deja de publicar si pierde el lease;
- las vacantes son consultables y solicitables sin administrar una empresa;
- el teléfono muestra precios de simulación y proveedores con pedidos y
  recepción.

Evidencia: `npm run typecheck`, `npm run lint`, `npm run design:check`,
`npm run build`, `npm test` (738/738) y `npm run test:economy-world` (28/28)
pasan; el E2E pasa en las cinco vistas. Los 19 checks de CI pasaron sobre
`4ac12fd`; las pruebas posteriores al merge pasaron sobre `d16260e`.
Detalle: [91_OMEGA_II_HARDENING_AND_FUNCTIONAL_CLOSURE.md](../economy/91_OMEGA_II_HARDENING_AND_FUNCTIONAL_CLOSURE.md).

### 0.0. Actualización 2026-12-11 — #39 integrada y #43 reconciliada

`main` está en `d93bb5a` con la PR #39 fusionada. La rama
`feature/national-territory-frontend` integró ese `main` y conserva el teléfono,
chat, notificaciones, economía, inventario, misiones y mundo de #39, además del
origen territorial de 16 ids, el catálogo y las escenas. Los conflictos se
resolvieron por unión de funciones en `App.tsx`, `styles.css` y este documento.

### 0.0b. Actualización 2026-12-10 — M5, PR #39

La rama `feature/notification-system-completion` integró `main` (`71e9eae`) en
`9a421e1`. Se resolvieron los conflictos de App/Auth/GameView/styles/package.json,
se eliminó `phone/phone.css`, se tokenizaron las 1.604 líneas de `styles.css` y se
sustituyeron los medidores inline por `<progress>` accesible. `npm run design:check`,
typecheck, lint, build, formato y 443 pruebas pasan. El laboratorio PostgreSQL real
no arranca en este contenedor por falta de `libpq.so.5`/`libicuuc.so.60`; CI lo cubre.
Detalle: `docs/audit/M5_NOTIFICATIONS_2026-12-10.md`.


**Fecha de corte previa:** 2026-12-09.
**Rama de trabajo:** `feature/notification-system-completion`, basada en `main`
@ `38f53d2`. `main` avanzó después a `cf2d85c` con trece commits de
documentación (VIS-001); esta rama integró `cf2d85c` con un merge que solo
resolvió `docs/DECISION_LOG.md` y no modifica `main`.

**HEAD remoto de código verificado:** `62ec930` (2026-12-09), con CI 12/12.
Integra la experiencia de dos jugadores de la PR #38, las correcciones de
notificaciones NC-022, la autonomía NPC del primer barrio y la persistencia de
necesidades/economía. La PR #39 está lista para revisión (Ready for review) y
`main` no contiene esta entrega.
**Fuente de verdad:** código + pruebas ejecutadas; este documento resume, no sustituye
`docs/audit/REPOSITORY_STATUS.md`.

## 0. Tercera pasada territorial (2026-12-10)

- PR #43 (Draft), rama `feature/national-territory-frontend`, base PR #39. No
  se fusionó nada ni se modificaron `main`, #39 o #37.
- Integridad del origen: migración aditiva `0024` con lista cerrada de 16 ids y
  clave foránea. PostgreSQL rechaza municipios subordinados e ids inventados
  aunque no se use la API.
- El origen es inmutable: repetir la misma selección es idempotente y cambiarlo
  devuelve `409 origin_already_set`. Dos solicitudes simultáneas no se
  sobrescriben. El personaje no cambia de posición.
- Onboarding obligatorio de personaje antes del mundo; los personajes antiguos
  con `NULL` reciben el mismo paso sin perder cuenta, inventario ni posición.
- El modelo y validador de escenas viven en `@nemesis/domain`. El renderizador
  parsea `unknown`, comprueba sombra, techo, acera, etiquetas, mar, playa,
  muelle y marcadores, y rechaza configuraciones inválidas.
- Los obstáculos del dominio tienen `visualId`; el contenido del piloto se
  carga del registro exportado y se asocia por id.
- Pipeline de contenido: fuente autorada → validación compartida → paquete
  `nemesis.playable-scenes/1` → hash → detección de deriva en CI.
- 15 arquetipos visuales y cinco perfiles de vivienda VIS-001 (sin arte
  aprobado). Registro de activos solo con placeholders `draft`.
- Informe de entrega: [90_NATIONAL_TERRITORY_PASS3.md](90_NATIONAL_TERRITORY_PASS3.md).

## 0.1 Segunda pasada territorial (2026-12-10)

- PR #43 (Draft) sobre la PR #39; la PR #37 ya estaba incorporada y no se
  integra otra vez. `main` y las demás ramas no se modifican.
- El municipio especial tiene vista propia: no es provincia, depende
directamente de Cuba y cuenta como uno de los 168 municipios. La sección
«Provincias» cuenta 15, no 16.
- `validateSceneConfig()` comprueba valores finitos, carreteras, huella completa
de parques, decoraciones, puntos de interacción, costa, ids duplicados entre
categorías, plantillas y arquetipos desconocidos y capas no admitidas. El
renderizador comparte las constantes de huella y rechaza configs inválidas.
- `pilotScene.ts` asigna arquetipos por id y geometría explícitos, no por
`index % 7`.
- Prefab nacional de banco (`prefab-banco`) compartido por Camagüey y La Habana.
Las cinco categorías de vivienda de VIS-001 siguen **pendientes**.
- Territorio de origen: migración aditiva `0023`, ids cerrados de primer nivel,
`GET/PUT /auth/character/origin` con CSRF y selector conectado.
- Evidencia actual en
[88_NATIONAL_TERRITORY_PASS2.md](88_NATIONAL_TERRITORY_PASS2.md).

## 0.1b Sistema territorial y frontend nacional (2026-12-09)

- Rama `feature/national-territory-frontend`, creada sobre el HEAD de la PR #39
  (`c7597c2`) e integrando de forma explícita la PR #37 (`1de2f81`). No modifica
  las ramas de otros agentes ni `main`.
- El registro territorial de la PR #37 se revalidó desde cero: `npm --prefix
  tools/world-content run verify` → **173/173 pruebas**, sin errores ni avisos
  bloqueantes. El paquete de referencia conserva 184 registros (15 provincias,
  167 municipios y el municipio especial).
- Nuevo paquete estático `apps/web/src/territory/data/cuba-territories.json`
  (64 KB) generado tras validar el catálogo, con `contentHash` y detección de
  deriva (`npm run territory:check`). No se añaden endpoints ni se simula una
  API territorial.
- App «País» del teléfono: explorador país → provincia o municipio especial →
  municipio, fichas con código, jerarquía, fuente y seis estados de
  disponibilidad separados. El municipio especial se distingue de las
  provincias y no se presenta como jugable.
- Plantillas de escena por datos (`urban-base`, `coastal-base`, `interior-base`),
  prefabs compartidos por arquetipo (VIS-001) y validación sin Phaser. El barrio
  piloto `Barrio Primer Encuentro` ya se dibuja desde su config; sigue siendo
  sintético, en desarrollo y **no verificado**.
- Selector de territorio de origen (16 territorios, grupos separados, validación
  y conservación ante error). El guardado dejó de estar bloqueado en la segunda
  pasada: ver sección 0 y `docs/status/88_NATIONAL_TERRITORY_PASS2.md`.
- Evidencia: 173 pruebas del registro, 25 pruebas del catálogo y el explorador,
  11 pruebas de plantillas y prefabs, typecheck y build web, y revisión visual
  del explorador y de la escena piloto en navegador real.
- Límites: no hay geometría administrativa (el explorador es un selector
  honesto), solo existe una escena sintética y no se importó arte de la PR #2.

## 0. Entrega de identidad privada (2026-12-09)

- `GET/PUT /auth/account/private`: el dueño de la sesión consulta y actualiza
  nombre completo y teléfono opcionales. El correo solo se muestra en esa
  vista privada; `GET /auth/session` no incluye `fullName` ni `phone`.
- Validación de servidor: nombre de 2–120 letras con espacios normalizados;
  teléfono de 7–32 caracteres; cuerpo con campos desconocidos rechazado.
- `PUT` exige CSRF, origen permitido y límite de 20 cambios por cuenta/hora.
- El perfil del teléfono separa la identidad pública de la privada y ya no
  muestra el correo en la cabecera pública.
- Corregida la carrera de la bandeja: si la primera carga llega vacía porque el
  worker aún no confirmó el evento, se reintenta una vez a los 1,5 s sin reducir
  el intervalo normal de sondeo.
- Evidencia: 9 pruebas de `services/api/src/auth.test.ts`, typecheck completo,
  build web y E2E con el paso `identidad-privada` (360×640, 768×1024,
  1280×720). Contrato: `docs/api/IDENTITY_PRIVATE_OPENAPI.yaml`.

## 0.1. Entrega de notificaciones (2026-12-08)

- Centro de notificaciones persistente NC-022 implementado en
  `db/migrations/0018_notifications.sql`,
  `0019_notification_retention_and_chat_mute.sql` y `packages/notifications`.
- API Fastify con bandeja, contador, sincronización, lectura, archivo y
  preferencias; contrato en `docs/api/NOTIFICATIONS_OPENAPI.yaml`.
- Worker durable con lease, backoff, dead-letter, reintento administrativo y
  purga de 24 h. Se corrigió el temporizador de apagado que mataba el proceso a
  los pocos segundos.
- Teléfono con campana, badge, bandeja, detalle, filtros, preferencias y
  estados de carga/error/desconexión en 360×640, 768×1024 y 1280×720.
- Evidencia: pruebas de workspace, 26 pruebas de laboratorio PostgreSQL
  (`npm run test:notifications`) y E2E de navegador con dos jugadores reales y
  tres viewports (`npm run test:e2e`). El E2E de dos jugadores verifica el aviso
  persistente de un mensaje de chat, su origen, el aislamiento del emisor y la
  persistencia tras reiniciar la API.
- Primer barrio jugable: geometría autoritativa, siete lugares y escena Phaser
  (`docs/world/FIRST_NEIGHBORHOOD.md`). Es contenido ficticio `TEST_ONLY`.
- Estado detallado y limitaciones: `docs/notifications/README.md`.

## 0.2. Autonomía NPC y renovación del barrio (2026-12-09)

- Migración `0020_npc_autonomy.sql`: agenda, percepción y cola durable
  `npc_simulation_run`; el evento NPC se guarda en `npc_activity_event` y no
  contamina la cadena de checkpoints de `runtime_events`.
- Migración aditiva `0021_npc_lease_fencing.sql`: token único por reclamación y
  cercado de ejecución, finalización y registro de fallos. Un worker con lease
  vencido no puede confirmar ni sobrescribir el trabajo que otro ya reclamó.
- Rutinas por franjas en `America/Havana`, necesidades, decisión pura y
  pathfinding validado por el servidor. Dos workers compiten con lease sin
  duplicar ni pisar ciclos; los fallos van a dead-letter y se reintentan con
  backoff. Un lease vencido en el último intento pasa a `dead`, no queda
  eternamente en `failed`.
- API: lista pública sin estado interno, ficha pública individual y métricas
  administrativas de la cola. La simulación no mueve saldos, ledger ni
  inventario económico.
- Escena Phaser renovada: HUD legible, edificios, NPC con nombre y actividad
  visible, selección y lista de vecinos. La etiqueta muestra la acción real
  (`Comiendo`, `Descansando`, `Yendo a …`), no la ranura horaria.
- Teléfono: corregida la carrera que cerraba un privado recién creado al
  llegar una lista anterior.
- Evidencia: `npm run test:npc` (16 pruebas PostgreSQL, incluidas dos de
  cercado de leases), benchmark 24/50 NPC y E2E `npc-autonomia` en 360×640,
  768×1024 y 1280×720.
- Guía: `docs/world/NPC_AUTONOMY.md`.

## 0.3. Auditoría final y correcciones (2026-12-09)

Auditoría directa del árbol, no de informes previos. Se encontraron y
corrigieron dos defectos funcionales y una inconsistencia de etiqueta:

| Defecto | Corrección | Evidencia |
|---|---|---|
| `applyPassiveDecay()` sumaba hambre aunque el contrato define 100 = saciado; un personaje podía quedar saciado indefinidamente | La saciedad ahora decrece de forma proporcional y determinista con el tiempo activo (`satietyDecayPerHour`), limitada a 0–100. La siesta sigue sin consumir vida y mantiene la recuperación de 25 puntos | `packages/domain/src/life.test.ts` y `packages/game-store/tests/life.test.ts` incluyen regresiones que fallan con la lógica anterior; `npm run test:game` verifica la persistencia |
| La cola NPC reclamaba con `FOR UPDATE SKIP LOCKED` pero ejecución y finalización no comprobaban propietario ni token; un worker viejo podía confirmar o sobrescribir el trabajo recuperado por otro | Migración `0021`: `lease_token` por reclamación. La transacción de ejecución bloquea y verifica el run; finalización y fallo exigen dueño y token. El lease vencido se recupera y, en el último intento, pasa a `dead` | `npm run test:npc` — prueba real de expiración mientras el primer worker sigue ejecutando; el worker viejo queda `fenced` y el NPC no cambia |
| El HUD etiquetaba como «Hambre» un valor donde 100 significa saciedad completa | Etiqueta «Saciedad» en `GameView`; contrato de frontend actualizado | `apps/web/src/game/GameView.tsx`, `docs/architecture/FRONTEND_CONTRACT.md` |

No se reescribieron módulos que ya funcionaban. Las áreas de identidad,
sesiones/CSRF, movimiento, chat, notificaciones, outbox/worker, economía,
migraciones y aislamiento entre mundos se revisaron y se validaron con sus
suites; no apareció un defecto reproducible adicional en esta pasada.

## 0.4. Necesidades, economía NPC e instituciones (2026-12-09)

- Migración aditiva `0022_npc_needs_economy_institutions.sql`: reloj de
  necesidades por NPC (`needs_updated_at_ms`), cartera económica NPC,
  `npc_economy_profile`, `npc_purchase`, `institution` e `institution_member`.
  No edita migraciones históricas.
- `packages/npc/src/needs.ts`: decaimiento puro y determinista. La satisfacción
  (100 = cubierta) baja con el tiempo activo; nunca sube por el mero paso del
  tiempo y queda acotada a 0–100. `NpcAutonomyStore` persiste el reloj y aplica
  el decaimiento en la misma transacción que la acción, sin reiniciar desde
  epoch tras un reinicio.
- `packages/game-store/src/npc-economy.ts`: salario diario idempotente por
  NPC/día, estipendio inicial `TEST_ONLY`, compra de provisiones por ciclo y
  asientos de doble partida contra tesorería y mercado estatal. Las compras se
  serializan por cartera para que dos workers no dupliquen el mismo ciclo.
- `NpcAutonomyStore` ejecuta nómina y compra de provisiones antes de reclamar
  la cola. La simulación no toca carteras de jugador ni inventario ajeno.
- API autenticada: `GET /worlds/:worldId/institutions` y
  `GET /worlds/:worldId/institutions/:institutionId`, con aislamiento por
  mundo y 503 si el puerto no está configurado.
- Evidencia: `npm run test:npc` (16 pruebas PostgreSQL reales), `npm test`
  (443 pruebas de workspace), migraciones `0016 → 0022` con actualización desde
  0021 y datos NPC preservados, E2E en 360×640, 768×1024 y 1280×720.

## 1. Entrega actual

- Backend modular ejecutable: API Fastify, worker, kernel, runtime, dominio y
  economía/ledger.
- Migraciones 0001–0022 reproducibles desde vacío y sobre versiones anteriores.
- `npm run demo` ejecuta un flujo vertical real contra PostgreSQL y verifica
  persistencia tras reiniciar el pool.
- La experiencia de dos jugadores está cerrada en la rama: registro y login en
  dos contextos, búsqueda, amistad, chat en vivo, no leídos, bloqueo,
  desbloqueo, persistencia y reinicio de API.
- `npm run test:all` termina en 0: build, **443 pruebas Vitest de workspace**,
  **8 pruebas del escáner de secretos**, **222 pruebas de laboratorio
  PostgreSQL**, migraciones `0016 → 0022`, E2E de navegador (3 viewports + dos
  jugadores + barrio + NPC) y demo con reinicio (22 migraciones).
- El backend base está en `main`; esta rama añade correcciones de integración
  del teléfono y del WebSocket, aislamiento por conversación, paginación de
  backlog, cierre centralizado de sesión ante 401 y la autonomía NPC. Está
  publicada en `feature/notification-system-completion`, con la PR
  **#39**: https://github.com/Lean031110/NEMESIS_Cuba/pull/39.
- Verificación final del 2026-12-09 (`npm run test:all` → EXIT 0): build,
  formato, lint, tipos, 443 pruebas Vitest de workspace, 8 del escáner de
  secretos, 222 de laboratorio PostgreSQL, migraciones `0016 → 0022` y E2E
  completo en 360×640, 768×1024 y 1280×720, incluidos `identidad-privada`,
  `npc-autonomia` y el recorrido de dos jugadores.
  Artefactos: `test:all` en `artifacts/e2e/mxghb0r6_3ppn/` y E2E final en
  `artifacts/e2e/mxghb0r6_3ppn/`.
- CI de `62ec930`: **12/12 checks PASS** (Node 22, secretos, contenedor,
  Economía PG17/PG18, P1/P2 PG17/PG18, laboratorio PG17/PG18 y Chromium con
  tres viewports). La CI histórica de `b6badeb` también fue 12/12; `8002175`
  había quedado en 11/12 por el timeout de `chat-unread`, corregido en
  `79308bc`.
- La PR #39 está en **Ready for review** y `main` (`cf2d85c`) no contiene esta
  entrega. No se fusiona ni se despliega desde esta sesión.

## 2. Verificado

| Área | Estado |
|---|---|
| Identidad, registro, login, sesiones | PASS (16 auth lab) |
| Identidad privada (nombre/teléfono) | PASS (9 unit API + E2E) |
| Autonomía NPC, rutinas, cola, fencing y aislamiento | PASS (16 lab + E2E + benchmark) |
| Movimiento autoritativo | PASS (18 P2 lab) |
| Ledger de doble partida, idempotencia, reconciliación | PASS (46 economy + 17 ledger) |
| Reloj, vida, siesta, inventario y auditoría | PASS (9 unit + 5 API + 15 game lab) |
| Administración por `ADMIN_TOKEN` | PASS (deny-by-default) |
| NPC persistido, decisión y acción | PASS (7 engine + 5 API + game lab) |
| Misiones y recompensas idempotentes | PASS (5 API + 3 game lab) |
| Eventos del mundo (lectura) | PASS (2 API + game lab) |
| Relaciones sociales | PASS (4 + 3 API + game lab) |
| Políticas versionadas y evaluables | PASS (10 engine + 5 API + 2 game lab) |
| CADECA, mercado estatal, Revolico, vivienda | PASS |
| Worker y ciclos económicos | PASS (11 unitarias + laboratorio) |
| Necesidades NPC, nómina, provisiones e instituciones | PASS (16 lab NPC + 8 API + migración 0022) |
| Migraciones y bootstrap atómico | PASS |
| E2E web (3 viewports) | PASS |
| E2E dos jugadores | PASS (amistad, chat WS, no leídos, bloqueo, reinicio) |
| Demo backend | PASS |

## 3. Parcial o pendiente

- Mundo: primer barrio jugable ficticio con seis NPC visibles; sin mapa
  nacional ni interiores.
- Metabolismo: energía y saciedad (`hunger`, 100 = saciado) persistidas; la
  saciedad decae con el tiempo activo y la siesta no la consume. La decisión
  `eat` ya consume provisiones, pero falta un tick de metabolismo independiente
  del ciclo de rutina.
- Gobierno/reglas: base económica; falta motor genérico de políticas.
- NPC: rutinas detalladas, percepción, cola durable, necesidades, economía,
  instituciones, API y escena implementados. Faltan simulación agregada de NPC
  lejanos, producción/empresas NPC y más barrios.
- Misiones: definiciones, progreso y reclamo idempotente; faltan expiraciones.
- Eventos: lectura del log durable. Social, chat, economía y misiones ya emiten
  eventos durables de notificación; faltan eventos de mundo y difusión
  administrativa general.
- Social: perfiles, amistad bilateral, visitas y bloqueo implementados; faltan
  reputación y juegos sociales.
- Chat: privado y avisos nacionales implementados; el WebSocket es de una sola
  instancia y el límite de búsqueda es en memoria por proceso. El backlog se
  pagina por `afterSeq` y el cliente aísla mensajes, borradores y respuestas
  tardías por conversación.
- Notificaciones: bandeja persistente, outbox, worker, API y teléfono
  integrados y verificados. El E2E de dos jugadores y la recuperación tras
  reinicio están cubiertos. Quedan pendientes la caché PWA offline y las instituciones sociales avanzadas;
  el dominio base de instituciones y membresías ya existe (migración 0022).
- Phaser: una sola instancia conservada entre apps; el barrio y sus NPC siguen
  siendo contenido `TEST_ONLY`, no el mapa nacional.
- Políticas: motor genérico y API admin; falta aplicarlas en los flujos económicos.
- IA de gobierno, misiones, social, producción/empresas: **no implementados**.
- Cloudflare: evidencia previa de Worker `nemesis-cuba-edge` y assets; no revalidado en esta rama. El backend no tiene hosting duradero.
- Neon: evidencia previa de proyecto verificado hasta 0006; no revalidado en esta rama. Faltan migraciones posteriores, backups y hosting duradero.

## 4. Bloqueos

1. Cloudflare: Worker y assets publicados; backend enlazado temporalmente a esta sesión, sin hosting duradero.
2. Neon: base verificada hasta 0006; faltan 0007–0011, backups y hosting duradero.
3. Fases 6–7 requieren servicios nuevos (simulación agregada, producción,
   reputación) y aplicar políticas a los flujos económicos.

## 5. Comandos

```bash
npm run build
npm run demo
npm run test:all
```

Guías:

- `docs/operations/LOCAL_DEVELOPMENT.md`
- `docs/architecture/FRONTEND_CONTRACT.md`
- `docs/testing/TEST_MATRIX.md`
- `docs/roadmap/PHASES_AND_ACCEPTANCE.md`
- `docs/operations/CLOUDFLARE_DEPLOYMENT.md`
- `docs/status/85_TWO_PLAYER_EXPERIENCE_CLOSURE.md`
- `docs/audit/FINAL_AUDIT_2026-12-08.md`

## 6. Cuarta pasada territorial (2026-12-10)

- Origen: conflicto resuelto por código; 409 + `GET` + origen guardado visible.
- Contratos: `OriginTerritoryId` (16) separado de `ContentTerritoryId` (183).
- Paquete de escenas: formato, versión, ids y SHA-256 verificados en el cliente.
- Viviendas: cinco perfiles con prefab, huella y plantilla; arte `draft`.
- Activos: la publicación exige la cadena escena→arquetipo→prefab→asset.
- Cobertura: estados derivados, `--as-of` configurable.
- Fuente única: pipeline `tools/world-content`; paridad 184/184 con #44.
- Sigue bloqueado: integración de #39 y #44, geometría autorizada, arte final,
  verificación visual del piloto y E2E local por falta de bibliotecas de
  Chromium. `design:check` y `test:design-system` existen en `main` y en #44,
  pero no en esta rama; quedan pendientes hasta integrar #44.

Informe completo: `docs/status/91_NATIONAL_TERRITORY_FINAL_READINESS.md`.

## 7. Economía nacional viva (integrada en `main`, 2026-12-13)

- Implementado `@nemesis/economy-world`: catálogo, recetas, producción,
  empresas, empleo, nómina, hogares, proveedores, logística, precios,
  presupuesto, comercio exterior e indicadores.
- Migración aditiva `0030_economy_production.sql` sobre PostgreSQL 17.
- Rutas HTTP en `services/api/src/economy-world.ts`, registradas en `buildApp`.
- Ciclos durables en el worker: logística cada 60 ticks y ciclo diario cada
  1.440 ticks, con outbox e idempotencia.
- Inventario con lotes, trazabilidad, pérdidas de receta y reservas durables
  (`reserve`/`release`) que bloquean ventas, producción y exportaciones.
- Laboratorio `tools/economy-world/run.mjs`: 20/20 pruebas, conciliación 0/0 y
  benchmark de 4 ciclos en 2,036 s.
- CI: `npm run test:economy-world` se ejecuta en la matriz `Economía PG17` y
  `Economía PG18` desde el PR #77.
- Pruebas HTTP: 7/7. Worker: 13/13. Dominio del paquete: 9/9. Web: 293/293.
- Migraciones: `0016 → 0030` sobre base existente y limpia, incluidas
  `0027`–`0029` de metabolismo e instituciones y `0030` de economía viva.
- Teléfono: pestaña `negocios` conectada a empresas, producción, empleo,
  envíos, inventario y reservas.
- Integrada en `main` con el merge `7b508ed` (PR #72). Checks obligatorios y
  pruebas posteriores al merge: PASS.
- Pendiente: aprobar parámetros `TEST_ONLY`, pantallas de proveedores y
  precios, y conexión con mapas/territorios jugables.

## 8. Conectividad global y experiencia offline (2026-12-19)

- Rama: `feat/global-connectivity-offline-ux`, creada desde `main`
  (`092ff9b07ff0521f3ed957e8cce8c44132d99872`). PR abierta hacia `main`, sin
  fusionar.
- Implementado `apps/web/src/connectivity/`: máquina de estados pura
  (`checking`, `online`, `offline`, `server_unavailable`, `reconnecting`),
  sonda real `GET /ready` con timeout y cancelación, monitor con eventos
  `online`/`offline`, visibilidad, backoff exponencial acotado (1 s → 16 s) y
  limpieza; proveedor global en la raíz de `App` (sin depender de sesión) y
  aviso accesible con `StatusBanner`/`Button` del sistema de diseño.
- Integración pasiva con el cliente HTTP existente mediante
  `api/transportEvents.ts` (ApiClient, notificaciones y movimiento); los
  401/403/404/409/429 y las respuestas inválidas no se interpretan como
  desconexión. No hay segunda infraestructura HTTP ni dependencias circulares.
- Funcionamiento degradado seguro: se conserva la interfaz y los datos ya
  cargados en memoria; no se confirman compras, transferencias, pagos,
  recompensas, movimientos ni posiciones sin respuesta del servidor; no se
  modifican saldos localmente ni se reproduce automáticamente ninguna escritura.
  `lastServerResponseAt` se distingue de la sincronización de cada módulo.
- Pruebas nuevas: 6 archivos y 51 casos en `apps/web/src/connectivity/`
  (máquina, clasificación, sonda, monitor, integración HTTP y proveedor React).
  E2E ampliado en `tools/e2e/run.mjs` con portal público offline, inicio
  normal, economía offline sin confirmación, navegación degradada sin recarga,
  servidor no disponible con navegador online, reintentos y recuperación,
  sesión caducada durante la interrupción y ruta protegida sin sesión.
- Pruebas ejecutadas sobre el árbol de trabajo antes de publicar:
  `npm run typecheck` PASS; `npm run lint` PASS; `npm run build` PASS;
  `npm run design:check` PASS; `npm run test:design-system` 4/4 PASS;
  `npm test` 787/787 PASS en 98 archivos (web: 350/350 en 44 archivos, con los
  51 casos nuevos); `npm run test:portal` 18/18 PASS; `npm run test:admin`
  65/65 PASS; `npm run test:e2e` PASS en los 5 viewports (360×640, 390×844,
  768×1024, 1280×720, 1366×768); `prettier --check` y escaneo de secretos PASS.
- Alcance: la PWA (service worker, Cache API, IndexedDB, instalación,
  actualización y sincronización en segundo plano) queda explícitamente fuera de
  esta etapa. Sin caché persistente, una recarga completa sin red no puede
  servir la aplicación; la navegación degradada cubre lo ya cargado en memoria.
- Detalle: `docs/frontend/CONNECTIVITY_AND_OFFLINE_UX.md`. Pendiente de revisión
  y merge de la PR; no se modificó `main` ni otras ramas o PR.

## 9. Producción de assets 2D e integración Phaser (2026-12-24)

- Rama: `feat/assets-gallery-generated-foundation` (PR #122, Draft). Base
  `origin/main` = `387e84ac`; `e91b0865` fue la referencia de partida, no el HEAD
  vigente. Para verificar el estado actual y sus checks, consultar siempre el SHA
  visible de la PR #122. No se modificó `main` ni se fusionó la PR.
- Contratos de licencia sin contradicciones: `embeddedDistribution=true` y
  `standaloneRedistribution=false` sustituyen al campo contradictorio
  `redistribution`; aprobación futura exige `rights-cleared`, `distributionReady=true`,
  `integrationStatus=integrated`, `validationStatus=validated`, `reviewedBy`,
  `reviewedAt` y `licenseEvidence`. Ningún recurso está `approved`.
- Producidos 8 atlas PNG originales con metadatos JSON y hashes en
  `assets/generated/` mediante `tools/asset-production/produce.mjs` (Node +
  `pngjs`, determinista, sin proveedores de IA ni recursos de terceros). La
  serialización usa Prettier, de modo que los JSON generados pasan
  `format:check`; `verify-determinism.mjs` confirma SHA-256 idénticos en dos
  ejecuciones consecutivas (22 archivos) y la CI lo ejecuta.
- Autotiling real en Phaser con PNG reales: `terrainAutotile.ts` construye la
  cuadrícula, prioriza materiales y elige centro o máscara 0–15;
  `drawTerritoryScene.ts` estampa en `RenderTexture` con capa inferior opaca
  (`underlayFrame`) bajo cada máscara recortada y fallback geométrico. 6 de 15
  familias (`grass`, `dirt`, `sidewalk`, `asphalt`, `water`, `sand`) tienen
  consumidor; el resto queda `prepared` y el atlas es `partially-integrated`.
  `actorState.ts` usa 2 poses propias de reposo por orientación (columnas
  23–28) separadas de caminata de 4 frames; `interact`, `sit` y `phone` quedan
  preparados. 32 props y 23 prefabs (con variación determinista de fachada) se
  producen; siguen consumiéndose 7 de cada uno en el piloto.
- Estados honestos en manifiesto y registro: terreno, props, edificios,
  ciudadanos y vehículos `partially-integrated` con alcance y pruebas en
  `integrationNotes`, `sceneUsage` y `consumerChecks`; interiores, efectos e
  iconos `prepared`; SVG de legado `not-integrated`. Ningún recurso está
  `approved`: todos siguen en `draft`, `owner-review-required`,
  `embeddedDistribution=true`, `standaloneRedistribution=false` y
  `distributionReady=false`.
- Validador reforzado (`validate.mjs`) con máscaras 0–15 y verificación de
  píxeles de borde, esquinas, transparencia, centro, frames, pivotes, huellas,
  procedencia, licencia, consumidores, pruebas, huérfanos y desajustes con el
  registro; pruebas que mutan píxeles reales del PNG. Gate de distribución
  independiente (`distribution-gate.mjs`) que recalcula SHA-256 y decodifica
  el PNG, valida PNG+JSON, metadatos, registro, licencia, aprobación, revisor,
  evidencia y dimensiones; se ejecuta en `deploy-cloudflare.yml` y en
  `predeploy:edge` (`npm run deploy:edge`). CI normal y previews de QA no
  pasan por él. El staging público se distingue de la preview QA en
  `docs/operations/CLOUDFLARE_DEPLOYMENT.md`.
- Galería ampliada: frames individuales a 1×/2×/3×, máscaras 0–15 con leyenda,
  comparación por categoría, filtro `partially-integrated`, licencia,
  procedencia, notas y consumidores. `visual-check.mjs` pasa en los cinco
  viewports y `review-sheets.mjs` genera hojas `review-*.png` por familia.
- Auditoría de dependencias: se actualizó `vitest` y `@vitest/coverage-v8` de
  3.x a 4.1.12 y se añadió `vitest` a la raíz; `npm audit` queda en 0
  vulnerabilidades (antes 7: 2 críticas y 5 moderadas).
- Corrección de UI: `.hud-vitals { pointer-events: none; }` elimina la
  intercepción del toque en `destination-cancel` sin cambiar el HUD.
- Verificación local histórica: pruebas web 476/476, `validate.mjs` PASS (12
  assets), `assets:test` 36/36, determinismo PASS (22 archivos), `test:tools`,
  `test:edge`, `test:design-system`, `audit:deps` (0 vulnerabilidades),
  `visual-check.mjs` en 5 viewports con 96 frames a 1×/2×/3×, hojas de revisión
  y `performance-check.mjs` PASS. Una instalación local sin lockfile produjo
  duplicidad Vite 7/8 en `vite.config.ts`; eso no se reproduce en CI con `npm ci`.
  El estado de CI/E2E debe tomarse siempre de los checks del HEAD vigente de la
  PR; no reutilizar resultados de SHA anteriores.
- Rendimiento medido en local (`performance-local.json`): `assets/generated/`
  266 393 B; `apps/web/dist/` 2 736 853 B (790 613 B gzip); PNG incluidos en el
  build 5 archivos / 166 591 B (100 505 B gzip); JSON de atlas incluidos 5 /
  35 058 B (5 566 B gzip); JS 2 404 075 B (662 135 B gzip). Carga normal 5/5
  recursos en 63,4 ms; red lenta 3G simulada 6 197,5 ms; al bloquear el PNG de
  props cargan 4/5 y el fallo queda registrado. No se probó en teléfono físico
  ni se midieron FPS reales; el procedimiento está en
  `docs/art/ASSET_SYSTEM_FINALIZATION_PLAN.md`.
- Detalle: `docs/art/ASSET_SYSTEM_FINALIZATION_PLAN.md`,
  `docs/art/ASSET_PRODUCTION_GUIDE.md`,
  `docs/art/ASSET_INTEGRATION_STATUS.md` y
  `docs/art/ASSET_RIGHTS_GENERATED_FOUNDATION.md`. La aprobación artística y
  legal (`approved`) sigue pendiente de intervención del titular.

## 10. Fase 2 del barrio: interiores y motor visual (2026-12-25)

- Rama original: `feat/neighborhood-interiors-phase2` (PR #141), apilada sobre
  la fundación de #122. #122 se integró en `main` mediante squash
  (`52312712`); la fase 2 se reaplicó sobre ese `main` en la rama
  `feat/neighborhood-interiors-phase2-main` (PR #155), cuyo diff contiene solo
  los 65 archivos de fase 2. **#155 se integró en `main` por squash el
  2026-12-29** (commit `d1a0ccd544dacbda7a48448fe2db0c02d40f7abc`, árbol
  idéntico al HEAD validado `2c8058d9`); **#141 se cerró como sustituida** por
  #155 sin fusionar. Las ramas históricas se conservan sin borrar. No se aprobó
  ningún asset, no se abrió el gate y no hubo despliegue.
- Terreno: las 15 familias tienen consumidor real derivado de la geometría
  autoritativa (`integrated`): calles con bordillo (`curb`), zócalos por
  arquetipo (`patio`, `commercial-tile`, `cobblestone`), senderos (`path`),
  parque con jardín y cruce de adoquines (`garden`, `cobblestone`), costa con
  `water`/`sand`/`shore`/`hydraulic` y suelo interior (`interior-wood`,
  `commercial-tile`). Autotiling determinista y 16 máscaras comprobadas contra
  píxeles reales.
- Props: los 32 frames se consumen con pivote en pies, categoría, política de
  colisión, profundidad por pies y variantes deterministas (`palm`, tiestos,
  mesas). El contenido solo declara `kind`/posición/variante.
- Edificios: `buildings.ts` elige prefab determinista; las casas se reparten
  entre las 8 fachadas `vivienda-*`. Sin piezas modulares separadas ni
  variantes provinciales inventadas. Sigue `partially-integrated` (7 de 23
  prefabs en el piloto).
- Interiores explorables: sistema reutilizable de 5 plantillas puras (bodega,
  mercado, consultorio, escuela, casa) con los 24 muebles del atlas, muros,
  colisiones, rutas BFS, cámara 1.4, puertas derivadas de la geometría
  (`enterableDoors`), icono `door`, tecla E y botones táctiles. El barrio se
  pausa al entrar y se reanuda al salir conservando posición y contexto. Las
  acciones reutilizan contratos existentes: mostrador de la bodega y mostrador
  del mercado → app `economy`; consultorio → app `profile` («Consultar el
  expediente»); escuela → app `missions` («Revisar las tareas»); cama de la
  casa → descanso (`api.rest`). La recepción del mercado es mobiliario sin
  acción: no es un interactuable. No cambió el contrato del servidor. Corrección de fase 3: `InteriorScene.create()` emite
  el estado inicial (`templateId`, `label`, `nearby: null`) para que el HUD
  aparezca de inmediato; las emisiones se deduplican, se ignoran tras
  `shutdown`, y `forgetAtlas` permite recargar los frames al reentrar. El
  reloj global no se detiene durante el interior. Revisión posterior: el
  interior se suspende cuando Mundo no está activo (sin teclas, puntero ni
  interacciones ocultas), la siesta autoritativa bloquea movimiento y ruta BFS
  sin quitar la salida, `findInteriorPath` resuelve origen y destino a celdas
  transitables y verifica cada segmento, y una ruta exterior activa se cancela
  en el servidor con confirmación antes de abrir el interior. Los efectos usan
  el frame numérico registrado (`frameIndexFor`), los fallos de carga se
  limpian al reintentar, los pivotes de props salen del alfa real del PNG, los
  senderos usan toda la banda de la calle y el malecón sale del lado terrestre
  real. Detalle en `docs/art/INTERIORS_SYSTEM.md`; la siguiente fase (fuera de
  esta PR) está en `docs/art/NEXT_PHASE_PLAN.md`.
- Ciudadanos: `interact` (18–19), `sit` (20) y `phone` (21–22) se activan con
  acciones reales (usar puerta/objeto, siesta, teléfono abierto, entrada en
  interior); NPC se sientan solo con actividades `Descansando`/`Comiendo`.
- Vehículos: 8 modelos y 4 orientaciones deterministas según variante/color y
  la primera carretera en orden cuyos límites (incluida la acera) contienen el
  punto; si ninguna coincide, la orientación es horizontal. Sombra suave con
  efecto real. Sin colisión ni conducción simulada (el servidor no modela
  vehículos).
- Efectos e iconos: hojas, ondas, polvo al caminar, destello al llegar y
  sombra de vehículos con frames de `effects-ambient-v001`; `door` de
  `ui-icons-v001` en Phaser. La UI React mantiene design-system.
- Motor: grupos de assets separados (mundo 7 atlas; interiores 1 atlas
  perezoso), liberación del mobiliario al salir, diagnóstico en canvas
  (`assetsLoaded`, `assetsFailed`, `doors`, `interior`, `interiorAssetsLoaded`,
  `interiorAssetsFailed`) y fallback geométrico en todas las capas.
- Estados de assets: terreno, props e interiores `integrated`; edificios,
  ciudadanos, vehículos, efectos e iconos `partially-integrated`; todos siguen
  `draft`, `owner-review-required`, `distributionReady=false`. Catálogo
  regenerado con `produce.mjs`; PNG sin cambios.
- E2E real (fase 3): el primer run de CI (`51829846955`, HEAD `17624227`)
  falló en 360×640 con timeout esperando `interior-hud`: `create()` no emitía
  estado y, lejos del mostrador, React nunca montaba el HUD. No se aumentaron
  timeouts ni se cambiaron expectativas. La corrección (`ee59dde5`,
  `afbe23b3`) emite el estado inicial en `create()`, deduplica emisiones,
  ignora callbacks tras `shutdown`, suelta el listener `pointerdown`, olvida
  los frames al liberar el atlas y añade regresiones de ciclo de vida, sesión
  barrio↔interior y reloj global. El paso `interior-bodega` comprueba HUD
  inmediato, atlas, captura, salida con posición/contexto, reentrada, teclado
  hasta el mostrador, apertura de Economía, vuelta al mundo con interior y
  posición intactos y salida final, con traza JSON por viewport.
- E2E real, segundo run (`51841580291`, HEAD `afbe23b3`): 360×640 y 390×844
  completaron todo el recorrido; 768×1024 superó el paso de interiores y
  falló después en `destino-cancelado` porque la pulsación breve de
  `ArrowRight` se perdió antes de llegar al servidor. No era un fallo de
  interiores. El E2E mantiene ahora la tecla hasta recibir la intención
  (hasta dos reintentos) sin rebajar la aserción de cancelación real.
- E2E real, tercer run (`51846074773`, HEAD `2578131b`): 360×640 y 390×844
  completos; 768×1024 falló antes de entrar porque el jugador se detuvo a
  32 px de la puerta (radio del lugar 700 unidades frente a radio de puerta
  30 px). El arnés camina ahora con pasos confirmados hasta el vano real.
- E2E real, cuarto run (`51848132146`, HEAD `c006683e`): 360×640,
  390×844, 768×1024 y 1280×720 completos, incluida la bodega; 1366×768
  falló en el paso previo `ruta-obstaculo-preparacion` con un 422 `blocked`
  al encadenar una segunda intención con la tecla aún pulsada junto al
  mercado. El arnés suelta la tecla con la primera respuesta y solo admite
  un rechazo posterior a la confirmación si no cambia la posición. Reproducido
  y superado en local el flujo completo de 768×1024 con PostgreSQL 16.
- E2E real, quinto run (`51851633463`, HEAD `6c87fb39`): 360×640 completo;
  390×844 falló en `destino-cancelado` sin petición de movimiento al pulsar
  `ArrowRight`; el mismo flujo pasó completo en local con 390×844.
- E2E real, sexto run (`51854344106`, HEAD `bfb34b67`): 360×640 y 390×844
  completos; 768×1024 volvió a fallar antes de entrar en la bodega: el bucle
  de acercamiento oscilaba este-oeste porque esperar `door-prompt` (600 ms)
  antes de cada paso hacía que el siguiente salto fuese de ~2 000 unidades y
  el margen fijo de ±150 nunca se cumplía. El arnés apunta ahora a 300
  unidades al sur del vano, con margen muerto de 250 y sin esperas previas a
  cada paso.
- E2E real, séptimo run (`51856813093`, HEAD `5c55e19b`): 360×640, 390×844 y
  768×1024 completos; 1280×720 falló en `destino-cancelado` con
  `movement-status: queue_full` y el HUD aún en la versión de la ruta: la
  tecla mantenida durante segundos acumulaba 32 intenciones sin que ninguna
  recibiera respuesta. El diagnóstico del E2E incluye desde entonces las
  peticiones POST enviadas aunque no respondan; la cancelación usa pulsaciones
  breves (una intención cada una) y destinos lejanos para que la ruta siga
  activa al pulsar.
- E2E real, octavo run (`51954586465`, HEAD `15485592`): 360×640 completo;
  390×844 superó bodega, cancelación y cámara, y falló en `teclado-movimiento`
  (una tecla mantenida no produjo petición). Las sondas de teclado pulsan
  ahora brevemente con hasta cuatro reintentos y siguen exigiendo una
  respuesta real: 200 con desplazamiento o 422 de pared sin mover la posición.
- E2E real, run final (`51956244301`, HEAD `c619dfd5`): **success en los cinco
  viewports** (360×640, 390×844, 768×1024, 1280×720, 1366×768). Cada viewport
  generó 60 archivos de artefacto, sin `failure.json`, con
  `interior-bodega.png` y `interior-bodega-trace.json` con las transiciones
  `antes-de-entrar → dentro → tras-salir → mostrador → vuelta-al-mundo →
  vuelta-al-barrio` y la misma posición antes de entrar, tras salir, tras
  volver de Economía y al volver al barrio. En ese mismo HEAD quedaron en
  `success` CI, PostgreSQL 17/18, P1, P2, Economía y E2E. El commit final de
  esta documentación no cambia código.
- Revisión CodeRabbit (13 hallazgos, HEAD `386609fb`): corregidos suspensión
  del interior con `active=false`, siesta autoritativa, BFS con celdas
  transitables reales, cancelación confirmada de la ruta exterior antes de
  entrar, frames de efectos resueltos con `frameIndexFor`, limpieza de fallos
  de carga al reintentar, pivotes de props desde el alfa real del PNG, pruebas
  reales de las 16 máscaras, límites del PNG en la lectura de alfa, senderos
  por toda la banda de la calle, malecón según la geometría del mar y
  corrección de las acciones de interiores y de la orientación de vehículos en
  la documentación. Regresiones nuevas en `InteriorScene.test.ts` (11),
  `interiorTemplates.test.ts` (7), `interiorSession.test.ts` (6),
  `sceneAssets.test.ts` (4), `decorationSprites.test.ts` (8),
  `terrainAutotile.test.ts` (11) y `ambientEffects.test.ts` (5).
- E2E real, run `51980536472` (HEAD `386609fb`): **success en los cinco
  viewports** con 60 archivos por viewport, sin `failure.json`. El paso
  `interior-bodega` añade `app-oculta`: con Chat abierto y el interior detrás,
  E, WASD y un clic no abren Economía ni mueven al jugador
  (`before = after` en los cinco viewports); al volver a Mundo la posición, la
  escena y la acción del mostrador siguen intactas. CI, PostgreSQL 17/18, P1,
  P2 y Economía quedaron en `success` en ese mismo HEAD. En local: pruebas web
  526/526 (61 archivos), pruebas de raíz, lint, formato, build web,
  `design:check`, validador de assets, `assets:test` 36/36, determinismo,
  contenido/territorio y auditoría de dependencias en `success`; los
  laboratorios PostgreSQL se ejecutaron en CI (PG17/18). El commit final de
  esta documentación no cambia código.
- Corrección real de teclado y cola de movimiento (HEAD `ea6f3a99`, commits
  `a66cd6cf` y `ea6f3a99`): los runs intermedios `51982682710` (1280×720,
  `destino-cancelado`) y `51986387888` (768×1024, `lugar-caminata`) fallaron
  porque `#pump()` de `AuthoritativeMovementClient` ejecutaba el bucle de forma
  síncrona con la cola vacía; su `finally` limpiaba `#running` antes de la
  asignación, dejando una promesa resuelta que bloqueaba para siempre los
  pasos siguientes (sin POST y con `movementPending` clavado). La limpieza
  pasa a la promesa ya asignada; además cada intención recuerda su época,
  `cancelTravel` vacía la cola y `NeighborhoodScene` limita a un paso en
  vuelo y publica `movementPending`. Regresiones nuevas en
  `movementClient.test.ts` (30 pruebas): bombeo con cola vacía seguido de una
  intención nueva y descarte de intenciones de una época anterior tras
  cancelar. El arnés E2E espera la cola vacía, empareja una tecla perpendicular
  segura con la preferida cuando el paso máximo cruzaría un edificio y valida
  cada petición real (200 o 422 documentado); no se aumentaron timeouts ni se
  quitaron aserciones.
- E2E real, run `52132050599` (HEAD `ea6f3a99`): **success en los cinco
  viewports**. Artefacto `e2e-browser-52132050599` inspeccionado: 60 archivos
  por viewport, 0 `failure.json`; en los cinco `interior-bodega-trace.json`
  muestra `app-oculta` con `before = after`, posición exterior idéntica antes
  de entrar, al salir, tras Economía y al volver al barrio, `interior=bodega`
  con atlas cargado al volver y acción del lugar activa al salir. En el mismo
  HEAD quedaron en `success`: CI `52132050499`, PostgreSQL 17/18
  `52132050521`, P1 `52132050510`, P2 `52132050522`, Economía `52132050487` y
  E2E `52132050599`. La siguiente fase (Android físico, backlog de assets,
  interiores modulares y UX-001 #138) está en `docs/art/NEXT_PHASE_PLAN.md`.
- Evidencia E2E de CI: artefacto `e2e-browser-51956244301` (5 viewports) con
  `interior-bodega.png`, `interior-bodega-trace.json` y el resto de capturas y
  trazas; no se copian a `docs/art/evidence/` las capturas locales.
- Verificación local de esta rama (HEAD `afbe23b3`): pruebas web 511/511 (61
  archivos), `npm test` completo, typecheck, lint, format, build,
  `design:check`, `validate.mjs` PASS (12 assets), `assets:test` 36/36,
  determinismo PASS (22 archivos), contenido 14/14, `territory:check`,
  `scenes:check`, `audit:deps` (0 vulnerabilidades), `review-sheets`,
  `visual-check` en 5 viewports y `performance-check` PASS con 8 recursos.
  El E2E con PostgreSQL/Chromium y los laboratorios PG17/18, P1, P2, economía
  y seguridad se verifican en la CI del HEAD de la PR; sus resultados se
  registran en la PR #141. No se probó en teléfono físico ni se midieron FPS
  reales.
- Rendimiento local (`performance-local.json`, Chromium headless): 8 recursos,
  173 767 B PNG + 46 027 B JSON (107 278 B + 7 855 B gzip); `apps/web/dist/`
  2 603 917 B (752 629 B gzip); carga normal 8/8 en 93,9 ms; 3G simulada en
  7 824,7 ms; al bloquear el PNG de props cargan 7/8 y el fallo se registra.
  Memoria JS medida 10 000 000 B (heap reportado por Chromium); no es una
  medición en dispositivo.
- Evidencia visual: `docs/art/evidence/review-*.png`, `gallery-*.png` y
  `performance-local.json` son locales (Chromium headless). Las capturas de
  la escena real (`game-*.png`) siguen siendo las del último E2E con backend;
  las capturas y trazas del E2E nuevo (`interior-bodega.png`,
  `interior-bodega-trace.json`) se publican como artefacto de CI y no se
  mezclan con la evidencia local.

## Aceptación visual del titular para V0.1 (2026-12-27)

- El titular `Lean031110` registró en el comentario
  [#8097483198](https://github.com/Lean031110/NEMESIS_Cuba/pull/122#issuecomment-8097483198)
  la aceptación visual provisional de los ocho atlas PNG para la primera versión
  jugable. El registro canónico es `tools/assets-gallery/owner-approvals.json`
  (asset, archivo, `sha256`, proveedor, procedencia, titular, fecha, alcance y
  referencia al comentario) y se sincroniza como `ownerVisualReview` en
  manifiesto y registro.
- La aceptación es independiente del estado legal y técnico: no cambia
  `status`, `licenseStatus`, `integrationStatus` ni `distributionReady`. Los 12
  recursos siguen en `draft`, `owner-review-required` y `distributionReady=false`;
  el gate de distribución sigue bloqueado. SVG históricos y placeholders quedan
  excluidos. El validador invalida la aceptación si cambia el hash, falta el
  archivo o cambia la procedencia.

## Correcciones de la revisión del 27/12 (FASE 2 de #141)

- **A. Exterior e interiores**: `AuthoritativeMovementClient` expone
  `pendingWork`, `hasPendingWork` y `processing`, y añade la barrera
  serializada `settleForInteriorEntry()`: espera el paso cardinal en vuelo, los
  destinos y las cancelaciones anteriores, descarta intenciones y destinos no
  enviados, cancela la ruta en el servidor y confirma con una lectura que no
  queda ruta activa. `NeighborhoodScene.cancelActiveRoute()` serializa las
  entradas concurrentes, sella destinos y pasos durante la entrada y libera el
  sello al terminar o fallar; `openInteriorAfterRouteCancel` siempre ejecuta y
  espera la barrera. Regresiones en `movementClient.test.ts` (paso en vuelo +
  destino en cola + rechazo; destino en vuelo; cancelaciones concurrentes;
  cancelación no confirmada), `NeighborhoodScene.test.ts` (serialización y
  sello) e `interiorSession.test.ts`.
- **B. Épocas**: el comando cardinal verifica `manualEpoch` antes de cada envío,
  incluidos los que esperan un reintento de transporte; un destino o una
  cancelación lo invalidan y no se envía después.
- **C. Recuperación**: `refresh()` (lectura de reconexión) reanuda el comando
  retenido con la misma clave, secuencia y versión; `#pumpDestination` limpia
  `#destinationRunning` igual que `#pump`, sin dejar promesas resueltas como "en
  vuelo". Regresión de desconexión/reconexión sin pasos duplicados.
- **D. Rutas interiores**: `isSafeInteriorSegment` en `interiorTemplates.ts`
  comprueba los samples caminables y que el segmento no cruza `exitTriggered`
  si el origen ya no estaba en el umbral; se usa en el vecino inicial, las
  aristas BFS y la validación final de toda la polilínea. Regresiones en
  `interiorTemplates.test.ts` (origen a 0,5 px del umbral en las cinco
  plantillas) e `InteriorScene.test.ts` (toque hacia dentro junto al umbral).
- **E. E2E**: `probeKey` registra un solo listener `keydown` y lo elimina en
  `finally` aunque el probe falle; sin timeouts nuevos ni aserciones relajadas.
- **F. Vehículos**: `docs/art/NEXT_PHASE_PLAN.md` distingue los 32 frames
  soportados del atlas de las 6 combinaciones reales del piloto
  (`almendron` este, `car-modern` oeste, `van` este, `motorcycle` oeste,
  `bicycle` este, `tricycle` oeste) y enumera los 26 frames sin consumidor.
- **G. Alfa PNG**: `ambientEffects.test.ts` valida la celda completa, la
  cuadrícula y los bytes disponibles del PNG, y exige alfa numérico, finito y
  mayor que cero; casos fuera de rango, frame negativo/no entero, PNG
  recortado, celda transparente y datos ausentes.
- Verificación local sobre este cambio: pruebas web 537/537 (61 archivos),
  `typecheck` web, ESLint, Prettier, build web, `design:check`, validador de
  assets PASS (12 assets) y `assets:test` 41/41; `node --check
  tools/e2e/run.mjs` OK. Los laboratorios PostgreSQL 17/18, P1, P2, economía,
  escaneo de secretos y E2E con Chromium se ejecutan en la CI del HEAD de la PR
  #141; su resultado se registra en la PR. No se afirma E2E local ni CI verde
  hasta verlo en el run de ese HEAD.

## Correcciones de la revisión sobre `2bf9c371` (28/12)

- **Orden cardinal desconocida en la barrera** (`6bc166d6`): una orden cardinal
  ya enviada cuyo resultado es desconocido (timeout, transporte fallido o época
  invalidada por la entrada) conserva dirección, clave, secuencia y versión en
  `#unresolvedCommand`; `settleForInteriorEntry()` la reenvía con esa misma
  identidad antes de entrar y devuelve `false` si no puede confirmar el
  resultado. Las intenciones que nunca se enviaron se siguen descartando.
  `pendingWork.commandUnresolved` y `hasPendingWork` la incluyen.
- **Dispose durante replays** (`6bc166d6`): la barrera comprueba `#disposed`
  inmediatamente después de esperar la respuesta del replay de cardinal, del
  replay de destino y de la cancelación en vuelo; `cancelTravel()` hace lo mismo
  tras su petición y `#accept()` no actualiza estado ni notifica si el cliente
  está destruido.
- Regresiones nuevas en `movementClient.test.ts`: orden cardinal en vuelo con
  respuesta perdida, timeout sin conectividad con reintento de la misma clave
  al reconectar, confirmación tardía recuperada una sola vez, `dispose()` con
  el replay bloqueado (sin estado ni eventos) y `dispose()` durante una
  cancelación en vuelo. La barrera conserva la identidad de toda escritura de
  destino ya enviada (aunque su intención se sustituya o cancele) y la resuelve
  con la misma clave antes de abrir un interior. Pruebas: `movementClient.test.ts`
  50/50 y 555/555 en `apps/web`; ESLint, Prettier, `design:check`, typecheck y
  build web PASS. La verificación completa (CI, PostgreSQL, P1/P2, Economía, E2E
  y artefacto) se registra sobre el HEAD de la PR #155.

## Integración de la fase 2 en `main` y cierre de SonarQube (29/12)

- **SonarQube** sobre la PR #155 (`0c834bea`): Quality Gate `FAILED` por
  `Reliability Rating on New Code = D` (1 bug crítico `typescript:S2871` en
  `apps/web/src/game/territory/ambientEffects.ts` y 2 code smells menores
  `javascript:S7773` en `tools/e2e/run.mjs`). Corregido en `a8b3b167` sin
  silenciar reglas ni excluir archivos: `sort()` con `localeCompare`, `NaN` →
  `Number.NaN`. SonarQube Cloud del PR #155 quedó en `OK`, Reliability A
  (`new_reliability_rating 1.0`, `new_bugs 0`, `new_code_smells 0`) y los 3
  issues `CLOSED / FIXED`.
- **Órdenes cardinales sin confirmar**: `#unresolvedCommand` (ranura única) se
  sustituyó por `#unresolvedCommands`; la barrera reenvía todas con su misma
  dirección, clave, secuencia y versión antes de abrir un interior. Prueba nueva
  de dos órdenes cardinales pendientes; la mutación a ranura única la hace
  fallar, igual que las mutaciones de destinos múltiples, guardas `#disposed` y
  guarda `resting`.
- **Verificación**: `2c8058d9` con 18 checks en `success` (Node 22, Chromium
  5 viewports, PG17/18, migraciones, P1/P2, Economía, contenedor, CodeQL y
  SonarCloud) y CodeRabbit `skipped`; 61 archivos / 559 pruebas web locales;
  ESLint, Prettier, `design:check` y build OK. Artefacto E2E
  `e2e-browser-52604797713`: 5 viewports, 265 PNG, 30 trazas, 0
  `failure.json`; posición exterior `(5500, 5700)` sin cambios antes de entrar,
  tras salir y al volver al barrio; `app-oculta` conserva `before == after`.
- **Integración**: squash `d1a0ccd5` en `main`; el árbol de `main` es igual al
  de `2c8058d9`. #141 cerrada con comentario que enlaza #155. Los tres
  seguimientos menores de revisión (fachadas por categoría de vivienda, huellas
  de decoraciones e inventario real de vehículos) pasan a las PR siguientes.

### E2E de `4671ef51`: liberación de teclas en el arnés

La E2E de `4671ef51` falló solo en `1366x768` en `ruta-obstaculo-preparacion (d)`: al soltar `s` y pulsar `d`, Phaser seguía considerando `s` pulsada y el personaje continuó hacia el sur hasta chocar (422). El resto de checks quedó en `success` y los otros cuatro viewports pasaron. `NeighborhoodScene` publica ahora `movementPressed` en el dataset del lienzo y el arnés espera a que quede vacío tras cada `keyup` antes de pulsar otra tecla (con reintento de `keyup` y fallo explícito si no se libera). No se relajó ninguna aserción ni se añadieron timeouts nuevos.

## Evolución posterior a #155: cierre técnico de #160–#163 y #159 (30/12)

Actualizado tras la autorización del propietario en #164 y la integración ejecutada el 31/12 UTC. `main` pasó de `d1a0ccd5` a `507aaee0d9bdcaedb58f2e7b3dbf38ffd5f81736` tras #173, #160, #161, #162 y #163, y después a `527fbcdad191463cc1e0eead8fe481486c756cfe` al fusionar #159 como última PR de la secuencia. #164 se cerró como sustituida conservando su rama. El gate de assets sigue cerrado y no hubo despliegues. La trazabilidad se conserva con una PR por fase. El orden, las reglas y el historial real están en [PHASE2_INTEGRATION_PROCEDURE.md](../operations/PHASE2_INTEGRATION_PROCEDURE.md).

- **#173 · estabilidad E2E y avisos de dependencias** (`fix/e2e-browser-stability`, `46f7b2cf208a3712c098555dd9d368365185039f`): PR previa necesaria porque la CI de #160 falló por dos causas reales (fallos E2E de `destino-toque` e `interior-bodega` y TTL de 60 ms en notificaciones) y por `npm audit`. Corrige el arnés E2E, añade `onDestinationRejected` en `movementClient`, hace determinista la prueba de TTL, actualiza el lockfile por `npm audit fix` y documenta en `docs/operations/E2E_BROWSER_STABILITY.md`. CI 19/19 `success`, `CLEAN`; fusionada por squash `3628b3cc7b595fe855de15d055ba23096dc483d3`.

- **#160 · fachadas por categoría de vivienda** (`feat/housing-category-profiles`, `06ac6aa01a18b4731ab93154859faec02f454063`): revisión independiente sin defectos. `housingCategory` se valida en `parseSceneConfig`, `validateSceneConfig`, el paquete de escenas y `scene-export`; solo elige el frame de fachada y no cambia `x/y/width/height`, colisión ni profundidad; si falta el frame hay fallback al arquetipo y, sin atlas, al dibujo geométrico. 19/19 checks en `success` (18 comprobaciones reales + CodeRabbit `SKIPPED`, no contabilizado como revisión), Quality Gate `OK`, `mergeable=CLEAN`. Actualizada con `main` `3628b3cc` (merge `d7a2c971e167a189bae0a85f4241edea2eaf9812`); CI 19/19 `success`, `CLEAN`; fusionada por squash `6b0f5ccf98c80c1baacd795e1f1c9f029d9642e8`.
- **#161 · huellas y anclajes de decoraciones** (`fix/decoration-footprints-anchors`, `fcd6f8664592e32faf1ae8326910c0c3fbde3b7a`): revisión independiente sin defectos. La prueba recalcula las 30 huellas desde el alfa real de `urban-props-v002.png` y `vehicles-v001.png` a `TILE_SCALE=2` y comprueba que el borde inferior de cada prop coincide con su pivote real; las 5 posiciones corregidas de `costa-sintetica` son válidas y `DECORATION_OUTSIDE_SCENE` rechaza cualquier sprite fuera de la escena. No cambian coordenadas lógicas del mundo ni geometría del servidor. 19/19 checks en `success` (18 + CodeRabbit `SKIPPED`), Quality Gate `OK`, `mergeable=CLEAN`; E2E en 5 ventanas. Actualizada con `main` `6b0f5ccf` (merge `1578be11c5becd597a2b9046d4f7cad6b0c3694c`); conflictos en `assetConsumers.test.ts`, `scene-content.test.mjs` y `playable-scenes.json` resueltos conservando ambos lados y regenerados con `npm run scenes:export`; CI 19/19 `success`, `CLEAN`; fusionada por squash `4891d0c62578049e62576c6aed6808128af8964d`.
- **#162 · inventario real de vehículos** (`docs/vehicle-inventory`, `bd4910cc94d63b8d5f921f6a93696d36a90aae2b`): revisión independiente sin defectos. La prueba recalcula 8 celdas consumidas y 24 sin consumidor y confirma píxel a píxel que las columnas 0/2 y 1/3 son idénticas: hay dos dibujos por modelo, no cuatro; la documentación lo dice así. Los coches siguen siendo decoración estática, sin conducción ni colisión simuladas. 19/19 checks en `success` (18 + CodeRabbit `SKIPPED`), Quality Gate `OK`, `mergeable=CLEAN`. Actualizada con `main` `4891d0c6` (merge `29375c142cacbadfca17312028ce0f93dbee270a`); conflicto de importaciones en `assetConsumers.test.ts` resuelto conservando ambos lados; CI 19/19 `success`, `CLEAN`; fusionada por squash `7e4ddd9a3555d18075461bd0fd29fbf6903a0628`.
- **#163 · sonda de rendimiento y preparación Android** (`perf/android-readiness`, `dc94f9dfe4e10af91a532c08c0db6b46768dc556`): incluye las tres correcciones de `5a325218` (heap real de `globalThis.performance.memory` con prueba sobre `performance` y `null` sin la API; ventana nueva al salir de un interior; timestamp regresivo sin tocar la referencia válida) y añade en `docs/operations/ANDROID_DEVICE_BENCHMARK.md` procesador, RAM y la lista exacta de evidencia pendiente. Ciclo de vida de `perfProbe`: sin listeners ni timers propios; un `recordFrame` por frame y heap/detalles una vez por segundo; búfer circular de 300 muestras; `GameView` retira `window.__NEMESIS_PERF__` al desmontar y destruye el canvas; no se presentan estimaciones como mediciones. CI de `dc94f9df`: 19/19 en `success` (18 comprobaciones reales + CodeRabbit `SKIPPED`), Quality Gate `OK`, `mergeStateStatus=CLEAN`, E2E de 5 ventanas `success`. Actualizada con `main` `7e4ddd9a` (merge `e8045c89ee82eede37e984e5d61c47d7c0a14011`), sin conflictos; CI 19/19 `success`, `CLEAN`; fusionada por squash `507aaee0d9bdcaedb58f2e7b3dbf38ffd5f81736`, que es el `main` vigente al cerrar #160–#163.
- **Integración conjunta en rama temporal (#164, `5d9586878b7dc9ed0a1005fc7c3d0ca0282c6e78`)**: `main` + #160–#163 actualizadas. Revisión independiente sin defectos nuevos; pruebas locales sobre el árbol: web 77/77 en los archivos de huellas, escenas, sonda e interiores (4 archivos), `world-content` 19/19, `scenes:check` OK, `assets:validate` OK y `npm run typecheck` OK tras `npm ci` limpio. CI de `5d958687`: 18/18 checks en `success`, `mergeStateStatus=CLEAN`, Quality Gate `OK` y CodeQL sin alertas; el primer intento de E2E falló de forma transitoria y el reintento del job terminó en `success` (run `52760396860`). La #164 sigue en borrador y no se fusiona.
- **Duplicidad local de Vite en `typecheck`**: no se reproduce con una instalación limpia. Con `npm ci` usando npm 10.9.2 y Node 24.22.1 queda un solo `node_modules/vite@7.3.8` (hoisted), compatible con `@vitejs/plugin-react@5.2.0` y `vitest@4.1.12`, y `npm run typecheck` termina en 0. El fallo local anterior venía de un `node_modules` contaminado, no del `package-lock.json`; no se cambió ninguna dependencia. Nota de entorno: npm 11.19.1 rechaza este `npm ci` porque el lockfile solo lista binarios opcionales de linux-x64 (`@esbuild`, `@rollup`); se usó npm 10 como la CI de Node 22 y no se modificó el lockfile.
- **Límites y pendientes**: #173, #160–#163 y #159 están fusionadas; #164 se cerró como sustituida sin borrar su rama. Al 2026-12-31 eran independientes #174, #175, #176, #178 y #179; todas quedaron integradas en `main` el 2027-01-01 UTC (véase la actualización al final del archivo). Assets en `draft`, `owner-review-required` y `distributionReady=false` (sin `true` en el manifiesto; registro 32 `draft` y 32 `distributionReady=false`), gate cerrado. No hay medición en Android físico: solo existe `docs/art/evidence/performance-local.json` (Chromium headless de escritorio/VM) y la evidencia pendiente de los dos teléfonos está listada en `ANDROID_DEVICE_BENCHMARK.md` (modelo, procesador, RAM, Android, Chrome, SHA, FPS, p50/p95/máximo, frames lentos, heap, carga inicial, 10 ciclos de interior y estabilidad). No se fijan umbrales hasta medir. Los vehículos siguen sin colisión ni conducción.


## Actualización 2027-01-01 — consolidación de `main` e integraciones #174–#178

- `main` vigente: `954195422377d3efcc448787976133aa32daec0b`. Orden real de integración tras `21c22697` (#179): #174 squash `bbbbcb440c40a44ce4df1d15738c19b1fdd64075`, #175 squash `1c651d49c7668750a96a8fda77b25a4ab53663f1`, #176 squash `87a438b86c29334292cf30447e65d65a16ff8996` y #178 squash `954195422377d3efcc448787976133aa32daec0b`.
- Cada PR se actualizó con el `main` real mediante merge no destructivo y se fusionó solo con su CI completa (18 checks `success` + CodeRabbit `SKIPPED`) sobre el SHA validado: #174 `2242aa4bfdbe34e25106170fddf35e0167458258`, #175 `0adc6ce5a48785eb221edbc02baa62aadcb16850`, #176 `50f8b63f5c90a9a8aa380b748036f0fe6345a0ca`, #178 `1c5ef0949d9f5e4d17a3c0adee860493c7359276`.
- Seguridad y dependencias: `npm audit` (todos los niveles) da 0 vulnerabilidades con el lockfile vigente; `ws` está en 8.23.4 y `minimatch` en 11.0.31 (árbol typescript-eslint). Las PR de Dependabot #169 (`ws`) y #165 (`minimatch`) están cerradas sin fusionar porque el arreglo ya está en `main`. `npm ci` limpio funciona con npm 11.19.1 y Node 24.22.1 tras #174.
- CI/E2E de `main` en `21c22697` y en los SHA integrados: `Node 22`, `Chromium headless · 5 viewports` (5 ventanas), PostgreSQL 17/18, P1/P2, economía, migraciones, contenedor, secretos, SonarCloud y CodeQL en `success`. El workflow de staging `Desplegar staging — Worker y assets` (run `53049444764`) falla en el paso `distribution-gate.mjs` (exit 1) con el gate de assets cerrado; no despliega nada.
- Assets: el gate sigue **BLOQUEADO**; ningún recurso `approved`. La auditoría #175 verificó que los 12 SHA-256 de la autorización del titular de #170 (PR abierta) coinciden con los archivos reales; la autorización no abre el gate ni cubre placeholders ni recursos nuevos. #149 y #172 siguen abiertas. **Corrección 2027-01-02:** #172 se fusionó el 2027-01-01 y el gate pasa con 8 recursos runtime aprobados; este párrafo describe el corte del 2027-01-01 y queda superado.
- Android: PR #118 (`feature/android-apk-shell`) actualizada con `main`; el workflow `Android APK` (run `53066439488`) compila la APK de depuración, pasa pruebas unitarias, `lintDebug` y 6/6 pruebas instrumentadas en emulador API 34, y publica el artefacto `nemesis-cuba-debug-apk` con `NemesisCuba-debug.apk`, `SHA256SUMS.txt` y `BUILD_INFO.txt` (versión 0.1.0, versionCode 1, minSdk 26, targetSdk 35). Es una APK de depuración, no una versión de producción. La medición en dos teléfonos físicos sigue pendiente.
- Vehículos: #178 es solo propuesta de arquitectura; no se implementa V1 hasta su aceptación. El servidor sigue siendo la autoridad.
- Servicios (GET de solo lectura, 2027-01-01): Worker `nemesis-cuba-edge` `/health` 200, `/ready` 200 (32/32 migraciones, kernel READY), `/public/status` 200, `/auth/session` 401, `/release.json` devuelve HTML del SPA (marcador no publicado); Render `/ready` 200 y `/health/live` 200; `/release.json` y `/public/status` directos responden 403 (solo borde). No se desplegó ni sincronizó Render ni se tocó Neon o Cloudflare.

## Actualización 2027-01-01 (auditoría) — base `main` `474e615a` al inicio de esa sesión (histórico; vigente en §0.9 de la auditoría)

Auditoría completa en [AUDIT_2027-01-01.md](../audit/AUDIT_2027-01-01.md).
Base verificada con la API y `ls-remote`: `main` =
`474e615aafa717e6d79fb95231cf7f6de7886f2a` (#180). No se fusionó, desplegó ni
sincronizó nada; no se escribió en Render, Neon ni Cloudflare.

- **Despliegue de staging (#177, #182, #183):** cada push a `main` sigue
  terminando en `failure` en el gate de derechos de assets (runs `53150260841`
  y anteriores). La corrección está en #172 (assets) y #181 (CI), **ninguna
  fusionada**. En el head de #181 (`c9221556`) el despliegue pasa a ser
  **manual**, solo `workflow_dispatch` desde `main`, por `Lean031110` y con
  `confirm_deploy=true`: si se fusiona así, `staging` deja de actualizarse solo.
  Decisión pendiente del titular, con las dos variantes documentadas.
- **Etiqueta de migraciones:** el check dice `0001 → 0032` y coincide con
  `0032_continuous_world_clock.sql`. #143 añade `0033`, así que el orden de
  fusión es #172 → #181 → #143 **actualizando la etiqueta a 0033 en el mismo
  cambio**; la guarda de `tools/ci/workflow-consistency.test.mjs` lo exige
  (comprobado con una prueba negativa).
- **Economía CUP/NEM (auditada con PostgreSQL 17 real):** 46/46 en
  `tools/economy-core`, 17/17 en `tools/ledger-hardening`, 39/39 unitarias. Sin
  doble gasto, sin emisión por rutas no autorizadas, CADECA unidireccional con
  tasa versionada y auditable, diarios inmutables y conservación de saldos. No
  existe moneda de gemas/diamantes en el código.
- **Reloj y simulación:** 19/19 en `tools/p1-foundation` (reloj 1:1, reinicio,
  dos workers, sin deriva), 65/65 en `tools/game-core` (la siesta no congela el
  reloj), 16/16 en `tools/npc-lab` (recuperación de lease, dead-letter,
  aislamiento por mundo). Ninguna dependencia de LLM en ningún paquete.
- **Geografía (#143):** 73/73 pruebas del paquete, `generate --check` sin
  deriva con **168/168** municipios y manifiesto `f64cfa7c944e1df4`. Jugable
  con contenido autoral solo el municipio `2301` (Playa, barrio piloto); el
  resto es mundo procedural generado y validado, no cartografía oficial.
- **Assets (#172):** la autorización del titular es real (comentarios
  `8236350541` y `8236571736` de #122, verificados por API). Los 8 packs de
  ejecución tienen hash correcto, `rights-cleared`, integrados y aprobados; el
  gate falla con 6 bloqueos si se degrada uno. Sigue **sin** aprobación visual
  ni autorización de publicación: el gate verde no autoriza publicar.
- **Android (#118):** APK debug (`versionCode 1`, `minSdk 26`, `targetSdk 35`),
  sin `signingConfigs`. Bloqueante nuevo: las cookies `__Host-` + `Secure` no
  se almacenan sobre HTTP, así que login y WebSocket autenticado exigen un
  origen HTTPS (procedimiento en `ANDROID_DEVICE_BENCHMARK.md` §7). No hay
  mediciones físicas.
- **PR duplicadas:** #170 queda sustituida por #172 (mismo archivo y mismo
  propósito); #149 choca con #172 en el registro canónico; #144 tiene
  conflictos; #151 (arreglo de #153) sigue abierta y en draft.
