# Cuarta pasada territorial — preparación para `main`

> **HISTORICAL_SNAPSHOT — EVIDENCIA FECHADA.** Las ramas, SHA, PR, cobertura, capturas y pruebas descritas corresponden al corte de este informe. No son el estado actual ni instrucciones de integración activas. Consulta [CURRENT_STATUS](CURRENT_STATUS.md) y `docs/DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md` antes de actuar.


## 0. Estado de integración verificado (2026-12-11, tras fusionar #39)

- `main` pasó de `71e9eaeb981a7027ad5f6744954c4d604479e075` a
  `d93bb5a0e27cca015977f7b5478de839dc830225` (merge de la PR #39).
- PR #39: **fusionada** con SHA esperado `0b24db6e150cd3dafd48b9dc5fa24427d546edfa`
  y 12/12 checks en verde sobre `main` `71e9eae`.
- PR #38: **cerrada como fusionada** por GitHub (`516330d`, 13:27:48Z); sus 20
  commits ya están en `main` a través de #39.
- PR #44: **no fusionada**. No se puede actualizar sin resolver antes un
  conflicto funcional descrito en §0.1.
- PR #43, #40, #41, #42: sin cambios; siguen pendientes y ninguna se fusionó.
- Este informe y el plan de migraciones se corrigieron en una rama de trabajo
  local; no se publicaron ni se fusionaron.

### 0.1 Bloqueo de #44: dos superficies de juego incompatibles

#39 y #44 parten de `main` `71e9eae` y reescriben el mismo producto por caminos
distintos:

- #39 monta la experiencia jugable completa en `PhoneShell`
  (`apps/web/src/phone/PhoneShell.tsx`, 498 líneas) con chat de dos jugadores,
  avisos, inventario, misiones, economía, social y mundo, y un `GameView` con
  `NeighborhoodScene`, NPC, reloj, vida y saciedad.
- #44 sustituye ese shell por un portal con router (`/`, `/mundo`, `/admin`,
  `/crear-personaje`, `/juego`), `GameSurface` + `GameView` propio con
  apariencia y `PlayerStatusPanel`, y no contiene `apps/web/src/phone` ni
  `apps/web/src/notifications`.

La fusión de `main` `d93bb5a` en #44 produce 14 archivos en conflicto y obliga a
decidir cuál es la superficie jugable canónica. Las dos opciones conservan
alguna funcionalidad y ninguna es una elección mecánica:

1. `PhoneShell` (experiencia de #39) dentro del portal de #44, con apariencia
   añadida, y adaptar el E2E de #44.
2. `GameSurface` de #44 como mundo canónico y el teléfono como pantalla aparte,
   conservando `PhoneShell` en una ruta propia.

No se eligió ninguna: exige una decisión de producto y una ejecución del E2E que
no se puede validar en este entorno (sin Chromium ni PostgreSQL locales).
Forzar la fusión habría perdido funcionalidad o habría declarado verificado lo
que no se comprobó.

Esta pasada documenta el estado real; no afirma ninguna integración posterior a
#39.

**Fecha:** 2026-12-11
**Rama:** `feature/national-territory-frontend`
**PR:** #43 (Draft), base `feature/notification-system-completion` (PR #39)
**HEAD inicial de la pasada:** `b56466914ad83a419171766b96f908890a2882d9`
**`main` verificado por API:** `71e9eaeb981a7027ad5f6744954c4d604479e075`
**HEAD publicado de #43:** `23c64731c537e2d1c41dce4d4c1f8b7b5a597e61`
**Último commit funcional:** `a809fab`
**Último commit documental:** `23c6473`

No se fusionó ninguna PR. No se modificaron `main`, #39, #40, #41, #42 ni #44.
No se cambió la base de #43 ni se salió de Draft.

## 1. Qué está implementado

- Onboarding de origen obligatorio con manejo de conflicto por **código de
  error** (`origin_already_set`), no por texto traducido.
- Origen inmutable con `UPDATE … WHERE origin_territory_id IS NULL`, idempotencia,
  409 y FK contra los 16 territorios autorizados.
- Separación de contratos: `OriginTerritoryId` (16, procedencia) y
  `ContentTerritoryId` (183 administrativos, contenido). La lista de contenido se
  genera desde el catálogo validado, no se escribe a mano.
- Verificación del sobre `nemesis.playable-scenes/1`: formato, versión mayor,
  SHA-256 recalculado sobre el contenido, ids únicos y validación semántica.
- Cinco perfiles residenciales con prefab, huella y plantilla de interior
  tipados; el dibujo sigue siendo placeholder `draft`.
- Registro de activos integrado en la publicación: Escena → Arquetipo → Prefab →
  Asset → Licencia → Estado. Faltantes, duplicados, licencias incompletas,
  aprobados sin archivo/hash y placeholders aprobados bloquean el paquete.
- Cobertura evolutiva: registrado, origen, en desarrollo, sintético, en revisión,
  publicado, verificado, retirado. Se deriva del catálogo y del paquete; admite
  `--as-of`.
- Paridad automática entre el catálogo canónico y el de #44 (184 ids, hash).

## 2. Qué está probado

En el HEAD de esta pasada (detalle en §7):

- `npm run test:territory-content`: **16/16** (incluye prueba de deriva del
  generador de ids territoriales).
- `npm run test -w @nemesis/web`: **161/161** (17 archivos).
- `npm run typecheck`: exit 0.
- `npm run scenes:check`, `npm run territory:check`: sin deriva.
- `npm run territory:parity --against` el catálogo de #44: **184 = 184, 0
  faltantes, 0 sobrantes, hash coincide**.
- Concurrencia real de origen: prueba PostgreSQL existente en `tools/auth-lab`
  (dos escrituras simultáneas: una 200, una 409).
- E2E de dos contextos de navegador con orígenes distintos: añadido a
  `tools/e2e/run.mjs`. **PASS en GitHub sobre `23c6473`** (Chromium headless,
  tres viewports). **No se ejecutó localmente**: Chromium no arranca en esta VM
  (§5).
- El texto de la aserción de canvas se corrigió para que describa lo que mide:
  un solo elemento `canvas` en el DOM dentro de `.game-canvas`. No afirma el
  número de objetos `Phaser.Game` internos.

## 3. Qué está verificado visualmente

Nada nuevo en esta pasada. Se conservan las capturas de la tercera pasada
(`artifacts/territory-pass3/{national,province,special}-{360x640,768x1024,1280x720}.png`)
como evidencia de esas vistas, pero **no se revisó la interfaz nueva de conflicto
en un navegador real** en esta sesión. No se declara verificada.

## 4. Qué depende de #39

- Base de la PR #43 y de su cadena de migraciones `0018`–`0022`.
- El onboarding y la sesión comparten `AuthPanel`/`App.tsx`; cualquier cambio de
  #39 en esos archivos exige repetir el E2E de #43.
- #39 sigue abierta; #43 no se promociona mientras su base no sea compatible con
  `main`.

## 5. Qué depende de #44 y qué está bloqueado

- **Sistema de diseño y router de #44.** Los scripts `design:check` y
  `test:design-system` existen en `main` y en la rama de #44, pero **no en esta
  rama de #43**. La comprobación de diseño de #43 queda pendiente hasta que #44
  se integre y aporte esos comandos sobre la base resultante. No se inventó un
  sustituto.
- **Onboarding único.** #44 propone nombre visible, apariencia, territorio
  compuesto y confirmación. La decisión de esta pasada: el origen se guarda solo
  por el contrato autoritativo de 16 ids; si el producto quiere además un
  municipio de procedencia, será un campo distinto y requerirá decisión del
  propietario. No se implementó un segundo significado de «origen».
- **E2E local bloqueado:** Chromium no arranca en esta VM (faltan
  `libglib-2.0.so.0` y `libnss3.so`; no hay `sudo`). CI sí lo ejecuta.
- **Geometría administrativa:** bloqueada por falta de fuente autorizada. El
  explorador sigue sin polígonos.
- **VIS-001:** parcial. Cinco perfiles resuelven contrato, pero el arte es
  placeholder `draft`; no hay fachada final aprobada.

## 6. Qué queda expresamente fuera de esta fase

- Fusionar #39, #40, #41, #42, #43 o #44.
- Renumerar migraciones de otras ramas o cambiar la base de #43.
- Implementar el onboarding visual de #44 o fusionar dos flujos de personaje.
- Arte final de fachadas, interiores definitivos, audio o geometría oficial.
- Pruebas FPS en Android y benchmark de motor.
- Marcar la escena piloto como verificada.

## 7. Resultados de aceptación de esta pasada

| # | Comprobación | Resultado |
| --- | --- | --- |
| 1 | `npm ci` | Ejecutado al iniciar la sesión (dependencias ya presentes) |
| 2 | Pruebas de workspaces | Web **161/161**; contenido **16/16**; typecheck 0 |
| 3 | Contenido territorial | 4 escenas, 3 plantillas, sin deriva |
| 4 | `territory:check` | OK (184 registros, 183 ids de contenido) |
| 5 | `scenes:check` | OK |
| 6 | Validación de activos | 20 activos `draft`, 0 bloqueos |
| 7 | Cobertura reproducible | 184 registrados, 16 origen, 1 en desarrollo, 1 en revisión, 0 verificados |
| 8 | PostgreSQL 17 | **18/18** identidad/autorización local; CI de GitHub verde sobre `23c6473` |
| 9 | PostgreSQL 18 | No ejecutado en esta VM; **PASS en GitHub** sobre `23c6473` |
| 10 | Identidad/autorización | **18/18** |
| 11 | Concurrencia | Prueba real en `auth-lab` incluida en 18/18; E2E de dos contextos añadido |
| 12 | Migraciones base nueva | **OK** `0016` → `0024` |
| 13 | Actualización desde esquema anterior | **OK** desde `0021`, datos preservados |
| 14 | TypeScript | **exit 0** |
| 15 | ESLint | **exit 0** |
| 16 | Formato | **exit 0** (`format:check`); archivos nuevos formateados con Prettier |
| 17 | Design check | **No existe el comando** en esta base; bloqueado por #44 |
| 18 | Build | **exit 0** |
| 19 | E2E Chromium | **No ejecutado localmente** (`sudo` bloqueado). **PASS en GitHub** sobre `23c6473`, tres viewports |
| 20 | E2E onboarding/dos jugadores | **PASS en GitHub** sobre `23c6473`; no ejecutado localmente |
| 21 | Escaneo de secretos | **exit 0** |

### 7.1 Nota sobre el formato

`npm run format:check` informa "sin archivos que comprobar frente a HEAD~1"
cuando los cambios aún no están en un commit. Por eso los archivos nuevos y
modificados se pasaron por `prettier --write` antes de la comprobación. El
resultado de `format:check` es 0.

## 8. Errores encontrados y corregidos

1. `OriginOnboarding` comparaba `errorLabel()` con un texto traducido; el estado
   `conflict` era inalcanzable. Ahora comprueba `ApiError.code`.
2. El conflicto no consultaba el origen real ni lo mostraba. Ahora hace `GET`,
   muestra el nombre guardado y solo permite continuar con ese valor.
3. `scene.ts` usaba `OriginTerritoryId` para el territorio de contenido. Ahora
   usa `ContentTerritoryId` y acepta municipios reales del catálogo.
4. El cliente no verificaba el hash del paquete; solo validaba cada escena. Ahora
   rechaza formato, versión o SHA-256 incorrectos y JSON manipulado.
5. Los prefabs `prefab-vivienda-*` no existían en el registro. Ahora los cinco
   perfiles resuelven prefab, huella y plantilla; los activos están registrados
   como `draft`.
6. El registro de activos no participaba en la publicación. Ahora la cadena
   escena→arquetipo→prefab→asset bloquea el paquete.
7. La cobertura dependía de banderas manuales `published=false`/`verified=false`.
   Ahora deriva estados del contenido y admite fecha configurable.
8. La licencia del registro podía leerse como permiso a terceros. Se aclaró que
   los valores describen el permiso interno del titular; la distribución sigue
   pendiente en `LICENSE`/`NOTICE.md`.

## 9. Archivos nuevos y modificados

Nuevos:

- `packages/domain/src/territory-content.ts`
- `packages/domain/src/territory-catalog.generated.ts`
- `packages/domain/src/scene-bundle.ts`
- `packages/domain/src/content-prefabs.ts`
- `apps/web/src/territory/OriginOnboarding.test.tsx`
- `tools/world-content/src/territory-ids-gen.mjs`
- `tools/territory-parity/check.mjs`
- `docs/audit/MIGRATION_SEQUENCE_AND_INTEGRATION_PLAN.md`
- `docs/audit/TERRITORY_SOURCE_OF_TRUTH.md`
- `docs/status/91_NATIONAL_TERRITORY_FINAL_READINESS.md`

Modificados (principales): `packages/domain/src/{scene,housing-visual,index}.ts`,
`apps/web/src/territory/OriginOnboarding.tsx`,
`apps/web/src/game/territory/{playableScenes,prefabs}.ts`,
`tools/world-content/src/{scene-export,coverage-report}.mjs`,
`tools/world-content/tests/scene-content.test.mjs`,
`tools/world-content/content/{assets/registry.json,playable-scenes/scenes.json}`,
`apps/web/src/game/territory/data/playable-scenes.json`, `tools/e2e/run.mjs`,
`package.json`, `docs/status/89_NATIONAL_COVERAGE_REPORT.md`.

## 10. Matriz de migraciones

Ver `docs/audit/MIGRATION_SEQUENCE_AND_INTEGRATION_PLAN.md`. Resumen: integrar
#39 (0018–0022), después #44 (0018→0023), #43 (0023–0024→0024–0025), #40
metabolismo (0026–0028), #41 mission windows (0029), #42 (0030).

## 11. Plan de integración de #43 con #39 y #44

1. Integrar #39 en `main` con su CI PostgreSQL 17/18 y E2E.
2. Rebase/merge no destructivo de #39 en #44; renombrar `0018_public_portal` a
   `0023_public_portal`, adaptar diseño y router, ejecutar `design:check` y E2E.
3. En #43: merge no destructivo de la base actualizada; renombrar sus migraciones
   a `0024`/`0025`; adaptar `App.tsx` al router y a los tokens de #44 sin
   restaurar componentes antiguos; repetir typecheck, lint, build, migraciones y
   E2E.
4. Cambiar la base de #43 a la rama integrada y solo entonces evaluar Draft →
   Ready for review. No fusionar #43 en esta pasada.
5. Repetir la validación sobre la base resultante: un CI verde anterior no se
   hereda.

## 12. Requisitos bloqueados

- `design:check` / `test:design-system`: no existen en esta base.
- #42 confirmada como `feature/phase-6-npc-ai` (`0023_npc_phase6.sql`).
- Aprobación del orden de integración y de la renumeración por el propietario.
- Fuente autorizada de geometría administrativa.
- Arte final VIS-001.
- Criterio visual reproducible de la escena piloto con sesión.

## 13. Commits y SHA

- `89e6e42` — conflicto de origen por código, prueba de componente y E2E de dos
  contextos.
- `7e99122` — contratos de contenido separados, verificación del sobre, perfiles
  de vivienda y cadena de activos.
- `76fde5f` — cobertura, paridad territorial, matriz de migraciones e informes
  (validación anterior).
- `96abd9d` — generador de ids reproducible, prueba de deriva, corrección de
  matriz #40/#41, documentación de `main`/`design:check`/inmutabilidad.
- `f176dce` — registro del SHA de la continuación en el informe.
- `e5aa218` — `ContentTerritoryId` derivado de los ids generados y corrección
  de la matriz/SHA.
- `a809fab` — corrección del ciclo de vida de Phaser (canvas duplicado) y
  comprobación de instancia única en E2E.

**Último commit funcional:** `a809fab` (corrección E2E + tipos territoriales).
**Último commit documental:** `23c6473`.
**HEAD publicado de la rama:** `23c64731c537e2d1c41dce4d4c1f8b7b5a597e61`.
`76fde5f` corresponde a una validación anterior y no es el último código
validado tras incorporar el generador reproducible y su prueba.
Rama publicada en `origin/feature/national-territory-frontend`; PR #43 sigue en
Draft y con la base intacta.

## 14. Verificación en GitHub del HEAD publicado

El 2026-12-11 se consultó la API de GitHub (solo lectura) sobre `23c6473`. Los
doce checks del commit están en `success`:

- Escaneo de secretos.
- Node 22 — formato, diseño, lint, tipos, pruebas y build.
- Chromium headless · 3 viewports.
- Laboratorio PG17 y PG18.
- Laboratorio P1 · PostgreSQL 17 y 18.
- Laboratorio P2 · PostgreSQL 17 y 18.
- Economía PG17 y PG18.
- Imagen de contenedor y Compose.

El E2E ya no reproduce el canvas duplicado. Esto es una prueba de GitHub, no de
esta VM.

## 15. Estado de la cadena y bloqueo

- #39 está reconciliada con `main`: su rama contiene `main` (merge `9a421e1`),
  su base es `main` (`71e9eae`), es mergeable y tiene 12/12 checks verdes. El
  bloqueo de base descrito en el encargo ya no existe.
- #44 tiene **dos** migraciones propias (`0018_public_portal`,
  `0019_admin_presence_editorial`), no una. Eso desplaza la matriz final a
  `0018`–`0031` o exige una decisión del propietario. Ver
  `MIGRATION_SEQUENCE_AND_INTEGRATION_PLAN.md` §3.
- #40 y #42 siguen colgando de commits antiguos de #39.
- #38 está contenida en #39; #37 no está contenida en ninguna rama integrada.
- **No hay escritura en GitHub desde este entorno**: no hay `gh` ni token, y
  `git push` falla por falta de credenciales. La única escritura disponible
  (`cloud_git push`) apunta a `main` y violaría la protección de ramas. Por eso
  las fusiones no se ejecutaron y la descripción de #43 no se actualizó.

## 16. Veredicto

**VALIDADO EN GITHUB, NO INTEGRADO.**

El código territorial está probado sobre `23c6473` con CI verde. No se fusionó
porque este entorno no puede escribir en GitHub y porque la matriz de
migraciones cambió al aparecer la segunda migración de #44. No se declara
VIS-001 completo, ni geometría disponible, ni escena piloto verificada.
