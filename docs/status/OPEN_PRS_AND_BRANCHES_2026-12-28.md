# PR y ramas abiertas — inventario al 2026-12-29

**Base:** `main@d1a0ccd544dacbda7a48448fe2db0c02d40f7abc`.
**Consulta:** GitHub API `GET /repos/Lean031110/NEMESIS_Cuba/pulls?state=open`, 2026-12-29 (America/Havana).
**Resultado de la consulta de inventario:** **79 PR abiertas**, incluida esta PR #156. #155 se integró como squash `d1a0ccd5`; #141 está cerrada sin fusión. `mergeable_state` es el valor devuelto por GitHub en cada consulta; `None` significa que GitHub aún no lo calculó, no que la PR sea fusionable.
**Regla:** este inventario no autoriza a integrar, cerrar, rebasar, renombrar ni borrar ninguna PR o rama. Solo documenta su estado.

## 1. PR que gobiernan el estado del producto (abiertas y cerradas relevantes)

| PR | Rama | HEAD | Base | Estado | Qué es | Decisión de esta auditoría |
|---|---|---|---|---|---|---|
| [#155](https://github.com/Lean031110/NEMESIS_Cuba/pull/155) | `feat/neighborhood-interiors-phase2-main` | `2c8058d96a4cba6c8130f6d99f193e4168f075bf` | `main` | **Cerrada y fusionada** | Fase 2 del barrio e interiores + barrera de entrada | Integrada como squash `d1a0ccd5` el 2026-12-29. En `main`: 19 checks, 18 `success`, Chromium 5 viewports en `success`; único `failure` el despliegue por derechos de assets. No reabrir ni modificar. |
| [#141](https://github.com/Lean031110/NEMESIS_Cuba/pull/141) | `feat/neighborhood-interiors-phase2` | `bd9ecad96b38497304e96ffe86ea59d25d814768` | `feat/assets-gallery-generated-foundation` | **Cerrada sin fusión** | Fase 2 apilada sobre la rama de #122 | Sustituida por #155; no integrada. No reabrir ni modificar. |
| [#122](https://github.com/Lean031110/NEMESIS_Cuba/pull/122) | `feat/assets-gallery-generated-foundation` | `e1087d66d3c536d04ac6de059da3ec74b73ba0b5` | `main` | **Cerrada y fusionada** | Base de assets 2D V0.1 | Integrada como squash `52312712`. No está abierta. |
| [#143](https://github.com/Lean031110/NEMESIS_Cuba/pull/143) | `feat/national-geography-complete` | `92bd794a633629c302afde05f84b0d76a13b02e3` | `main` | Abierta · `dirty` | Geografía nacional jugable de 168 municipios | **No integrar.** Conflictos; fuera de `main`. |
| [#118](https://github.com/Lean031110/NEMESIS_Cuba/pull/118) | `feature/android-apk-shell` | `5184384c` | `main` | Abierta · `dirty` | APK Android y CI en emulador | **No integrar.** No existe `android/` en `main`. |
| [#142](https://github.com/Lean031110/NEMESIS_Cuba/pull/142) | `feat/ai-native-intelligences-2026-12-25` | `f09b690d` | `main` | Draft · `dirty` | IA nativa sin LLM | **No integrar.** Solo la base NPC está en `main`. |
| [#149](https://github.com/Lean031110/NEMESIS_Cuba/pull/149) | `feat/procedural-asset-engine` | `1061998e` | `main` | Draft · `dirty` | Motor de recursos procedurales | **No integrar.** |
| [#139](https://github.com/Lean031110/NEMESIS_Cuba/pull/139) | `integration/base-ready-v1` | `97a7c318` | `main` | Draft · `dirty` | Consolidación base V1 | **No integrar.** |

## 2. PR documentales revisadas para integrar contenido

| PR | Rama | HEAD | Estado | Contenido aprovechado | Decisión |
|---|---|---|---|---|---|
| [#144](https://github.com/Lean031110/NEMESIS_Cuba/pull/144) | `docs/readme-professional-refresh-2026-12-25` | `d890b95b` | Abierta · `dirty` | VIS-002, identidad cubana, marca | Se integra **solo** el documento `docs/design/ISOMETRIC_PIXEL_ART_DIRECTION.md` adaptado. La PR sigue abierta; no se copian binarios ni se modifica su rama. |
| [#138](https://github.com/Lean031110/NEMESIS_Cuba/pull/138) | `docs/ux-fullscreen-world-phone-2026-12-25` | `67e5caa5` | Draft · `behind` | UX-001 | Se integra el documento UX-001 adaptado. La PR sigue abierta. |
| [#148](https://github.com/Lean031110/NEMESIS_Cuba/pull/148) | `docs/ai-agent-mcp-asset-tools-2026-12-27` | `39c02786` | Abierta · `behind` | Herramientas MCP de desarrollo | Se integra el documento MCP adaptado. La PR sigue abierta. |
| [#140](https://github.com/Lean031110/NEMESIS_Cuba/pull/140) | `docs/ai-native-intelligence-no-llm-2026-12-25` | `cab56a03` | Draft · `behind` | AI-001 y conversación NPC | Se integra la arquitectura AI-001 y la conversación NPC; la implementación sigue fuera de `main` (#142). La PR #140 sigue abierta. |
| [#154](https://github.com/Lean031110/NEMESIS_Cuba/pull/154) | `automation/guardian/main/g-docs-web-build-prerequisite` | `e317831a` | Draft · `behind` | Aclaración del build web | Se refleja la dependencia de build en AGENTS/README; la PR sigue abierta. |
| [#156](https://github.com/Lean031110/NEMESIS_Cuba/pull/156) | `docs/reconciliation-2026-12-28` | HEAD dinámico (consultar GitHub) | Abierta | Reconciliación documental + verificador de enlaces | PR de esta misma auditoría; incluye validación documental automatizada, sin código de producto ni cambios a PR funcionales. |
| [#111](https://github.com/Lean031110/NEMESIS_Cuba/pull/111) | `docs/reconcile-main-head-2026-12-18` | `d0d27d16` | Draft | Reconciliación de HEAD anterior | Superada por esta auditoría; no se integra. |

## 3. PR de geografía e interiores pendientes (fuera de `main`; la fase 2 ya está integrada)

| PR | Rama | Base | Estado |
|---|---|---|---|
| [#75](https://github.com/Lean031110/NEMESIS_Cuba/pull/75) | `feat/national-geography-foundation` | `main` | Draft |
| [#79](https://github.com/Lean031110/NEMESIS_Cuba/pull/79) | `feat/motor-geografico-sin-datos-49be9b23` | `main` | Draft |
| [#117](https://github.com/Lean031110/NEMESIS_Cuba/pull/117) | `feat/geo-engine-rescue-buffy` | `main` | Abierta |
| [#121](https://github.com/Lean031110/NEMESIS_Cuba/pull/121) | `feat/geo-benchmarks-buffy` | `feat/geo-engine-rescue-buffy` | Abierta |
| [#124](https://github.com/Lean031110/NEMESIS_Cuba/pull/124) | `integrate/geografia-nacional-cuba` | `feat/geo-engine-rescue-buffy` | Draft |
| [#125](https://github.com/Lean031110/NEMESIS_Cuba/pull/125) | `integrate/camaguey-verificacion-local` | `feat/geo-engine-rescue-buffy` | Draft |
| [#126](https://github.com/Lean031110/NEMESIS_Cuba/pull/126) | `integrate/geografia-interiores` | `feat/geo-engine-rescue-buffy` | Draft |
| [#127](https://github.com/Lean031110/NEMESIS_Cuba/pull/127) | `integrate/geografia-puerta-bodega` | `main` | Draft |
| [#128](https://github.com/Lean031110/NEMESIS_Cuba/pull/128) | `integrate/geografia-paquetes` | `feat/geo-engine-rescue-buffy` | Draft |
| [#129](https://github.com/Lean031110/NEMESIS_Cuba/pull/129) | `integrate/geografia-corredor-camaguey` | `integrate/geografia-nacional-cuba` | Draft |
| [#130](https://github.com/Lean031110/NEMESIS_Cuba/pull/130) | `integrate/geografia-puertas-modulares` | `integrate/geografia-puerta-bodega` | Draft |
| [#134](https://github.com/Lean031110/NEMESIS_Cuba/pull/134) | `integrate/geografia-consolidada` | `main` | Draft |
| [#135](https://github.com/Lean031110/NEMESIS_Cuba/pull/135) | `feat/world-streaming-473eee0e` | `integrate/geografia-consolidada` | Abierta |

## 4. Otras familias pendientes

- **Economía y scheduler:** #4, #65, #74, #92, #93, #95, #96, #98, #100, #101, #102, #105, #107, #113, #115, #131, #132, #133, #139. Ninguna sustituye la economía ya integrada en `main`; varias son experimentos `TEST_ONLY` o rescates apilados.
- **Assets:** #59, #64, #119, #149. No cambian el estado `draft`/`owner-review-required` de los recursos de `main`.
- **Dependencias:** #81, #84–#91, #136. No forman parte de esta entrega documental.
- **Otras:** #14, #26, #37, #41, #55, #80. Sin integración en este corte.

## 5. Inventario consultado (79 PR abiertas, incluida #156)

Consulta GitHub API `GET /repos/Lean031110/NEMESIS_Cuba/pulls?state=open`, 2026-12-29. **79 PR abiertas**, incluida #156. #155 ya no aparece: se integró como squash `d1a0ccd5`; #141 está cerrada sin fusión. `mergeable_state=None` significa que GitHub aún no lo calculó, no que la PR sea fusionable.

| PR | Título | Rama@SHA | Base | Estado | `mergeable_state` | Categoría | Actualizada |
|---|---|---|---|---|---|---|---|
| [#4](https://github.com/Lean031110/NEMESIS_Cuba/pull/4) | Laboratorio de simulación económica 1.1.0 (herramienta experimental) | `feature/economy-simulation-lab@92695e21` | `main` | Draft | `None` | Economía | 2026-12-22 |
| [#5](https://github.com/Lean031110/NEMESIS_Cuba/pull/5) | Docs: aprobar economía nacional viva y roadmap de fundación headless | `docs/national-economy-world-foundation@a51e317b` | `feature/economy-simulation-lab` | Draft | `None` | Docs | 2026-12-22 |
| [#13](https://github.com/Lean031110/NEMESIS_Cuba/pull/13) | docs: registrar revisión diaria del repositorio 2026-12-06 | `docs/daily-review-2026-12-06@682988c8` | `main` | Draft | `None` | Docs | 2026-12-22 |
| [#14](https://github.com/Lean031110/NEMESIS_Cuba/pull/14) | feat(web): UI-002 notification queue management | `feature/ui-002-notification-queue-management@0da9d924` | `feature/web-visual-notifications` | Draft | `None` | Otros | 2026-12-22 |
| [#20](https://github.com/Lean031110/NEMESIS_Cuba/pull/20) | docs: record daily repository review 2026-12-07 | `docs/daily-review-2026-12-07@8ecc8c59` | `main` | Draft | `None` | Docs | 2026-12-22 |
| [#26](https://github.com/Lean031110/NEMESIS_Cuba/pull/26) | feat(kernel): add durable event delivery schema | `feat/kernel-delivery-schema@dcb45f91` | `feature/world-kernel-foundation` | Draft | `None` | Otros | 2026-12-22 |
| [#37](https://github.com/Lean031110/NEMESIS_Cuba/pull/37) | feat(world-content): registry v2, national reference pack and verified benchmark | `feature/world-content-registry@e2b5ee83` | `main` | Draft | `None` | Otros | 2026-12-22 |
| [#41](https://github.com/Lean031110/NEMESIS_Cuba/pull/41) | feat(misiones): ventanas temporales, catálogo tutorial y comida real | `feature/mission-windows-tutorial@9b49f57f` | `feature/metabolism-nutrition` | Draft | `None` | Otros | 2026-12-22 |
| [#52](https://github.com/Lean031110/NEMESIS_Cuba/pull/52) | docs(audit): baseline de auditoría integral 2026-12-10 | `maintenance/audit-2026-12-10@c8ef5db1` | `main` | Draft | `None` | Docs | 2026-12-22 |
| [#53](https://github.com/Lean031110/NEMESIS_Cuba/pull/53) | docs(status): align main state with 2026-12-10 audit | `maintenance/docs-truth-2026-12-10@5365705a` | `maintenance/audit-2026-12-10` | Draft | `None` | Docs | 2026-12-22 |
| [#55](https://github.com/Lean031110/NEMESIS_Cuba/pull/55) | chore(security): add CODEOWNERS, E2E schedule and dependency upgrades | `maintenance/m4b-governance-2026-12-10@f6a66a27` | `main` | Draft | `None` | Otros | 2026-12-22 |
| [#59](https://github.com/Lean031110/NEMESIS_Cuba/pull/59) | Auditoría integral de assets de la PR #2 (2026-12-11) | `audit/assets-review-2026-12-11@4593b734` | `main` | Draft | `None` | Assets | 2026-12-22 |
| [#64](https://github.com/Lean031110/NEMESIS_Cuba/pull/64) | Integración del pack visual de la PR #2 (Plan A) | `feat/asset-pack-integration-2026-12-12@37552b47` | `main` | Draft | `None` | Assets | 2026-12-22 |
| [#65](https://github.com/Lean031110/NEMESIS_Cuba/pull/65) | Integra metabolismo, alimentación e instituciones de jugadores (#40) | `integrate/40-metabolism@809b587a` | `main` | Draft | `None` | Economía | 2026-12-22 |
| [#68](https://github.com/Lean031110/NEMESIS_Cuba/pull/68) | Configurar revisiones de CodeRabbit en español | `coderabbit/coderabbit-review-config/6020da08@70329133` | `main` | Draft | `None` | Docs | 2026-12-22 |
| [#74](https://github.com/Lean031110/NEMESIS_Cuba/pull/74) | Integra metabolismo, instituciones, OMEGA y ventanas de misión sobre main verificado | `coderabbit/consolidacion-integral-main/49be9b23@aa0dcb1b` | `main` | Draft | `None` | Economía | 2026-12-22 |
| [#75](https://github.com/Lean031110/NEMESIS_Cuba/pull/75) | Geografía nacional: núcleo geoespacial y piloto real de Camagüey | `feat/national-geography-foundation@a2c7c4d8` | `main` | Draft | `None` | Geografía | 2026-12-22 |
| [#79](https://github.com/Lean031110/NEMESIS_Cuba/pull/79) | Motor geográfico y contratos de escenas sin distribuir datos del piloto | `feat/motor-geografico-sin-datos-49be9b23@547367d3` | `main` | Draft | `None` | Geografía | 2026-12-22 |
| [#80](https://github.com/Lean031110/NEMESIS_Cuba/pull/80) | Kernel: entregas durables sobre runtime_events en laboratorio aislado | `feat/kernel-entregas-runtime-49be9b23@ef0a90f7` | `main` | Draft | `None` | Otros | 2026-12-22 |
| [#81](https://github.com/Lean031110/NEMESIS_Cuba/pull/81) | chore(deps): bump @types/node from 22.20.7 to 26.6.12 in /tools/economy-lab | `dependabot/npm_and_yarn/tools/economy-lab/types/node-26.6.12@7dea01b6` | `main` | Draft | `None` | Dependencias | 2026-12-22 |
| [#84](https://github.com/Lean031110/NEMESIS_Cuba/pull/84) | chore(deps): bump jsdom from 31.0.1 to 31.3.0 | `dependabot/npm_and_yarn/jsdom-31.1.0@84c21de6` | `main` | Draft | `None` | Dependencias | 2026-12-28 |
| [#85](https://github.com/Lean031110/NEMESIS_Cuba/pull/85) | chore(ci): bump actions/checkout from 4.4.0 to 7.0.1 | `dependabot/github_actions/actions/checkout-7.0.1@74608327` | `main` | Abierta | `None` | Dependencias | 2026-12-28 |
| [#86](https://github.com/Lean031110/NEMESIS_Cuba/pull/86) | chore(ci): bump actions/setup-node from 4.4.0 to 7.2.0 | `dependabot/github_actions/actions/setup-node-7.2.0@26baceff` | `main` | Abierta | `None` | Dependencias | 2026-12-28 |
| [#87](https://github.com/Lean031110/NEMESIS_Cuba/pull/87) | chore(ci): bump actions/upload-artifact from 4.6.2 to 7.0.2 | `dependabot/github_actions/actions/upload-artifact-7.0.2@773a3f0c` | `main` | Abierta | `None` | Dependencias | 2026-12-28 |
| [#88](https://github.com/Lean031110/NEMESIS_Cuba/pull/88) | chore(deps): bump vite from 7.3.8 to 8.4.6 | `dependabot/npm_and_yarn/vite-8.4.2@79f38d1c` | `main` | Draft | `None` | Dependencias | 2026-12-29 |
| [#89](https://github.com/Lean031110/NEMESIS_Cuba/pull/89) | chore(deps): bump globals from 14.0.0 to 17.15.1 | `dependabot/npm_and_yarn/globals-17.15.0@b2314b46` | `main` | Draft | `None` | Dependencias | 2026-12-29 |
| [#90](https://github.com/Lean031110/NEMESIS_Cuba/pull/90) | chore(deps): bump eslint from 9.39.5 to 10.17.0 | `dependabot/npm_and_yarn/eslint-10.16.0@9d851038` | `main` | Draft | `None` | Dependencias | 2026-12-29 |
| [#91](https://github.com/Lean031110/NEMESIS_Cuba/pull/91) | chore(deps): bump vitest from 3.2.7 to 4.1.12 (+ @vitest/coverage-v8 4.1.12) | `dependabot/npm_and_yarn/vitest-4.1.11@911b3857` | `main` | Draft | `None` | Dependencias | 2026-12-28 |
| [#92](https://github.com/Lean031110/NEMESIS_Cuba/pull/92) | NPC: propuestas trazables sin efectos económicos (laboratorio de #42) | `feat/npc-propuestas-49be9b23@033871e2` | `main` | Draft | `None` | Economía | 2026-12-22 |
| [#93](https://github.com/Lean031110/NEMESIS_Cuba/pull/93) | ECON-101–106: reglas de producto y ensayo de tensiones TEST_ONLY | `feat/econ-politicas-test-only-49be9b23@aa389334` | `main` | Draft | `None` | Economía | 2026-12-22 |
| [#94](https://github.com/Lean031110/NEMESIS_Cuba/pull/94) | Validación de #68: procedimiento de revisión en español para borradores | `test/revision-es-49be9b23@c49e90dc` | `coderabbit/coderabbit-review-config/6020da08` | Draft | `None` | Docs | 2026-12-22 |
| [#95](https://github.com/Lean031110/NEMESIS_Cuba/pull/95) | fix(worker): recuperar world.tick ante un fallo de inserción o respuesta perdida | `fix/worker-reintento-tick-49be9b23@04837392` | `coderabbit/consolidacion-integral-main/49be9b23` | Draft | `None` | Economía | 2026-12-22 |
| [#96](https://github.com/Lean031110/NEMESIS_Cuba/pull/96) | fix(worker): exigir evidencia diaria continua antes de admitir el relevo | `fix/worker-cobertura-utc-49be9b23@743f68b8` | `coderabbit/consolidacion-integral-main/49be9b23` | Draft | `None` | IA | 2026-12-22 |
| [#98](https://github.com/Lean031110/NEMESIS_Cuba/pull/98) | QA: comprobar arranque sin siembra y restauración de ciclos UTC sobre #74 | `coderabbit/complete-portal-integration-validation/c23aed77@eae90999` | `coderabbit/consolidacion-integral-main/49be9b23` | Draft | `None` | Economía | 2026-12-22 |
| [#100](https://github.com/Lean031110/NEMESIS_Cuba/pull/100) | Relevo: detectar ticks heredados en conflicto y preservar el catálogo de 0027 | `fix/relevo-ticks-49be9b23@5ace6f51` | `coderabbit/consolidacion-integral-main/49be9b23` | Draft | `None` | Economía | 2026-12-22 |
| [#101](https://github.com/Lean031110/NEMESIS_Cuba/pull/101) | QA solamente · ensayo conjunto de #74, #98, #99, #100 y #102 · no fusionar | `qa/ensayo-conjunto-49be9b23@a1ae5ffa` | `coderabbit/consolidacion-integral-main/49be9b23` | Draft | `None` | Economía | 2026-12-22 |
| [#102](https://github.com/Lean031110/NEMESIS_Cuba/pull/102) | Accesibilidad del teléfono: foco en Misiones y contraste en Avisos | `fix/telefono-accesible-49be9b23@4e4e8961` | `coderabbit/consolidacion-integral-main/49be9b23` | Draft | `None` | Economía | 2026-12-22 |
| [#105](https://github.com/Lean031110/NEMESIS_Cuba/pull/105) | Integración 0030: continuidad de OMEGA II, arranque sin siembra y accesibilidad | `integration/omega-0030-49be9b23@97d7c3e7` | `main` | Draft | `None` | Economía | 2026-12-22 |
| [#107](https://github.com/Lean031110/NEMESIS_Cuba/pull/107) | Integración sobre #105: staging 0018, relevos UTC y cámara del barrio TEST_ONLY | `coderabbit/review-game-and-moderation-prs/a25ae570@d4709f1c` | `integration/omega-0030-49be9b23` | Draft | `None` | Fase 2/interiores | 2026-12-22 |
| [#111](https://github.com/Lean031110/NEMESIS_Cuba/pull/111) | docs(index): reconcile documented main HEAD | `docs/reconcile-main-head-2026-12-18@d0d27d16` | `main` | Draft | `None` | Docs | 2026-12-24 |
| [#113](https://github.com/Lean031110/NEMESIS_Cuba/pull/113) | Consolidate v0.1 pilot gameplay, world ticks, connectivity and asset provenance | `coderabbit/consolidate-playable-v01/0d449ed5@2977a846` | `main` | Draft | `None` | Assets | 2026-12-22 |
| [#115](https://github.com/Lean031110/NEMESIS_Cuba/pull/115) | v0.1: recuperación del scheduler, world.tick y conciliación económica | `consolidate/v01-scheduler@5f4f6ad6` | `main` | Abierta | `None` | Economía | 2026-12-23 |
| [#117](https://github.com/Lean031110/NEMESIS_Cuba/pull/117) | feat(geography): rescata motor y contratos de #75 y #79 sin geometrías reales | `feat/geo-engine-rescue-buffy@1e412a28` | `main` | Abierta | `None` | Geografía | 2026-12-23 |
| [#118](https://github.com/Lean031110/NEMESIS_Cuba/pull/118) | Añade APK Android con contenedor nativo y CI en emulador | `feature/android-apk-shell@5184384c` | `main` | Abierta | `None` | Android | 2026-12-28 |
| [#119](https://github.com/Lean031110/NEMESIS_Cuba/pull/119) | feat(assets): rescata auditoría de #59 y endurece la procedencia | `feat/asset-audit-provenance-buffy@1d8827cc` | `main` | Abierta | `None` | IA | 2026-12-23 |
| [#120](https://github.com/Lean031110/NEMESIS_Cuba/pull/120) | feat(web): refuerza acceso y misiones con componentes compartidos y pruebas móviles | `feat/interface-a11y-buffy@21e31c4b` | `main` | Draft | `None` | Otros | 2026-12-23 |
| [#121](https://github.com/Lean031110/NEMESIS_Cuba/pull/121) | test(geo): benchmarks reproducibles con geometría sintética y límites | `feat/geo-benchmarks-buffy@d77ae139` | `feat/geo-engine-rescue-buffy` | Abierta | `None` | Geografía | 2026-12-23 |
| [#124](https://github.com/Lean031110/NEMESIS_Cuba/pull/124) | feat(geo): atlas nacional de localidades con carga provincial y atribución | `integrate/geografia-nacional-cuba@f305e4e8` | `feat/geo-engine-rescue-buffy` | Draft | `None` | Geografía | 2026-12-23 |
| [#125](https://github.com/Lean031110/NEMESIS_Cuba/pull/125) | test(geo): verifica extracto local de Camagüey, rutas, teselas y caché | `integrate/camaguey-verificacion-local@b0620623` | `feat/geo-engine-rescue-buffy` | Draft | `None` | Geografía | 2026-12-23 |
| [#126](https://github.com/Lean031110/NEMESIS_Cuba/pull/126) | feat(geo): planos interiores, accesos explícitos y rutas P2 | `integrate/geografia-interiores@386488c4` | `feat/geo-engine-rescue-buffy` | Draft | `None` | Geografía | 2026-12-23 |
| [#127](https://github.com/Lean031110/NEMESIS_Cuba/pull/127) | Geografía: acceso P2 a la bodega, interior Phaser y persistencia por zona | `integrate/geografia-puerta-bodega@2578246d` | `main` | Draft | `None` | Geografía | 2026-12-23 |
| [#128](https://github.com/Lean031110/NEMESIS_Cuba/pull/128) | Herramientas de localidades: plantilla, validación y empaquetado reproducible | `integrate/geografia-paquetes@ef493919` | `feat/geo-engine-rescue-buffy` | Draft | `None` | Geografía | 2026-12-23 |
| [#129](https://github.com/Lean031110/NEMESIS_Cuba/pull/129) | Camagüey: trayectos de referencia con Natural Earth y el grafo geográfico | `integrate/geografia-corredor-camaguey@332ebbb5` | `integrate/geografia-nacional-cuba` | Draft | `None` | Geografía | 2026-12-23 |
| [#130](https://github.com/Lean031110/NEMESIS_Cuba/pull/130) | Puertas bidireccionales por lugar e interior del Consultorio 28 | `integrate/geografia-puertas-modulares@79dbd660` | `integrate/geografia-puerta-bodega` | Draft | `None` | Geografía | 2026-12-23 |
| [#131](https://github.com/Lean031110/NEMESIS_Cuba/pull/131) | Scheduler: rescatar #115 sobre #123 y recuperar ticks tras perder el lease | `integrate/scheduler-387e84a-a25ae570@c82a8d8f` | `main` | Abierta | `None` | Economía | 2026-12-25 |
| [#132](https://github.com/Lean031110/NEMESIS_Cuba/pull/132) | Movimiento: aceptar el siguiente paso o destino después de una ráfaga | `fix/movement-queue-a25ae570@9ed6a45c` | `main` | Abierta | `None` | Movimiento | 2026-12-25 |
| [#133](https://github.com/Lean031110/NEMESIS_Cuba/pull/133) | Acceso y Misiones: reconciliar #120 con #123 y validar pago único en Chromium | `integrate/misiones-120-a25ae570@b6558858` | `main` | Draft | `None` | Economía | 2026-12-25 |
| [#134](https://github.com/Lean031110/NEMESIS_Cuba/pull/134) | Geografía: composición de motor, atlas, auditoría local y puertas P2 | `integrate/geografia-consolidada@bc8077fc` | `main` | Draft | `None` | Geografía | 2026-12-23 |
| [#135](https://github.com/Lean031110/NEMESIS_Cuba/pull/135) | Motor: transiciones P2 persistentes y streaming de sectores en Phaser | `feat/world-streaming-473eee0e@6194a398` | `integrate/geografia-consolidada` | Abierta | `None` | Geografía | 2026-12-24 |
| [#136](https://github.com/Lean031110/NEMESIS_Cuba/pull/136) | chore(deps): bump typescript from 5.9.3 to 7.1.2 in /tools/economy-lab | `dependabot/npm_and_yarn/tools/economy-lab/typescript-7.1.2@c5635722` | `main` | Abierta | `None` | Dependencias | 2026-12-24 |
| [#138](https://github.com/Lean031110/NEMESIS_Cuba/pull/138) | docs(ux): define mundo full-screen, HUD y centro de aplicaciones | `docs/ux-fullscreen-world-phone-2026-12-25@67e5caa5` | `main` | Draft | `None` | Docs | 2026-12-25 |
| [#139](https://github.com/Lean031110/NEMESIS_Cuba/pull/139) | feat(engineering): consolidate NEMESIS CUBA base V1 | `integration/base-ready-v1@97a7c318` | `main` | Draft | `None` | Economía | 2026-12-28 |
| [#140](https://github.com/Lean031110/NEMESIS_Cuba/pull/140) | docs(ai): establish native no-LLM intelligence architecture | `docs/ai-native-intelligence-no-llm-2026-12-25@cab56a03` | `main` | Draft | `None` | Docs | 2026-12-25 |
| [#142](https://github.com/Lean031110/NEMESIS_Cuba/pull/142) | IA nativa sin LLM: mundo autónomo, sociedad, mercado, Estado y seguridad | `feat/ai-native-intelligences-2026-12-25@f09b690d` | `main` | Draft | `None` | IA | 2026-12-28 |
| [#143](https://github.com/Lean031110/NEMESIS_Cuba/pull/143) | feat(geography): geografía nacional jugable de los 168 municipios | `feat/national-geography-complete@92bd794a` | `main` | Abierta | `None` | Geografía | 2026-12-28 |
| [#144](https://github.com/Lean031110/NEMESIS_Cuba/pull/144) | feat(art): identidad cubana y dirección de pixel art isométrico | `docs/readme-professional-refresh-2026-12-25@d890b95b` | `main` | Abierta | `None` | Docs | 2026-12-28 |
| [#145](https://github.com/Lean031110/NEMESIS_Cuba/pull/145) | ci(staging): verificar el release publicado y bloquear despliegues omitidos | `automation/guardian/main/g-smoke-bundle-drift@d82fcbff` | `main` | Draft | `None` | Otros | 2026-12-28 |
| [#148](https://github.com/Lean031110/NEMESIS_Cuba/pull/148) | docs(ai): habilita flujo MCP de assets, mapas y pixel art para OpenHands | `docs/ai-agent-mcp-asset-tools-2026-12-27@39c02786` | `main` | Abierta | `None` | Docs | 2026-12-28 |
| [#149](https://github.com/Lean031110/NEMESIS_Cuba/pull/149) | feat(assets): motor de recursos procedurales, registro y validación | `feat/procedural-asset-engine@1061998e` | `main` | Draft | `None` | Assets | 2026-12-28 |
| [#151](https://github.com/Lean031110/NEMESIS_Cuba/pull/151) | fix(notifications): saneado de texto sin etiquetas reconstruidas ni ReDoS | `automation/guardian/main/g-notifications-sanitizer-nested@9ebcea82` | `main` | Draft | `None` | Otros | 2026-12-28 |
| [#154](https://github.com/Lean031110/NEMESIS_Cuba/pull/154) | docs(build): documentar que el build web necesita las dependencias internas | `automation/guardian/main/g-docs-web-build-prerequisite@e317831a` | `main` | Draft | `None` | Docs | 2026-12-28 |
| [#156](https://github.com/Lean031110/NEMESIS_Cuba/pull/156) | docs: reconciliación documental integral al corte main@d1a0ccd5 | `docs/reconciliation-2026-12-28` (HEAD dinámico) | `main` | Abierta | `None` | Docs | 2026-12-29 |
| [#157](https://github.com/Lean031110/NEMESIS_Cuba/pull/157) | fix(web): llaves explícitas en ambientFramesUsed para desbloquear la puerta de calidad de #155 | `automation/guardian/feat-neighborhood-interiors-phase2-main/g-sonar-ambient-braces@78797755` | `feat/neighborhood-interiors-phase2-main` | Draft | `None` | Fase 2/interiores | 2026-12-29 |
| [#159](https://github.com/Lean031110/NEMESIS_Cuba/pull/159) | docs(status): registra la integración de la fase 2 (#155) y el cierre de SonarQube | `docs/status-phase2-integrated@63376823` | `main` | Abierta | `None` | Docs | 2026-12-30 |
| [#160](https://github.com/Lean031110/NEMESIS_Cuba/pull/160) | feat(territory): fachadas de vivienda por categoría visual VIS-001 | `feat/housing-category-profiles@06ac6aa0` | `main` | Abierta | `None` | Otros | 2026-12-29 |
| [#161](https://github.com/Lean031110/NEMESIS_Cuba/pull/161) | fix(territory): huellas de decoración según límites alfa reales escalados | `fix/decoration-footprints-anchors@fcd6f866` | `main` | Abierta | `None` | Otros | 2026-12-29 |
| [#162](https://github.com/Lean031110/NEMESIS_Cuba/pull/162) | docs(territory): inventario verificado de vehículos y orientaciones reales | `docs/vehicle-inventory@bd4910cc` | `main` | Abierta | `None` | Docs | 2026-12-29 |
| [#163](https://github.com/Lean031110/NEMESIS_Cuba/pull/163) | perf(game): sonda de rendimiento y procedimiento de medición en Android físico | `perf/android-readiness@5a325218` | `main` | Abierta | `None` | Android | 2026-12-30 |
| [#164](https://github.com/Lean031110/NEMESIS_Cuba/pull/164) | Integración temporal: evolución posterior a #155 (#160–#163) + corrección de la sonda | `integrate/phase2-evolution-2026-12-29@ac8a408f` | `main` | Draft | `None` | Fase 2/interiores | 2026-12-30 |

## 6. Reglas de lectura

1. La fase 2 se integró en `main` como squash `d1a0ccd5`; el fallo E2E de `lugar-caminata (d)` observado en el HEAD `278900f8` es histórico y no se reproduce en el HEAD final `2c8058d9` ni en `main`. No reabrir #155 ni #141.
2. Una PR `Draft` no es una decisión aprobada ni código integrado.
3. Una PR con `mergeable_state=dirty` tiene conflictos con su base; no se rebasa en esta misión.
4. `main` contiene los squashes de #122 (`52312712`) y #155 (`d1a0ccd5`); no contiene las demás ramas de esta lista.
5. El estado puede cambiar después de la consulta; antes de integrar, volver a consultar GitHub sobre el SHA exacto.
