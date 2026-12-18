# Tercera pasada territorial — consolidación, contenido y escenas

> **HISTORICAL_SNAPSHOT — EVIDENCIA FECHADA.** Las ramas, SHA, PR, cobertura, capturas y pruebas descritas corresponden al corte de este informe. No son el estado actual ni instrucciones de integración activas. Consulta [CURRENT_STATUS](CURRENT_STATUS.md) y `docs/DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md` antes de actuar.


**Fecha:** 2026-12-10
**Rama:** `feature/national-territory-frontend`
**PR:** #43 (Draft), base `feature/notification-system-completion` (PR #39)
**HEAD inicial:** `4a4bf8ce94f2d2bc35e21d679b242b8d8ee790ed`

No se fusionó ninguna PR. No se modificaron `main`, la PR #39 ni la PR #37. La
PR #43 sigue en Draft.

## 1. Estado inicial de la rama

- Los cuatro commits publicados de la segunda pasada seguían presentes:
  `79d5797`, `0c4bc27`, `71ca1f5`, `4a4bf8c`.
- La rama local del chat apuntaba al mismo HEAD que la rama territorial.
- La PR #37 ya estaba incorporada; no se integró otra vez.
- Dependencias ausentes en la VM: se instalaron desde el lockfile
  (`npm ci`) y el PostgreSQL embebido del laboratorio.

## 2. Problemas detectados

1. La comprobación de `origin_territory_id` en `0023` era una expresión regular:
   aceptaba ids de municipios subordinados si se escribía directo en PostgreSQL.
2. `setCharacterOrigin` sobrescribía cualquier valor: el origen podía cambiarse
   en silencio, incluso con dos solicitudes simultáneas.
3. Los contratos del cliente usaban `string` genérico para el id de origen.
4. El validador de escenas comprobaba la caja principal del edificio, no su
   techo, sombra, acera ni etiqueta; el muelle no validaba su altura dibujada y
   las etiquetas de interacción podían salirse.
5. No había frontera de parsing para datos `unknown`.
6. El piloto asociaba edificios por geometría, no por identificador estable.
7. El selector de origen vivía escondido en «País» y no formaba parte de la
   creación del personaje.
8. La escena piloto se construía con código TypeScript, no con el registro de
   contenido.

## 3. Soluciones aplicadas

### Integridad e inmutabilidad del origen (A1, A2)

- Migración aditiva `0024`: tabla `origin_territory_reference` con los 16 ids
  autorizados y clave foránea desde `character.origin_territory_id`. Se elimina
  la comprobación por expresión regular.
- PostgreSQL rechaza un municipio subordinado, un id inexistente o un valor
  malformado aunque la escritura no pase por la API.
- El `UPDATE` incluye `origin_territory_id IS NULL`. Repetir la misma selección
  es idempotente; un valor distinto devuelve `409 origin_already_set`. Dos
  solicitudes simultáneas no pueden escribir dos valores.
- El cambio excepcional queda reservado a un procedimiento administrativo
  auditado fuera de la ruta del jugador. No se implementa ese procedimiento.
- No existe un límite de 20 modificaciones por hora; la documentación anterior
  no debe afirmarlo.

### Tipos y onboarding (A3, B)

- `OriginTerritoryId` se usa en `authApi.ts`, `originApi.ts`,
  `OriginTerritorySelector.tsx`, `CharacterSummary`, `CharacterOrigin` y la API.
- `OriginOnboarding` aparece después de verificar la cuenta y antes del mundo.
  Sin origen no se monta `PhoneShell`. Muestra carga, error, reintento, conflicto
  y éxito; conserva la selección al fallar.
- El selector de «País» pasa a ser una ficha de consulta sin botón de cambio.
- Un personaje antiguo con `originTerritoryId = null` recibe el mismo paso y
  conserva cuenta, identidad, inventario y posición.

### Escenas y contenido (A4, A5, C, D, E)

- El modelo y el validador viven en `packages/domain/src/scene.ts`. El cliente
  solo reexporta; no hay copia de reglas.
- Huellas compartidas: edificio (techo, sombra, acera), etiqueta del edificio,
  parque, decoraciones, muelle, marcador y etiqueta de interacción. La etiqueta
  se desplaza con una caja común y recorte explícito.
- `parseSceneConfig(unknown)` detecta JSON incompleto o malformado. El
  renderizador recibe `unknown`, parsea, valida y solo entonces dibuja.
- Los obstáculos del dominio tienen `visualId`. El contenido del piloto se
  asocia por id y se contrasta con la geometría autoritativa.
- Pipeline: fuente autorada → validación compartida → referencias → paquete
  `nemesis.playable-scenes/1` → hash → detección de deriva.
- Tres escenas nuevas desde el registro: comercial (`urban-base`), costera
  sintética (`coastal-base`) e interior (`interior-base`). No se asignan a
  municipios reales.
- 15 arquetipos visuales y cinco perfiles de vivienda VIS-001. Tener prefab no
  da funcionalidad; las fachadas siguen sin arte aprobado.
- Registro de activos con autor, procedencia, licencia, permisos, archivo,
  SHA-256 y estado. Todo el arte actual es placeholder `draft`.

## 4. Archivos nuevos y modificados

Nuevos:

- `db/migrations/0024_origin_territory_reference.sql`
- `packages/domain/src/scene.ts`
- `packages/domain/src/housing-visual.ts`
- `apps/web/src/territory/OriginOnboarding.tsx`
- `apps/web/src/game/territory/playableScenes.ts`
- `apps/web/src/game/territory/data/playable-scenes.json`
- `tools/world-content/content/playable-scenes/scenes.json`
- `tools/world-content/content/assets/registry.json`
- `tools/world-content/src/scene-export.mjs`
- `tools/world-content/src/assets.mjs`
- `tools/world-content/src/coverage-report.mjs`
- `tools/world-content/tests/scene-content.test.mjs`
- `docs/status/89_NATIONAL_COVERAGE_REPORT.md`
- `docs/status/90_NATIONAL_TERRITORY_PASS3.md` (este informe)

Modificados (principales):

- `services/api/src/auth.ts`, `packages/domain/src/neighborhood.ts`,
  `packages/domain/src/movement.ts`, `packages/domain/src/index.ts`
- `apps/web/src/App.tsx`, `auth/authApi.ts`, `api/client.ts`,
  `territory/OriginTerritorySelector.tsx`, `territory/TerritoryExplorer.tsx`,
  `territory/originApi.ts`, `territory/territory.css`
- `apps/web/src/game/territory/sceneModel.ts` (reexportación),
  `drawTerritoryScene.ts`, `prefabs.ts`, `pilotScene.ts`,
  `sceneModel.test.ts`, `territory/TerritoryExplorer.test.tsx`
- `tools/e2e/run.mjs`, `tools/auth-lab/run.mjs`, `tools/migrations/run.mjs`
- `package.json`, `.github/workflows/ci.yml`
- `docs/architecture/FRONTEND_CONTRACT.md`, `docs/world-content/CLIENT_INTEGRATION.md`,
  `docs/implementation/52_REQUIREMENT_TRACEABILITY_MATRIX.md`,
  `docs/status/CURRENT_STATUS.md`, documentos 05, 21, 24, 30 y 48.

## 5. Contratos y decisiones añadidos

- Lista cerrada de origen con FK; la tabla es de autorización, no el catálogo
  administrativo.
- `PUT /auth/character/origin`: `200` al establecer o repetir, `400` para id no
  autorizado, `403` sin CSRF, `409 origin_already_set` al cambiar.
- `OriginTerritoryId` como tipo compartido del origen.
- Onboarding obligatorio antes del mundo.
- Paquete `nemesis.playable-scenes/1` con `contentVersion` y `contentHash`.
- Una escena sintética no puede declarar un territorio real, salvo el piloto
  documentado.
- El contenido jugable y el catálogo administrativo son fuentes separadas.
- VIS-001 sigue parcial: perfiles visuales sin arte aprobado.

## 6. Commits y SHA final

- `e4d15d6` — `feat(territory): close origin integrity and load scenes from content`.
  Contiene el código, las migraciones, las pruebas, el contenido exportado y la
  documentación.
- `e81e44f` — `docs(territory): record pass-three commit`. Cierre documental de
  la primera entrega de esta pasada.
- `058be72` — el E2E de dos jugadores completa ahora el onboarding de origen
  obligatorio antes de esperar la sesión.
- `12b86f8` — el E2E principal simula un `503` en el primer guardado del origen,
  comprueba que la selección se conserva y que el reintento funciona.
- `8c3c97f` — el E2E de dos jugadores selecciona explícitamente el hilo privado
  y espera a que el campo esté editable antes de escribir.

**SHA de código validado:** `8c3c97f8b122ef12a0a1854b3b4a4afe5645ab46`. El commit documental posterior solo actualiza este informe.

## 7. Pruebas y resultados exactos

| Prueba | Comando | Resultado |
| --- | --- | --- |
| Pruebas web | `npm test -w @nemesis/web` | **158/158**, 16 archivos |
| Contenido y escenas | `npm run test:territory-content` | **7/7** |
| Migraciones con PostgreSQL 17 real | `npm run test:migrations` | **OK** 0016 → 0024; 16 ids; NULL preservado; rechazos por FK |
| Identidad con PostgreSQL real | `npm run test:auth` | **18/18** (incluye origen idempotente, 409 y concurrencia) |
| Typecheck del monorepo | `npm run typecheck` | exit 0 |
| ESLint | `npm run lint` | exit 0 |
| Build del monorepo | `npm run build` | exit 0 |
| Deriva de escenas | `npm run scenes:check` | 4 escenas, sin deriva |
| Cobertura | `npm run coverage:report` | 184 registrados, 1 en desarrollo, 0 verificados |
| E2E local | `npm run test:e2e` | **BLOQUEADO en esta VM**: Chromium no arranca por bibliotecas del sistema ausentes y no hay `sudo` para instalarlas |
| E2E en CI | `.github/workflows/e2e-browser.yml` | **OK** en 360×640, 768×1024 y 1280×720, más el recorrido de dos jugadores |

## 8. Resultados completos de CI

En el SHA `8c3c97f8b122ef12a0a1854b3b4a4afe5645ab46`, los seis workflows
terminaron en `success`:

| Workflow | Resultado |
| --- | --- |
| CI (Node 22: formato, lint, tipos, pruebas, build y secretos) | success |
| P1 — servicios con PostgreSQL real (PG 17/18 + imagen) | success |
| P2 — movimiento autoritativo con PostgreSQL real | success |
| PostgreSQL 17/18 — laboratorio del runtime | success |
| Economía — laboratorios contra PostgreSQL 17/18 | success |
| E2E — navegador real (3 viewports + dos jugadores) | success |

El primer E2E de esta pasada falló porque el recorrido de dos jugadores no
pasaba por el onboarding de origen; el segundo falló porque el hilo privado no
estaba seleccionado al escribir. Ambos defectos estaban en el guion E2E, no en
la aplicación, y se corrigieron en `058be72`, `12b86f8` y `8c3c97f`. El E2E del
SHA final incluye además el reintento tras un `503` simulado.

## 9. Capturas visuales

`artifacts/territory-pass3/` contiene 9 capturas revisadas a 360×640, 768×1024 y
1280×720: país, provincia de Camagüey y municipio especial. No hay texto
cortado, controles inaccesibles ni solapamientos en las vistas revisadas. La
ficha de origen no ofrece ningún control de cambio.

El E2E de CI (`e2e-browser-48626665441`) genera capturas por viewport de
registro, verificación, login tras onboarding, territorio, escena, movimiento,
recarga y cierre de sesión, además de las capturas del recorrido de dos
jugadores. Esas capturas son artefactos temporales de Actions, no documentación
permanente.

## 10. Rendimiento medido y entorno de prueba

Medido sobre el build de Vite en esta VM Linux x64 (Node 22, Chromium remoto del
panel), no en un teléfono Android:

- Chunk inicial `index-*.js`: 397 629 B; **109 270 B gzip**.
- Chunk de juego (`GameView`): 1 419 210 B sin comprimir (Phaser incluido).
- Chunk territorial diferido: 11 558 B.
- Catálogo administrativo: 64 399 B.
- Paquete de escenas: 14 397 B; **2 237 B gzip**.
- Escena piloto: 6 edificios, 23 decoraciones y 7 interacciones dibujadas.
- FPS en dispositivo modesto: **no medido**. No se afirma rendimiento en
  Android.

## 11. Requisitos cumplidos

- REQ-TERR-011, 012, 013, 014, 015: implementados y probados en laboratorio,
  web o CI (ver matriz 52).
- Las cinco categorías de vivienda tienen contrato visual, pero VIS-001 sigue
  parcial.
- La escena piloto se carga del registro y no de una copia manual.

## 12. Requisitos bloqueados o pendientes

- **REQ-TERR-017:** falta arte aprobado y prefab final de vivienda.
- **REQ-TERR-018:** falta umbral de rendimiento aprobado y prueba en teléfono
  real.
- **E2E local:** bloqueado por bibliotecas de Chromium y ausencia de `sudo`.
  El E2E de GitHub Actions sí se ejecutó y pasó en el SHA final.
- **Escena piloto verificada:** no se marca; falta una prueba reproducible de
  navegación dentro del juego con criterio visual acordado.
- **Geometría administrativa:** sin fuente autorizada, sigue bloqueada.
- **Procedimiento administrativo auditado** para cambiar un origen: fuera de
  esta entrega.

## 13. Dependencias con otras PR

- Base: PR #39 (`feature/notification-system-completion`), sin cambios.
- PR #37: ya incorporada; no se repite la integración.
- No se modificó `main` ni ninguna otra rama.

## 14. Riesgos restantes

1. El arte sigue siendo placeholder; el registro no debe interpretarse como
   aprobación visual.
2. Las escenas de demostración son sintéticas y no deben presentarse como
   cartografía.
3. Los tipos del catálogo del cliente son un espejo del paquete exportado; la
   paridad se comprueba en pruebas, no en tiempo de ejecución.
4. El E2E depende de GitHub Actions mientras la VM no tenga bibliotecas de
   Chromium.
5. El origen inmutable exige un procedimiento administrativo futuro para
   correcciones excepcionales; ese procedimiento aún no existe.

## 15. Continuación: cuarta pasada

La revisión de cierre está en `docs/status/91_NATIONAL_TERRITORY_FINAL_READINESS.md`.
Corrige el manejo del conflicto por código, separa origen y contenido, verifica el
hash del sobre, conecta el registro de activos y crea la matriz de migraciones.
No se fusionó ninguna PR.
