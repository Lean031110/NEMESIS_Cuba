# Manifiesto de recuperación de ramas históricas

Este documento registra **todas** las ramas remotas observadas durante la consolidación,
su relación con `main`, qué aportación contenían y dónde queda conservada cada una.

- Rama de consolidación: `integration/legacy-branches-salvage`
- Base: `main` en `7332c8a8853ae9528ec1848469a53773efe83a91`
- Inventario: 98 ramas remotas + `main`
- Archivado literal: `docs/archive/branch-salvage/branches/<rama>/`
- Etiquetas de archivo: `archive/<rama>` (preservan el commit original tras borrar la rama)

## 1. Clasificación

| Categoría | Significado | Acción |
|---|---|---|
| `integrada` | Su PR se fusionó y el contenido está en `main`. | Rama eliminable. |
| `superada` | Implementación sustituida por otra posterior. | Rama eliminable tras conservar lo útil. |
| `archivada` | Aportación única conservada en este archivo. | Rama eliminable. |
| `activa` | PR abierta con trabajo pendiente. | Rama conservada. |
| `bot` | PR de dependencias abierta. | Rama conservada. |
| `en_curso` | Trabajo reciente sin PR. | Rama conservada. |
| `principal` | `main`. | Intocable. |

## 2. Tabla de trazabilidad

| Rama | SHA | Fecha | PR | Categoría | Aportación | Destino |
|---|---|---|---|---|---|---|
| `main` | `7332c8a` | 2026-12-17 | — | `principal` | Rama principal. | intocable |
| `automation/guardian/main/ledger-dead-currency-check` | `8166f4f` | 2026-12-12 | #66 (fusionada) | `integrada` | Eliminación de comprobación de divisa inalcanzable. | main |
| `ci/economy-world-lab` | `cc4c540` | 2026-12-13 | #77 (fusionada) | `integrada` | Job de CI del laboratorio de economía viva. | main |
| `docs/agent-guide-full-implementation-mode` | `f7ef2aa` | 2026-12-06 | #16 (fusionada) | `integrada` | Guía de agentes orientada a implementación. | main |
| `docs/economy-ci-evidence` | `2cdd179` | 2026-12-13 | #78 (fusionada) | `integrada` | Evidencia de CI del laboratorio económico. | main |
| `docs/final-status-2026-12-08` | `e5b7389` | 2026-12-08 | #24 (fusionada) | `integrada` | Estado final del 2026-12-08. | main |
| `docs/omega-economy-final-sha` | `ddf7d64` | 2026-12-13 | #76 (fusionada) | `integrada` | SHA final de la integración OMEGA. | main |
| `docs/omega-ii-close` | `a0b8db3` | 2026-12-14 | #103 (fusionada) | `integrada` | Cierre documental de OMEGA II. | main |
| `feat/omega-economy` | `410b6fd` | 2026-12-13 | #72 (fusionada) | `integrada` | Economía nacional viva, producción y empresas. | main |
| `feature/admin-chat-moderation-center` | `1c83e00` | 2026-12-18 | #106 (fusionada) | `integrada` | Moderación de chat, canales, jugadores, seguridad y estado del mundo en /admin. | main |
| `feature/first-playable-place-interactions` | `15453d6` | 2026-12-13 | #70 (fusionada) | `integrada` | Lugares interactivos con proximidad autoritativa. | main |
| `feature/frontend-progressive-development` | `ecaeaa2` | 2026-12-13 | #44 (fusionada) | `integrada` | Portal público, CMS, administración y componentes compartidos. | main |
| `feature/game-core-life-admin` | `d8e0c85` | 2026-12-08 | #25 (fusionada) | `integrada` | Vida, siesta, NPC, misiones, eventos y social. | main |
| `feature/national-territory-frontend` | `0c730a3` | 2026-12-11 | #43 (fusionada) | `integrada` | Origen territorial íntegro, onboarding y escenas nacionales. | main |
| `feature/notification-system-completion` | `0b24db6` | 2026-12-11 | #39 (fusionada) | `integrada` | Centro de notificaciones NC-022 y teléfono de dos jugadores. | main |
| `feature/policy-engine` | `7640f19` | 2026-12-08 | #27 (fusionada) | `integrada` | Motor de políticas versionado y explicable. | main |
| `feature/two-player-phone-experience` | `516330d` | 2026-12-09 | #38 (fusionada) | `integrada` | Experiencia de dos jugadores con chat, bloqueo y privacidad. | main |
| `fix/economy-phone-hardening` | `4ac12fd` | 2026-12-14 | #97 (fusionada) | `integrada` | Endurecimiento de ciclos, precios y pantallas económicas. | main |
| `freebuff/c40752bc38b7cb5f494e8167` | `a54d27a` | 2026-12-12 | #69 (fusionada) | `integrada` | E2E de Chromium en cinco viewports. | main |
| `integrate/44-portal` | `825ffe8` | 2026-12-11 | #60 (fusionada) | `integrada` | Portal de #44 sobre el runtime. | main |
| `integration/verified-backend-foundation` | `8d2b1c7` | 2026-12-08 | #23 (fusionada) | `integrada` | Base backend ejecutable con ledger endurecido. | main |
| `maintenance/security-baseline-2026-12-10` | `df63abd` | 2026-12-13 | #54 (fusionada) | `integrada` | Baseline de seguridad y acciones fijadas. | main |
| `automation/guardian/main/docs-truth-2026-12-11` | `4a45910` | 2026-12-11 | #61 (closed) | `superada` | Corrección de estado documental del Guardián. | etiqueta |
| `brand/official-palm-logo-2026-12-11` | `ffb1331` | 2026-12-11 | — | `superada` | Rama de marca sin cambios propios. | etiqueta |
| `dependabot/npm_and_yarn/multi-d1a076962d` | `911480a` | 2026-12-12 | #58 (closed) | `superada` | Rama histórica. | etiqueta |
| `docs/world-movement-camera-continuous-time` | `1660727` | 2026-12-12 | #71 (closed) | `superada` | Contrato de reloj continuo, movimiento por destino y cámara. | etiqueta |
| `feat/multilevel-chat` | `123838e` | 2026-12-08 | — | `superada` | Chat multinivel y moderación. | etiqueta |
| `feat/p1-api-migrations-worker` | `ce11808` | 2026-12-07 | #15 (open) | `superada` | API Fastify con migraciones y worker durable (P1). | etiqueta |
| `feature/economy-core` | `4899ba4` | 2026-12-07 | #21 (closed) | `superada` | Núcleo contable autoritativo, CADECA y mercados. | etiqueta |
| `feature/economy-core-assembled` | `aae67b5` | 2026-12-07 | — | `superada` | Ensamblado del núcleo económico. | etiqueta |
| `feature/foundation-phase1-runtime` | `ef69810` | 2026-12-05 | #6 (closed) | `superada` | Núcleo de ejecución determinista de la Fase 1. | etiqueta |
| `feature/p2-account-auth-browser-e2e` | `9482d18` | 2026-12-07 | #18 (closed) | `superada` | Identidad, sesiones y recorrido jugable (P2.1). | etiqueta |
| `feature/p2-authoritative-player-movement` | `b6fe7dc` | 2026-12-07 | #17 (closed) | `superada` | Movimiento autoritativo del jugador (P2). | etiqueta |
| `feature/phase-a-foundation` | `3d48639` | 2026-12-03 | #1 (closed) | `superada` | Fundación inicial del repositorio. | etiqueta |
| `freebuff/audit-probe` | `23c6473` | 2026-12-10 | — | `superada` | Sonda de auditoría sin cambios propios. | etiqueta |
| `hardening/outbox-durable-lease-pg17` | `4703907` | 2026-12-05 | #9 (closed) | `superada` | Lease durable del outbox con token de fencing. | etiqueta |
| `hardening/outbox-lease-expiry-heartbeat` | `362d3c9` | 2026-12-06 | #12 (closed) | `superada` | Lease del outbox acotado por reloj. | etiqueta |
| `hardening/runtime-pg17-evidence` | `487928c` | 2026-12-05 | — | `superada` | Evidencia PG17 del runtime. | etiqueta |
| `infra/neon-cloudflare-foundation` | `8a52ab2` | 2026-12-04 | #7 (closed) | `superada` | Preparación de Neon y Cloudflare. | etiqueta |
| `probe/app-permissions` | `2b7341e` | 2026-12-07 | — | `superada` | Sonda de permisos de aplicación. | etiqueta |
| `transport/sync-p2` | `24d80b3` | 2026-12-07 | — | `superada` | Workflow de sincronización P2. | etiqueta |
| `transport/sync-p21` | `7da5425` | 2026-12-07 | — | `superada` | Workflow de sincronización P2.1. | etiqueta |
| `feature/economy-lab-merge` | `f747ca1` | 2026-12-07 | — | `archivada` | Laboratorio de simulación económica 1.1.0. | archivo + etiqueta |
| `governance/nc-reconciliation` | `641c4b8` | 2026-12-04 | — | `archivada` | Reconciliación de decisiones NC. | archivo + etiqueta |
| `integration/notifications-phone` | `75411ec` | 2026-12-09 | — | `archivada` | Identidad de barrio, visitas y bandeja de notificaciones. | archivo + etiqueta |
| `maintenance/vitest-4-2026-12-10` | `a14ff97` | 2026-12-11 | #57 (closed) | `archivada` | Actualización a Vitest 4 y evidencia M5.1. | archivo + etiqueta |
| `transport/report` | `840cd01` | 2026-12-07 | — | `archivada` | Informe de transporte P2. | archivo + etiqueta |
| `art/visual-foundation-pack-2026-12-04` | `dd7a20e` | 2026-12-06 | #2 (open) | `activa` | Lote visual 1: identidad, iconos, sprites, tilesets, clima, marketing y marca (890 archivos). | conservada |
| `audit/assets-review-2026-12-11` | `4593b73` | 2026-12-13 | #59 (open) | `activa` | Auditoría integral del pack visual de #2 y herramientas Python reproducibles. | conservada |
| `coderabbit/coderabbit-review-config/6020da08` | `7032913` | 2026-12-13 | #68 (open) | `activa` | Configuración de CodeRabbit en español. | conservada |
| `coderabbit/complete-portal-integration-validation/c23aed77` | `eae9099` | 2026-12-13 | #98 (open) | `activa` | Validación QA de la integración del portal y metabolismo. | conservada |
| `coderabbit/consolidacion-integral-main/49be9b23` | `aa0dcb1` | 2026-12-13 | #74 (open), #73 (fusionada) | `activa` | Consolidación de metabolismo, instituciones, misiones y OMEGA. | conservada |
| `coderabbit/review-game-and-moderation-prs/a25ae570` | `d4709f1` | 2026-12-18 | #107 (open) | `activa` | Revisión de juego y moderación sobre #105. | conservada |
| `docs/cubita-reference-life-phone-loading` | `e9c4e65` | 2026-12-18 | #104 (open) | `activa` | Gobernanza documental y fuente de verdad. | conservada |
| `docs/daily-review-2026-12-06` | `682988c` | 2026-12-06 | #13 (open) | `activa` | Revisión diaria del repositorio (2026-12-06). | conservada |
| `docs/daily-review-2026-12-07` | `8ecc8c5` | 2026-12-07 | #20 (open) | `activa` | Revisión diaria del repositorio (2026-12-07). | conservada |
| `docs/national-economy-world-foundation` | `a51e317` | 2026-12-04 | #5 (open) | `activa` | Fundación de economía nacional viva y motores (docs 54-57). | conservada |
| `docs/provincial-institutions-and-release-roadmap` | `c0f453b` | 2026-12-05 | #8 (open) | `activa` | Gobernanza provincial, banca y roadmap de lanzamiento (docs 63-65). | conservada |
| `feat/asset-pack-integration-2026-12-12` | `37552b4` | 2026-12-11 | #64 (open) | `activa` | Integración del pack visual de #2 en `apps/web/asset-pack`. | conservada |
| `feat/econ-politicas-test-only-49be9b23` | `aa38933` | 2026-12-13 | #93 (open) | `activa` | Reglas ECON-101-106 y ensayo de tensiones TEST_ONLY. | conservada |
| `feat/kernel-delivery-schema` | `dcb45f9` | 2026-12-08 | #26 (open) | `activa` | Esquema durable de entregas de eventos del kernel. | conservada |
| `feat/kernel-entregas-runtime-49be9b23` | `ef0a90f` | 2026-12-13 | #80 (open) | `activa` | Entregas durables sobre runtime_events. | conservada |
| `feat/motor-geografico-sin-datos-49be9b23` | `547367d` | 2026-12-13 | #79 (open) | `activa` | Motor geográfico y contratos de escenas sin distribuir datos. | conservada |
| `feat/national-geography-foundation` | `a2c7c4d` | 2026-12-14 | #75 (open) | `activa` | Geografía nacional: núcleo geoespacial y piloto de Camagüey. | conservada |
| `feat/npc-propuestas-49be9b23` | `033871e` | 2026-12-13 | #92 (open) | `activa` | Propuestas NPC trazables sin efectos económicos. | conservada |
| `feature/economy-simulation-lab` | `92695e2` | 2026-12-04 | #4 (open) | `activa` | Laboratorio de simulación económica 1.1.0. | conservada |
| `feature/metabolism-nutrition` | `b3a3e51` | 2026-12-09 | #40 (open) | `activa` | Metabolismo, alimentación real e instituciones. | conservada |
| `feature/mission-windows-tutorial` | `9b49f57` | 2026-12-10 | #41 (open) | `activa` | Ventanas temporales de misión, catálogo tutorial y comida. | conservada |
| `feature/phase-6-npc-ai` | `7f4d215` | 2026-12-10 | #42 (open) | `activa` | Fase 6 NPC: percepción, agregado, producción y gobierno. | conservada |
| `feature/ui-002-notification-queue-management` | `0da9d92` | 2026-12-07 | #14 (open) | `activa` | Gestión de cola de notificaciones UI-002. | conservada |
| `feature/web-visual-notifications` | `df38430` | 2026-12-06 | #11 (open) | `activa` | Sistema reutilizable de notificaciones visuales. | conservada |
| `feature/world-content-registry` | `e2b5ee8` | 2026-12-10 | #37 (open) | `activa` | Registro v2 de contenido del mundo y pack nacional. | conservada |
| `feature/world-kernel-foundation` | `c617e13` | 2026-12-08 | #19 (open) | `activa` | Fundación de integración del World Kernel y entregas durables. | conservada |
| `fix/acceso-movil-49be9b23` | `ff810bf` | 2026-12-13 | #99 (open) | `activa` | Formulario de acceso visible desde la primera pantalla móvil. | conservada |
| `fix/relevo-ticks-49be9b23` | `5ace6f5` | 2026-12-13 | #100 (open) | `activa` | Detección de ticks heredados en conflicto. | conservada |
| `fix/telefono-accesible-49be9b23` | `4e4e896` | 2026-12-13 | #102 (open) | `activa` | Accesibilidad del teléfono: foco y contraste. | conservada |
| `fix/worker-cobertura-utc-49be9b23` | `743f68b` | 2026-12-13 | #96 (open) | `activa` | Evidencia diaria continua del worker. | conservada |
| `fix/worker-reintento-tick-49be9b23` | `0483739` | 2026-12-13 | #95 (open) | `activa` | Recuperación de world.tick ante fallo de inserción. | conservada |
| `integrate/40-metabolism` | `809b587` | 2026-12-13 | #65 (open) | `activa` | Integración de metabolismo, alimentación e instituciones. | conservada |
| `integration/omega-0030-49be9b23` | `97d7c3e` | 2026-12-18 | #105 (open) | `activa` | Integración 0030: continuidad de OMEGA II y arranque sin siembra. | conservada |
| `maintenance/audit-2026-12-10` | `c8ef5db` | 2026-12-10 | #52 (open) | `activa` | Baseline de auditoría integral 2026-12-10. | conservada |
| `maintenance/docs-truth-2026-12-10` | `5365705` | 2026-12-10 | #53 (open) | `activa` | Alineación del estado documental con la auditoría. | conservada |
| `maintenance/m4b-governance-2026-12-10` | `f6a66a2` | 2026-12-13 | #55 (open) | `activa` | CODEOWNERS y revisión de dependencias. | conservada |
| `qa/ensayo-conjunto-49be9b23` | `a1ae5ff` | 2026-12-13 | #101 (open) | `activa` | Ensayo conjunto de #74, #98, #99, #100 y #102. | conservada |
| `test/revision-es-49be9b23` | `c49e90d` | 2026-12-13 | #94 (open) | `activa` | Validación del procedimiento de revisión en español. | conservada |
| `feat/movement-destination-camera` | `0dd66b8` | 2026-12-14 | — | `en_curso` | Movimiento por destino y cámara. | conservada |
| `freebuff/da16c4b7011b6c548b26bcc8` | `959d37f` | 2026-12-17 | — | `en_curso` | Reloj continuo, siesta y reconciliación de staging. | conservada |
| `integrate/engineering-close-2026-12-17` | `9ed7115` | 2026-12-18 | — | `en_curso` | Cierre de ingeniería y reconciliación de staging (2026-12-17). | conservada |
| `dependabot/github_actions/actions/checkout-7.0.1` | `c93dffc` | 2026-12-13 | #85 (open) | `bot` | Trabajo con PR abierta. | conservada |
| `dependabot/github_actions/actions/setup-node-7.2.0` | `f40d1f1` | 2026-12-13 | #86 (open) | `bot` | Trabajo con PR abierta. | conservada |
| `dependabot/github_actions/actions/upload-artifact-7.0.2` | `927877c` | 2026-12-13 | #87 (open) | `bot` | Trabajo con PR abierta. | conservada |
| `dependabot/npm_and_yarn/eslint-10.16.0` | `003c2ff` | 2026-12-13 | #90 (open) | `bot` | Trabajo con PR abierta. | conservada |
| `dependabot/npm_and_yarn/globals-17.15.0` | `488f01a` | 2026-12-13 | #89 (open) | `bot` | Trabajo con PR abierta. | conservada |
| `dependabot/npm_and_yarn/jsdom-31.1.0` | `abd04b1` | 2026-12-13 | #84 (open) | `bot` | Trabajo con PR abierta. | conservada |
| `dependabot/npm_and_yarn/tools/economy-lab/types/node-26.6.12` | `7dea01b` | 2026-12-13 | #81 (open) | `bot` | Trabajo con PR abierta. | conservada |
| `dependabot/npm_and_yarn/tools/economy-lab/typescript-7.0.2` | `3ebb38b` | 2026-12-13 | #82 (open) | `bot` | Trabajo con PR abierta. | conservada |
| `dependabot/npm_and_yarn/vite-8.4.2` | `5d24879` | 2026-12-13 | #88 (open) | `bot` | Trabajo con PR abierta. | conservada |
| `dependabot/npm_and_yarn/vitest-4.1.11` | `b529272` | 2026-12-13 | #91 (open) | `bot` | Trabajo con PR abierta. | conservada |
| `dependabot/npm_and_yarn/vitest-5.1.2` | `236bed4` | 2026-12-13 | #83 (open) | `bot` | Trabajo con PR abierta. | conservada |

## 3. Detalle por rama

### `automation/guardian/main/ledger-dead-currency-check`

- **SHA original:** `8166f4f`
- **Fecha del último commit:** 2026-12-12
- **PR:** #66 (fusionada)
- **Categoría:** `integrada`
- **Aportación:** Eliminación de comprobación de divisa inalcanzable.
- **Cambios ya presentes en main:** sí, PR fusionada
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/automation__guardian__main__ledger-dead-currency-check/UNIQUE_FILES.md`
- **Estado:** PR #66 fusionada.
- **Autorización de borrado:** sí

### `ci/economy-world-lab`

- **SHA original:** `cc4c540`
- **Fecha del último commit:** 2026-12-13
- **PR:** #77 (fusionada)
- **Categoría:** `integrada`
- **Aportación:** Job de CI del laboratorio de economía viva.
- **Cambios ya presentes en main:** sí, PR fusionada
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/ci__economy-world-lab/UNIQUE_FILES.md`
- **Estado:** PR #77 fusionada.
- **Autorización de borrado:** sí

### `docs/agent-guide-full-implementation-mode`

- **SHA original:** `f7ef2aa`
- **Fecha del último commit:** 2026-12-06
- **PR:** #16 (fusionada)
- **Categoría:** `integrada`
- **Aportación:** Guía de agentes orientada a implementación.
- **Cambios ya presentes en main:** sí, PR fusionada
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/docs__agent-guide-full-implementation-mode/UNIQUE_FILES.md`
- **Estado:** PR #16 fusionada.
- **Autorización de borrado:** sí

### `docs/economy-ci-evidence`

- **SHA original:** `2cdd179`
- **Fecha del último commit:** 2026-12-13
- **PR:** #78 (fusionada)
- **Categoría:** `integrada`
- **Aportación:** Evidencia de CI del laboratorio económico.
- **Cambios ya presentes en main:** sí, PR fusionada
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/docs__economy-ci-evidence/UNIQUE_FILES.md`
- **Estado:** PR #78 fusionada.
- **Autorización de borrado:** sí

### `docs/final-status-2026-12-08`

- **SHA original:** `e5b7389`
- **Fecha del último commit:** 2026-12-08
- **PR:** #24 (fusionada)
- **Categoría:** `integrada`
- **Aportación:** Estado final del 2026-12-08.
- **Cambios ya presentes en main:** sí, PR fusionada
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/docs__final-status-2026-12-08/UNIQUE_FILES.md`
- **Estado:** PR #24 fusionada.
- **Autorización de borrado:** sí

### `docs/omega-economy-final-sha`

- **SHA original:** `ddf7d64`
- **Fecha del último commit:** 2026-12-13
- **PR:** #76 (fusionada)
- **Categoría:** `integrada`
- **Aportación:** SHA final de la integración OMEGA.
- **Cambios ya presentes en main:** sí, PR fusionada
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/docs__omega-economy-final-sha/UNIQUE_FILES.md`
- **Estado:** PR #76 fusionada.
- **Autorización de borrado:** sí

### `docs/omega-ii-close`

- **SHA original:** `a0b8db3`
- **Fecha del último commit:** 2026-12-14
- **PR:** #103 (fusionada)
- **Categoría:** `integrada`
- **Aportación:** Cierre documental de OMEGA II.
- **Cambios ya presentes en main:** sí, PR fusionada
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/docs__omega-ii-close/UNIQUE_FILES.md`
- **Estado:** PR #103 fusionada.
- **Autorización de borrado:** sí

### `feat/omega-economy`

- **SHA original:** `410b6fd`
- **Fecha del último commit:** 2026-12-13
- **PR:** #72 (fusionada)
- **Categoría:** `integrada`
- **Aportación:** Economía nacional viva, producción y empresas.
- **Cambios ya presentes en main:** sí, PR fusionada
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/feat__omega-economy/UNIQUE_FILES.md`
- **Estado:** PR #72 fusionada.
- **Autorización de borrado:** sí

### `feature/admin-chat-moderation-center`

- **SHA original:** `1c83e00`
- **Fecha del último commit:** 2026-12-18
- **PR:** #106 (fusionada)
- **Categoría:** `integrada`
- **Aportación:** Moderación de chat, canales, jugadores, seguridad y estado del mundo en /admin.
- **Cambios ya presentes en main:** sí, PR fusionada
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/feature__admin-chat-moderation-center/UNIQUE_FILES.md`
- **Estado:** PR #106 fusionada (árbol idéntico a main).
- **Autorización de borrado:** sí

### `feature/first-playable-place-interactions`

- **SHA original:** `15453d6`
- **Fecha del último commit:** 2026-12-13
- **PR:** #70 (fusionada)
- **Categoría:** `integrada`
- **Aportación:** Lugares interactivos con proximidad autoritativa.
- **Cambios ya presentes en main:** sí, PR fusionada
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/feature__first-playable-place-interactions/UNIQUE_FILES.md`
- **Estado:** PR #70 fusionada; `cameraView`/`routePlan` fueron sustituidos por `movementClient` y `placeInteraction` en main.
- **Autorización de borrado:** sí

### `feature/frontend-progressive-development`

- **SHA original:** `ecaeaa2`
- **Fecha del último commit:** 2026-12-13
- **PR:** #44 (fusionada)
- **Categoría:** `integrada`
- **Aportación:** Portal público, CMS, administración y componentes compartidos.
- **Cambios ya presentes en main:** sí, PR fusionada
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/feature__frontend-progressive-development/UNIQUE_FILES.md`
- **Estado:** PR #44 fusionada.
- **Autorización de borrado:** sí

### `feature/game-core-life-admin`

- **SHA original:** `d8e0c85`
- **Fecha del último commit:** 2026-12-08
- **PR:** #25 (fusionada)
- **Categoría:** `integrada`
- **Aportación:** Vida, siesta, NPC, misiones, eventos y social.
- **Cambios ya presentes en main:** sí, PR fusionada
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/feature__game-core-life-admin/UNIQUE_FILES.md`
- **Estado:** PR #25 fusionada.
- **Autorización de borrado:** sí

### `feature/national-territory-frontend`

- **SHA original:** `0c730a3`
- **Fecha del último commit:** 2026-12-11
- **PR:** #43 (fusionada)
- **Categoría:** `integrada`
- **Aportación:** Origen territorial íntegro, onboarding y escenas nacionales.
- **Cambios ya presentes en main:** sí, PR fusionada
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/feature__national-territory-frontend/UNIQUE_FILES.md`
- **Estado:** PR #43 fusionada.
- **Autorización de borrado:** sí

### `feature/notification-system-completion`

- **SHA original:** `0b24db6`
- **Fecha del último commit:** 2026-12-11
- **PR:** #39 (fusionada)
- **Categoría:** `integrada`
- **Aportación:** Centro de notificaciones NC-022 y teléfono de dos jugadores.
- **Cambios ya presentes en main:** sí, PR fusionada
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/feature__notification-system-completion/UNIQUE_FILES.md`
- **Estado:** PR #39 fusionada.
- **Autorización de borrado:** sí

### `feature/policy-engine`

- **SHA original:** `7640f19`
- **Fecha del último commit:** 2026-12-08
- **PR:** #27 (fusionada)
- **Categoría:** `integrada`
- **Aportación:** Motor de políticas versionado y explicable.
- **Cambios ya presentes en main:** sí, PR fusionada
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/feature__policy-engine/UNIQUE_FILES.md`
- **Estado:** PR #27 fusionada.
- **Autorización de borrado:** sí

### `feature/two-player-phone-experience`

- **SHA original:** `516330d`
- **Fecha del último commit:** 2026-12-09
- **PR:** #38 (fusionada)
- **Categoría:** `integrada`
- **Aportación:** Experiencia de dos jugadores con chat, bloqueo y privacidad.
- **Cambios ya presentes en main:** sí, PR fusionada
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/feature__two-player-phone-experience/UNIQUE_FILES.md`
- **Estado:** PR #38 fusionada.
- **Autorización de borrado:** sí

### `fix/economy-phone-hardening`

- **SHA original:** `4ac12fd`
- **Fecha del último commit:** 2026-12-14
- **PR:** #97 (fusionada)
- **Categoría:** `integrada`
- **Aportación:** Endurecimiento de ciclos, precios y pantallas económicas.
- **Cambios ya presentes en main:** sí, PR fusionada
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/fix__economy-phone-hardening/UNIQUE_FILES.md`
- **Estado:** PR #97 fusionada.
- **Autorización de borrado:** sí

### `freebuff/c40752bc38b7cb5f494e8167`

- **SHA original:** `a54d27a`
- **Fecha del último commit:** 2026-12-12
- **PR:** #69 (fusionada)
- **Categoría:** `integrada`
- **Aportación:** E2E de Chromium en cinco viewports.
- **Cambios ya presentes en main:** sí, PR fusionada
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/freebuff__c40752bc38b7cb5f494e8167/UNIQUE_FILES.md`
- **Estado:** PR #69 fusionada.
- **Autorización de borrado:** sí

### `integrate/44-portal`

- **SHA original:** `825ffe8`
- **Fecha del último commit:** 2026-12-11
- **PR:** #60 (fusionada)
- **Categoría:** `integrada`
- **Aportación:** Portal de #44 sobre el runtime.
- **Cambios ya presentes en main:** sí, PR fusionada
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/integrate__44-portal/UNIQUE_FILES.md`
- **Estado:** PR #60 fusionada.
- **Autorización de borrado:** sí

### `integration/verified-backend-foundation`

- **SHA original:** `8d2b1c7`
- **Fecha del último commit:** 2026-12-08
- **PR:** #23 (fusionada)
- **Categoría:** `integrada`
- **Aportación:** Base backend ejecutable con ledger endurecido.
- **Cambios ya presentes en main:** sí, PR fusionada
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/integration__verified-backend-foundation/UNIQUE_FILES.md`
- **Estado:** PR #23 fusionada.
- **Autorización de borrado:** sí

### `maintenance/security-baseline-2026-12-10`

- **SHA original:** `df63abd`
- **Fecha del último commit:** 2026-12-13
- **PR:** #54 (fusionada)
- **Categoría:** `integrada`
- **Aportación:** Baseline de seguridad y acciones fijadas.
- **Cambios ya presentes en main:** sí, PR fusionada
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/maintenance__security-baseline-2026-12-10/UNIQUE_FILES.md`
- **Estado:** PR #54 fusionada.
- **Autorización de borrado:** sí

### `automation/guardian/main/docs-truth-2026-12-11`

- **SHA original:** `4a45910`
- **Fecha del último commit:** 2026-12-11
- **PR:** #61 (closed)
- **Categoría:** `superada`
- **Aportación:** Corrección de estado documental del Guardián.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/automation__guardian__main__docs-truth-2026-12-11/UNIQUE_FILES.md`
- **Estado:** PR #61 cerrada sin fusionar; sus correcciones están en los documentos actuales de main.
- **Autorización de borrado:** sí

### `brand/official-palm-logo-2026-12-11`

- **SHA original:** `ffb1331`
- **Fecha del último commit:** 2026-12-11
- **PR:** —
- **Categoría:** `superada`
- **Aportación:** Rama de marca sin cambios propios.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/brand__official-palm-logo-2026-12-11/UNIQUE_FILES.md`
- **Estado:** Sin PR y sin diferencias respecto a su base; el logotipo oficial vive en main.
- **Autorización de borrado:** sí

### `dependabot/npm_and_yarn/multi-d1a076962d`

- **SHA original:** `911480a`
- **Fecha del último commit:** 2026-12-12
- **PR:** #58 (closed)
- **Categoría:** `superada`
- **Aportación:** Rama histórica.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/dependabot__npm_and_yarn__multi-d1a076962d/UNIQUE_FILES.md`
- **Estado:** Superada por la implementación actual.
- **Autorización de borrado:** sí

### `docs/world-movement-camera-continuous-time`

- **SHA original:** `1660727`
- **Fecha del último commit:** 2026-12-12
- **PR:** #71 (closed)
- **Categoría:** `superada`
- **Aportación:** Contrato de reloj continuo, movimiento por destino y cámara.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/docs__world-movement-camera-continuous-time/UNIQUE_FILES.md`
- **Estado:** PR #71 cerrada; el contrato vive en `docs/architecture/WORLD_MOVEMENT_CAMERA_AND_CONTINUOUS_TIME.md` de main.
- **Autorización de borrado:** sí

### `feat/multilevel-chat`

- **SHA original:** `123838e`
- **Fecha del último commit:** 2026-12-08
- **PR:** —
- **Categoría:** `superada`
- **Aportación:** Chat multinivel y moderación.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/feat__multilevel-chat/UNIQUE_FILES.md`
- **Estado:** Sin PR; el chat multinivel se integró mediante #34. Los archivos restantes son versiones antiguas de escena y borde.
- **Autorización de borrado:** sí

### `feat/p1-api-migrations-worker`

- **SHA original:** `ce11808`
- **Fecha del último commit:** 2026-12-07
- **PR:** #15 (open)
- **Categoría:** `superada`
- **Aportación:** API Fastify con migraciones y worker durable (P1).
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/feat__p1-api-migrations-worker/UNIQUE_FILES.md`
- **Estado:** PR #15 cerrada sin fusionar; superada por la base backend de #23 y el runtime actual.
- **Autorización de borrado:** sí

### `feature/economy-core`

- **SHA original:** `4899ba4`
- **Fecha del último commit:** 2026-12-07
- **PR:** #21 (closed)
- **Categoría:** `superada`
- **Aportación:** Núcleo contable autoritativo, CADECA y mercados.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/feature__economy-core/UNIQUE_FILES.md`
- **Estado:** PR #21 cerrada sin fusionar; la economía actual procede de #72 y OMEGA II.
- **Autorización de borrado:** sí

### `feature/economy-core-assembled`

- **SHA original:** `aae67b5`
- **Fecha del último commit:** 2026-12-07
- **PR:** —
- **Categoría:** `superada`
- **Aportación:** Ensamblado del núcleo económico.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/feature__economy-core-assembled/UNIQUE_FILES.md`
- **Estado:** Sin PR; superado por #21/#72. `currencies.ts` archivado como referencia.
- **Autorización de borrado:** sí

### `feature/foundation-phase1-runtime`

- **SHA original:** `ef69810`
- **Fecha del último commit:** 2026-12-05
- **PR:** #6 (closed)
- **Categoría:** `superada`
- **Aportación:** Núcleo de ejecución determinista de la Fase 1.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/feature__foundation-phase1-runtime/UNIQUE_FILES.md`
- **Estado:** PR #6 cerrada sin fusionar; superada por el runtime actual.
- **Autorización de borrado:** sí

### `feature/p2-account-auth-browser-e2e`

- **SHA original:** `9482d18`
- **Fecha del último commit:** 2026-12-07
- **PR:** #18 (closed)
- **Categoría:** `superada`
- **Aportación:** Identidad, sesiones y recorrido jugable (P2.1).
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/feature__p2-account-auth-browser-e2e/UNIQUE_FILES.md`
- **Estado:** PR #18 cerrada sin fusionar; integrada por la base de #23 y el portal actual.
- **Autorización de borrado:** sí

### `feature/p2-authoritative-player-movement`

- **SHA original:** `b6fe7dc`
- **Fecha del último commit:** 2026-12-07
- **PR:** #17 (closed)
- **Categoría:** `superada`
- **Aportación:** Movimiento autoritativo del jugador (P2).
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/feature__p2-authoritative-player-movement/UNIQUE_FILES.md`
- **Estado:** PR #17 cerrada sin fusionar; el movimiento actual vive en `services/api/src/movement.ts`.
- **Autorización de borrado:** sí

### `feature/phase-a-foundation`

- **SHA original:** `3d48639`
- **Fecha del último commit:** 2026-12-03
- **PR:** #1 (closed)
- **Categoría:** `superada`
- **Aportación:** Fundación inicial del repositorio.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/feature__phase-a-foundation/UNIQUE_FILES.md`
- **Estado:** PR #1 cerrada sin fusionar; absorbida por la base actual.
- **Autorización de borrado:** sí

### `freebuff/audit-probe`

- **SHA original:** `23c6473`
- **Fecha del último commit:** 2026-12-10
- **PR:** —
- **Categoría:** `superada`
- **Aportación:** Sonda de auditoría sin cambios propios.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/freebuff__audit-probe/UNIQUE_FILES.md`
- **Estado:** Sin PR; no aporta contenido.
- **Autorización de borrado:** sí

### `hardening/outbox-durable-lease-pg17`

- **SHA original:** `4703907`
- **Fecha del último commit:** 2026-12-05
- **PR:** #9 (closed)
- **Categoría:** `superada`
- **Aportación:** Lease durable del outbox con token de fencing.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/hardening__outbox-durable-lease-pg17/UNIQUE_FILES.md`
- **Estado:** PR #9 cerrada sin fusionar; superada por el runtime actual.
- **Autorización de borrado:** sí

### `hardening/outbox-lease-expiry-heartbeat`

- **SHA original:** `362d3c9`
- **Fecha del último commit:** 2026-12-06
- **PR:** #12 (closed)
- **Categoría:** `superada`
- **Aportación:** Lease del outbox acotado por reloj.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/hardening__outbox-lease-expiry-heartbeat/UNIQUE_FILES.md`
- **Estado:** PR #12 cerrada sin fusionar; superada por el runtime actual.
- **Autorización de borrado:** sí

### `hardening/runtime-pg17-evidence`

- **SHA original:** `487928c`
- **Fecha del último commit:** 2026-12-05
- **PR:** —
- **Categoría:** `superada`
- **Aportación:** Evidencia PG17 del runtime.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/hardening__runtime-pg17-evidence/UNIQUE_FILES.md`
- **Estado:** Sin PR; superada por los laboratorios actuales.
- **Autorización de borrado:** sí

### `infra/neon-cloudflare-foundation`

- **SHA original:** `8a52ab2`
- **Fecha del último commit:** 2026-12-04
- **PR:** #7 (closed)
- **Categoría:** `superada`
- **Aportación:** Preparación de Neon y Cloudflare.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/infra__neon-cloudflare-foundation/UNIQUE_FILES.md`
- **Estado:** PR #7 cerrada sin fusionar; el borde actual vive en `infrastructure/cloudflare` y la operación en `docs/operations`.
- **Autorización de borrado:** sí

### `probe/app-permissions`

- **SHA original:** `2b7341e`
- **Fecha del último commit:** 2026-12-07
- **PR:** —
- **Categoría:** `superada`
- **Aportación:** Sonda de permisos de aplicación.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 1 en `branches/probe__app-permissions/`
- **Inventario de archivos únicos:** `branches/probe__app-permissions/UNIQUE_FILES.md`
- **Estado:** Sin PR; experimento sin valor de producto.
- **Autorización de borrado:** sí

### `transport/sync-p2`

- **SHA original:** `24d80b3`
- **Fecha del último commit:** 2026-12-07
- **PR:** —
- **Categoría:** `superada`
- **Aportación:** Workflow de sincronización P2.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 1 en `branches/transport__sync-p2/`
- **Inventario de archivos únicos:** `branches/transport__sync-p2/UNIQUE_FILES.md`
- **Estado:** Sin PR; experimento de transporte sin valor de producto.
- **Autorización de borrado:** sí

### `transport/sync-p21`

- **SHA original:** `7da5425`
- **Fecha del último commit:** 2026-12-07
- **PR:** —
- **Categoría:** `superada`
- **Aportación:** Workflow de sincronización P2.1.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 1 en `branches/transport__sync-p21/`
- **Inventario de archivos únicos:** `branches/transport__sync-p21/UNIQUE_FILES.md`
- **Estado:** Sin PR; experimento de transporte sin valor de producto.
- **Autorización de borrado:** sí

### `feature/economy-lab-merge`

- **SHA original:** `f747ca1`
- **Fecha del último commit:** 2026-12-07
- **PR:** —
- **Categoría:** `archivada`
- **Aportación:** Laboratorio de simulación económica 1.1.0.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 2 en `branches/feature__economy-lab-merge/`
- **Inventario de archivos únicos:** `branches/feature__economy-lab-merge/UNIQUE_FILES.md`
- **Estado:** Sin PR; documentos 54 y 55 archivados aquí. Sustituido por `docs/economy/81_ECONOMY_SIMULATION_RESULTS.md`.
- **Autorización de borrado:** sí

### `governance/nc-reconciliation`

- **SHA original:** `641c4b8`
- **Fecha del último commit:** 2026-12-04
- **PR:** —
- **Categoría:** `archivada`
- **Aportación:** Reconciliación de decisiones NC.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 1 en `branches/governance__nc-reconciliation/`
- **Inventario de archivos únicos:** `branches/governance__nc-reconciliation/UNIQUE_FILES.md`
- **Estado:** Sin PR; documento archivado aquí.
- **Autorización de borrado:** sí

### `integration/notifications-phone`

- **SHA original:** `75411ec`
- **Fecha del último commit:** 2026-12-09
- **PR:** —
- **Categoría:** `archivada`
- **Aportación:** Identidad de barrio, visitas y bandeja de notificaciones.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 3 en `branches/integration__notifications-phone/`
- **Inventario de archivos únicos:** `branches/integration__notifications-phone/UNIQUE_FILES.md`
- **Estado:** Sin PR; el modelo de barrio fue sustituido por `neighborhood` y `placeInteraction`. Artefactos archivados aquí.
- **Autorización de borrado:** sí

### `maintenance/vitest-4-2026-12-10`

- **SHA original:** `a14ff97`
- **Fecha del último commit:** 2026-12-11
- **PR:** #57 (closed)
- **Categoría:** `archivada`
- **Aportación:** Actualización a Vitest 4 y evidencia M5.1.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 1 en `branches/maintenance__vitest-4-2026-12-10/`
- **Inventario de archivos únicos:** `branches/maintenance__vitest-4-2026-12-10/UNIQUE_FILES.md`
- **Estado:** PR #57 cerrada; main ya usa Vitest 4. Evidencia archivada aquí.
- **Autorización de borrado:** sí

### `transport/report`

- **SHA original:** `840cd01`
- **Fecha del último commit:** 2026-12-07
- **PR:** —
- **Categoría:** `archivada`
- **Aportación:** Informe de transporte P2.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 1 en `branches/transport__report/`
- **Inventario de archivos únicos:** `branches/transport__report/UNIQUE_FILES.md`
- **Estado:** Sin PR; evidencia archivada.
- **Autorización de borrado:** sí

### `art/visual-foundation-pack-2026-12-04`

- **SHA original:** `dd7a20e`
- **Fecha del último commit:** 2026-12-06
- **PR:** #2 (open)
- **Categoría:** `activa`
- **Aportación:** Lote visual 1: identidad, iconos, sprites, tilesets, clima, marketing y marca (890 archivos).
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 36 en `branches/art__visual-foundation-pack-2026-12-04/`
- **Inventario de archivos únicos:** `branches/art__visual-foundation-pack-2026-12-04/UNIQUE_FILES.md`
- **Estado:** PR #2 abierta. Catálogo, guía visual y documentación archivados aquí; binarios preservados en la rama y en la etiqueta de archivo. Licencia de publicación pendiente (gate F0-003).
- **Autorización de borrado:** no

### `audit/assets-review-2026-12-11`

- **SHA original:** `4593b73`
- **Fecha del último commit:** 2026-12-13
- **PR:** #59 (open)
- **Categoría:** `activa`
- **Aportación:** Auditoría integral del pack visual de #2 y herramientas Python reproducibles.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 12 en `branches/audit__assets-review-2026-12-11/`
- **Inventario de archivos únicos:** `branches/audit__assets-review-2026-12-11/UNIQUE_FILES.md`
- **Estado:** PR #59 abierta. Informe, manifiesto y herramientas archivados aquí.
- **Autorización de borrado:** no

### `coderabbit/coderabbit-review-config/6020da08`

- **SHA original:** `7032913`
- **Fecha del último commit:** 2026-12-13
- **PR:** #68 (open)
- **Categoría:** `activa`
- **Aportación:** Configuración de CodeRabbit en español.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 1 en `branches/coderabbit__coderabbit-review-config__6020da08/`
- **Inventario de archivos únicos:** `branches/coderabbit__coderabbit-review-config__6020da08/UNIQUE_FILES.md`
- **Estado:** PR #68 abierta; `.coderabbit.yaml` archivado aquí.
- **Autorización de borrado:** no

### `coderabbit/complete-portal-integration-validation/c23aed77`

- **SHA original:** `eae9099`
- **Fecha del último commit:** 2026-12-13
- **PR:** #98 (open)
- **Categoría:** `activa`
- **Aportación:** Validación QA de la integración del portal y metabolismo.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 16 en `branches/coderabbit__complete-portal-integration-validation__c23aed77/`
- **Inventario de archivos únicos:** `branches/coderabbit__complete-portal-integration-validation__c23aed77/UNIQUE_FILES.md`
- **Estado:** PR #98 abierta.
- **Autorización de borrado:** no

### `coderabbit/consolidacion-integral-main/49be9b23`

- **SHA original:** `aa0dcb1`
- **Fecha del último commit:** 2026-12-13
- **PR:** #74 (open), #73 (fusionada)
- **Categoría:** `activa`
- **Aportación:** Consolidación de metabolismo, instituciones, misiones y OMEGA.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 16 en `branches/coderabbit__consolidacion-integral-main__49be9b23/`
- **Inventario de archivos únicos:** `branches/coderabbit__consolidacion-integral-main__49be9b23/UNIQUE_FILES.md`
- **Estado:** PR #74 abierta. Sustituye a #40, #41 y #65 en la práctica.
- **Autorización de borrado:** no

### `coderabbit/review-game-and-moderation-prs/a25ae570`

- **SHA original:** `d4709f1`
- **Fecha del último commit:** 2026-12-18
- **PR:** #107 (open)
- **Categoría:** `activa`
- **Aportación:** Revisión de juego y moderación sobre #105.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 11 en `branches/coderabbit__review-game-and-moderation-prs__a25ae570/`
- **Inventario de archivos únicos:** `branches/coderabbit__review-game-and-moderation-prs__a25ae570/UNIQUE_FILES.md`
- **Estado:** PR #107 abierta.
- **Autorización de borrado:** no

### `docs/cubita-reference-life-phone-loading`

- **SHA original:** `e9c4e65`
- **Fecha del último commit:** 2026-12-18
- **PR:** #104 (open)
- **Categoría:** `activa`
- **Aportación:** Gobernanza documental y fuente de verdad.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 1 en `branches/docs__cubita-reference-life-phone-loading/`
- **Inventario de archivos únicos:** `branches/docs__cubita-reference-life-phone-loading/UNIQUE_FILES.md`
- **Estado:** PR #104 abierta.
- **Autorización de borrado:** no

### `docs/daily-review-2026-12-06`

- **SHA original:** `682988c`
- **Fecha del último commit:** 2026-12-06
- **PR:** #13 (open)
- **Categoría:** `activa`
- **Aportación:** Revisión diaria del repositorio (2026-12-06).
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/docs__daily-review-2026-12-06/UNIQUE_FILES.md`
- **Estado:** PR #13 abierta; documento histórico sin conflicto.
- **Autorización de borrado:** no

### `docs/daily-review-2026-12-07`

- **SHA original:** `8ecc8c5`
- **Fecha del último commit:** 2026-12-07
- **PR:** #20 (open)
- **Categoría:** `activa`
- **Aportación:** Revisión diaria del repositorio (2026-12-07).
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/docs__daily-review-2026-12-07/UNIQUE_FILES.md`
- **Estado:** PR #20 abierta; documento histórico sin conflicto.
- **Autorización de borrado:** no

### `docs/national-economy-world-foundation`

- **SHA original:** `a51e317`
- **Fecha del último commit:** 2026-12-04
- **PR:** #5 (open)
- **Categoría:** `activa`
- **Aportación:** Fundación de economía nacional viva y motores (docs 54-57).
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 4 en `branches/docs__national-economy-world-foundation/`
- **Inventario de archivos únicos:** `branches/docs__national-economy-world-foundation/UNIQUE_FILES.md`
- **Estado:** PR #5 abierta; documentos archivados aquí.
- **Autorización de borrado:** no

### `docs/provincial-institutions-and-release-roadmap`

- **SHA original:** `c0f453b`
- **Fecha del último commit:** 2026-12-05
- **PR:** #8 (open)
- **Categoría:** `activa`
- **Aportación:** Gobernanza provincial, banca y roadmap de lanzamiento (docs 63-65).
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 3 en `branches/docs__provincial-institutions-and-release-roadmap/`
- **Inventario de archivos únicos:** `branches/docs__provincial-institutions-and-release-roadmap/UNIQUE_FILES.md`
- **Estado:** PR #8 abierta; documentos archivados aquí.
- **Autorización de borrado:** no

### `feat/asset-pack-integration-2026-12-12`

- **SHA original:** `37552b4`
- **Fecha del último commit:** 2026-12-11
- **PR:** #64 (open)
- **Categoría:** `activa`
- **Aportación:** Integración del pack visual de #2 en `apps/web/asset-pack`.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 6 en `branches/feat__asset-pack-integration-2026-12-12/`
- **Inventario de archivos únicos:** `branches/feat__asset-pack-integration-2026-12-12/UNIQUE_FILES.md`
- **Estado:** PR #64 abierta. Manifiestos y documentación archivados; binarios en la rama.
- **Autorización de borrado:** no

### `feat/econ-politicas-test-only-49be9b23`

- **SHA original:** `aa38933`
- **Fecha del último commit:** 2026-12-13
- **PR:** #93 (open)
- **Categoría:** `activa`
- **Aportación:** Reglas ECON-101-106 y ensayo de tensiones TEST_ONLY.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 1 en `branches/feat__econ-politicas-test-only-49be9b23/`
- **Inventario de archivos únicos:** `branches/feat__econ-politicas-test-only-49be9b23/UNIQUE_FILES.md`
- **Estado:** PR #93 abierta.
- **Autorización de borrado:** no

### `feat/kernel-delivery-schema`

- **SHA original:** `dcb45f9`
- **Fecha del último commit:** 2026-12-08
- **PR:** #26 (open)
- **Categoría:** `activa`
- **Aportación:** Esquema durable de entregas de eventos del kernel.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/feat__kernel-delivery-schema/UNIQUE_FILES.md`
- **Estado:** PR #26 abierta.
- **Autorización de borrado:** no

### `feat/kernel-entregas-runtime-49be9b23`

- **SHA original:** `ef0a90f`
- **Fecha del último commit:** 2026-12-13
- **PR:** #80 (open)
- **Categoría:** `activa`
- **Aportación:** Entregas durables sobre runtime_events.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 2 en `branches/feat__kernel-entregas-runtime-49be9b23/`
- **Inventario de archivos únicos:** `branches/feat__kernel-entregas-runtime-49be9b23/UNIQUE_FILES.md`
- **Estado:** PR #80 abierta.
- **Autorización de borrado:** no

### `feat/motor-geografico-sin-datos-49be9b23`

- **SHA original:** `547367d`
- **Fecha del último commit:** 2026-12-13
- **PR:** #79 (open)
- **Categoría:** `activa`
- **Aportación:** Motor geográfico y contratos de escenas sin distribuir datos.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 22 en `branches/feat__motor-geografico-sin-datos-49be9b23/`
- **Inventario de archivos únicos:** `branches/feat__motor-geografico-sin-datos-49be9b23/UNIQUE_FILES.md`
- **Estado:** PR #79 abierta.
- **Autorización de borrado:** no

### `feat/national-geography-foundation`

- **SHA original:** `a2c7c4d`
- **Fecha del último commit:** 2026-12-14
- **PR:** #75 (open)
- **Categoría:** `activa`
- **Aportación:** Geografía nacional: núcleo geoespacial y piloto de Camagüey.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 36 en `branches/feat__national-geography-foundation/`
- **Inventario de archivos únicos:** `branches/feat__national-geography-foundation/UNIQUE_FILES.md`
- **Estado:** PR #75 abierta. Documentación archivada; datos OSM no se duplican.
- **Autorización de borrado:** no

### `feat/npc-propuestas-49be9b23`

- **SHA original:** `033871e`
- **Fecha del último commit:** 2026-12-13
- **PR:** #92 (open)
- **Categoría:** `activa`
- **Aportación:** Propuestas NPC trazables sin efectos económicos.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 3 en `branches/feat__npc-propuestas-49be9b23/`
- **Inventario de archivos únicos:** `branches/feat__npc-propuestas-49be9b23/UNIQUE_FILES.md`
- **Estado:** PR #92 abierta.
- **Autorización de borrado:** no

### `feature/economy-simulation-lab`

- **SHA original:** `92695e2`
- **Fecha del último commit:** 2026-12-04
- **PR:** #4 (open)
- **Categoría:** `activa`
- **Aportación:** Laboratorio de simulación económica 1.1.0.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 2 en `branches/feature__economy-simulation-lab/`
- **Inventario de archivos únicos:** `branches/feature__economy-simulation-lab/UNIQUE_FILES.md`
- **Estado:** PR #4 abierta; documentos archivados aquí.
- **Autorización de borrado:** no

### `feature/metabolism-nutrition`

- **SHA original:** `b3a3e51`
- **Fecha del último commit:** 2026-12-09
- **PR:** #40 (open)
- **Categoría:** `activa`
- **Aportación:** Metabolismo, alimentación real e instituciones.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 6 en `branches/feature__metabolism-nutrition/`
- **Inventario de archivos únicos:** `branches/feature__metabolism-nutrition/UNIQUE_FILES.md`
- **Estado:** PR #40 abierta; su contenido está recogido en #74. Documentación archivada aquí.
- **Autorización de borrado:** no

### `feature/mission-windows-tutorial`

- **SHA original:** `9b49f57`
- **Fecha del último commit:** 2026-12-10
- **PR:** #41 (open)
- **Categoría:** `activa`
- **Aportación:** Ventanas temporales de misión, catálogo tutorial y comida.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 8 en `branches/feature__mission-windows-tutorial/`
- **Inventario de archivos únicos:** `branches/feature__mission-windows-tutorial/UNIQUE_FILES.md`
- **Estado:** PR #41 abierta; su contenido está recogido en #74. Documentación archivada aquí.
- **Autorización de borrado:** no

### `feature/phase-6-npc-ai`

- **SHA original:** `7f4d215`
- **Fecha del último commit:** 2026-12-10
- **PR:** #42 (open)
- **Categoría:** `activa`
- **Aportación:** Fase 6 NPC: percepción, agregado, producción y gobierno.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 1 en `branches/feature__phase-6-npc-ai/`
- **Inventario de archivos únicos:** `branches/feature__phase-6-npc-ai/UNIQUE_FILES.md`
- **Estado:** PR #42 abierta; código conservado en la rama.
- **Autorización de borrado:** no

### `feature/ui-002-notification-queue-management`

- **SHA original:** `0da9d92`
- **Fecha del último commit:** 2026-12-07
- **PR:** #14 (open)
- **Categoría:** `activa`
- **Aportación:** Gestión de cola de notificaciones UI-002.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 2 en `branches/feature__ui-002-notification-queue-management/`
- **Inventario de archivos únicos:** `branches/feature__ui-002-notification-queue-management/UNIQUE_FILES.md`
- **Estado:** PR #14 abierta; documento archivado aquí.
- **Autorización de borrado:** no

### `feature/web-visual-notifications`

- **SHA original:** `df38430`
- **Fecha del último commit:** 2026-12-06
- **PR:** #11 (open)
- **Categoría:** `activa`
- **Aportación:** Sistema reutilizable de notificaciones visuales.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 1 en `branches/feature__web-visual-notifications/`
- **Inventario de archivos únicos:** `branches/feature__web-visual-notifications/UNIQUE_FILES.md`
- **Estado:** PR #11 abierta; documento archivado aquí.
- **Autorización de borrado:** no

### `feature/world-content-registry`

- **SHA original:** `e2b5ee8`
- **Fecha del último commit:** 2026-12-10
- **PR:** #37 (open)
- **Categoría:** `activa`
- **Aportación:** Registro v2 de contenido del mundo y pack nacional.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 1 en `branches/feature__world-content-registry/`
- **Inventario de archivos únicos:** `branches/feature__world-content-registry/UNIQUE_FILES.md`
- **Estado:** PR #37 abierta.
- **Autorización de borrado:** no

### `feature/world-kernel-foundation`

- **SHA original:** `c617e13`
- **Fecha del último commit:** 2026-12-08
- **PR:** #19 (open)
- **Categoría:** `activa`
- **Aportación:** Fundación de integración del World Kernel y entregas durables.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 1 en `branches/feature__world-kernel-foundation/`
- **Inventario de archivos únicos:** `branches/feature__world-kernel-foundation/UNIQUE_FILES.md`
- **Estado:** PR #19 abierta; documento 65 archivado aquí.
- **Autorización de borrado:** no

### `fix/acceso-movil-49be9b23`

- **SHA original:** `ff810bf`
- **Fecha del último commit:** 2026-12-13
- **PR:** #99 (open)
- **Categoría:** `activa`
- **Aportación:** Formulario de acceso visible desde la primera pantalla móvil.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/fix__acceso-movil-49be9b23/UNIQUE_FILES.md`
- **Estado:** PR #99 abierta.
- **Autorización de borrado:** no

### `fix/relevo-ticks-49be9b23`

- **SHA original:** `5ace6f5`
- **Fecha del último commit:** 2026-12-13
- **PR:** #100 (open)
- **Categoría:** `activa`
- **Aportación:** Detección de ticks heredados en conflicto.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 16 en `branches/fix__relevo-ticks-49be9b23/`
- **Inventario de archivos únicos:** `branches/fix__relevo-ticks-49be9b23/UNIQUE_FILES.md`
- **Estado:** PR #100 abierta.
- **Autorización de borrado:** no

### `fix/telefono-accesible-49be9b23`

- **SHA original:** `4e4e896`
- **Fecha del último commit:** 2026-12-13
- **PR:** #102 (open)
- **Categoría:** `activa`
- **Aportación:** Accesibilidad del teléfono: foco y contraste.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 16 en `branches/fix__telefono-accesible-49be9b23/`
- **Inventario de archivos únicos:** `branches/fix__telefono-accesible-49be9b23/UNIQUE_FILES.md`
- **Estado:** PR #102 abierta.
- **Autorización de borrado:** no

### `fix/worker-cobertura-utc-49be9b23`

- **SHA original:** `743f68b`
- **Fecha del último commit:** 2026-12-13
- **PR:** #96 (open)
- **Categoría:** `activa`
- **Aportación:** Evidencia diaria continua del worker.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 15 en `branches/fix__worker-cobertura-utc-49be9b23/`
- **Inventario de archivos únicos:** `branches/fix__worker-cobertura-utc-49be9b23/UNIQUE_FILES.md`
- **Estado:** PR #96 abierta.
- **Autorización de borrado:** no

### `fix/worker-reintento-tick-49be9b23`

- **SHA original:** `0483739`
- **Fecha del último commit:** 2026-12-13
- **PR:** #95 (open)
- **Categoría:** `activa`
- **Aportación:** Recuperación de world.tick ante fallo de inserción.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 14 en `branches/fix__worker-reintento-tick-49be9b23/`
- **Inventario de archivos únicos:** `branches/fix__worker-reintento-tick-49be9b23/UNIQUE_FILES.md`
- **Estado:** PR #95 abierta.
- **Autorización de borrado:** no

### `integrate/40-metabolism`

- **SHA original:** `809b587`
- **Fecha del último commit:** 2026-12-13
- **PR:** #65 (open)
- **Categoría:** `activa`
- **Aportación:** Integración de metabolismo, alimentación e instituciones.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 9 en `branches/integrate__40-metabolism/`
- **Inventario de archivos únicos:** `branches/integrate__40-metabolism/UNIQUE_FILES.md`
- **Estado:** PR #65 abierta; contenido recogido en #74.
- **Autorización de borrado:** no

### `integration/omega-0030-49be9b23`

- **SHA original:** `97d7c3e`
- **Fecha del último commit:** 2026-12-18
- **PR:** #105 (open)
- **Categoría:** `activa`
- **Aportación:** Integración 0030: continuidad de OMEGA II y arranque sin siembra.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 6 en `branches/integration__omega-0030-49be9b23/`
- **Inventario de archivos únicos:** `branches/integration__omega-0030-49be9b23/UNIQUE_FILES.md`
- **Estado:** PR #105 abierta.
- **Autorización de borrado:** no

### `maintenance/audit-2026-12-10`

- **SHA original:** `c8ef5db`
- **Fecha del último commit:** 2026-12-10
- **PR:** #52 (open)
- **Categoría:** `activa`
- **Aportación:** Baseline de auditoría integral 2026-12-10.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 5 en `branches/maintenance__audit-2026-12-10/`
- **Inventario de archivos únicos:** `branches/maintenance__audit-2026-12-10/UNIQUE_FILES.md`
- **Estado:** PR #52 abierta; documentos archivados aquí.
- **Autorización de borrado:** no

### `maintenance/docs-truth-2026-12-10`

- **SHA original:** `5365705`
- **Fecha del último commit:** 2026-12-10
- **PR:** #53 (open)
- **Categoría:** `activa`
- **Aportación:** Alineación del estado documental con la auditoría.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 7 en `branches/maintenance__docs-truth-2026-12-10/`
- **Inventario de archivos únicos:** `branches/maintenance__docs-truth-2026-12-10/UNIQUE_FILES.md`
- **Estado:** PR #53 abierta; documentos archivados aquí.
- **Autorización de borrado:** no

### `maintenance/m4b-governance-2026-12-10`

- **SHA original:** `f6a66a2`
- **Fecha del último commit:** 2026-12-13
- **PR:** #55 (open)
- **Categoría:** `activa`
- **Aportación:** CODEOWNERS y revisión de dependencias.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 2 en `branches/maintenance__m4b-governance-2026-12-10/`
- **Inventario de archivos únicos:** `branches/maintenance__m4b-governance-2026-12-10/UNIQUE_FILES.md`
- **Estado:** PR #55 abierta; archivos archivados aquí.
- **Autorización de borrado:** no

### `qa/ensayo-conjunto-49be9b23`

- **SHA original:** `a1ae5ff`
- **Fecha del último commit:** 2026-12-13
- **PR:** #101 (open)
- **Categoría:** `activa`
- **Aportación:** Ensayo conjunto de #74, #98, #99, #100 y #102.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 16 en `branches/qa__ensayo-conjunto-49be9b23/`
- **Inventario de archivos únicos:** `branches/qa__ensayo-conjunto-49be9b23/UNIQUE_FILES.md`
- **Estado:** PR #101 abierta.
- **Autorización de borrado:** no

### `test/revision-es-49be9b23`

- **SHA original:** `c49e90d`
- **Fecha del último commit:** 2026-12-13
- **PR:** #94 (open)
- **Categoría:** `activa`
- **Aportación:** Validación del procedimiento de revisión en español.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 1 en `branches/test__revision-es-49be9b23/`
- **Inventario de archivos únicos:** `branches/test__revision-es-49be9b23/UNIQUE_FILES.md`
- **Estado:** PR #94 abierta.
- **Autorización de borrado:** no

### `feat/movement-destination-camera`

- **SHA original:** `0dd66b8`
- **Fecha del último commit:** 2026-12-14
- **PR:** —
- **Categoría:** `en_curso`
- **Aportación:** Movimiento por destino y cámara.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/feat__movement-destination-camera/UNIQUE_FILES.md`
- **Estado:** Sin PR; trabajo reciente de la línea de movimiento. Se conserva la rama.
- **Autorización de borrado:** no

### `freebuff/da16c4b7011b6c548b26bcc8`

- **SHA original:** `959d37f`
- **Fecha del último commit:** 2026-12-17
- **PR:** —
- **Categoría:** `en_curso`
- **Aportación:** Reloj continuo, siesta y reconciliación de staging.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 5 en `branches/freebuff__da16c4b7011b6c548b26bcc8/`
- **Inventario de archivos únicos:** `branches/freebuff__da16c4b7011b6c548b26bcc8/UNIQUE_FILES.md`
- **Estado:** Sin PR; trabajo reciente en curso. Se conserva la rama.
- **Autorización de borrado:** no

### `integrate/engineering-close-2026-12-17`

- **SHA original:** `9ed7115`
- **Fecha del último commit:** 2026-12-18
- **PR:** —
- **Categoría:** `en_curso`
- **Aportación:** Cierre de ingeniería y reconciliación de staging (2026-12-17).
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** 4 en `branches/integrate__engineering-close-2026-12-17/`
- **Inventario de archivos únicos:** `branches/integrate__engineering-close-2026-12-17/UNIQUE_FILES.md`
- **Estado:** Sin PR; trabajo reciente en curso. Se conserva la rama.
- **Autorización de borrado:** no

### `dependabot/github_actions/actions/checkout-7.0.1`

- **SHA original:** `c93dffc`
- **Fecha del último commit:** 2026-12-13
- **PR:** #85 (open)
- **Categoría:** `bot`
- **Aportación:** Trabajo con PR abierta.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/dependabot__github_actions__actions__checkout-7.0.1/UNIQUE_FILES.md`
- **Estado:** Se conserva la rama.
- **Autorización de borrado:** no

### `dependabot/github_actions/actions/setup-node-7.2.0`

- **SHA original:** `f40d1f1`
- **Fecha del último commit:** 2026-12-13
- **PR:** #86 (open)
- **Categoría:** `bot`
- **Aportación:** Trabajo con PR abierta.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/dependabot__github_actions__actions__setup-node-7.2.0/UNIQUE_FILES.md`
- **Estado:** Se conserva la rama.
- **Autorización de borrado:** no

### `dependabot/github_actions/actions/upload-artifact-7.0.2`

- **SHA original:** `927877c`
- **Fecha del último commit:** 2026-12-13
- **PR:** #87 (open)
- **Categoría:** `bot`
- **Aportación:** Trabajo con PR abierta.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/dependabot__github_actions__actions__upload-artifact-7.0.2/UNIQUE_FILES.md`
- **Estado:** Se conserva la rama.
- **Autorización de borrado:** no

### `dependabot/npm_and_yarn/eslint-10.16.0`

- **SHA original:** `003c2ff`
- **Fecha del último commit:** 2026-12-13
- **PR:** #90 (open)
- **Categoría:** `bot`
- **Aportación:** Trabajo con PR abierta.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/dependabot__npm_and_yarn__eslint-10.16.0/UNIQUE_FILES.md`
- **Estado:** Se conserva la rama.
- **Autorización de borrado:** no

### `dependabot/npm_and_yarn/globals-17.15.0`

- **SHA original:** `488f01a`
- **Fecha del último commit:** 2026-12-13
- **PR:** #89 (open)
- **Categoría:** `bot`
- **Aportación:** Trabajo con PR abierta.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/dependabot__npm_and_yarn__globals-17.15.0/UNIQUE_FILES.md`
- **Estado:** Se conserva la rama.
- **Autorización de borrado:** no

### `dependabot/npm_and_yarn/jsdom-31.1.0`

- **SHA original:** `abd04b1`
- **Fecha del último commit:** 2026-12-13
- **PR:** #84 (open)
- **Categoría:** `bot`
- **Aportación:** Trabajo con PR abierta.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/dependabot__npm_and_yarn__jsdom-31.1.0/UNIQUE_FILES.md`
- **Estado:** Se conserva la rama.
- **Autorización de borrado:** no

### `dependabot/npm_and_yarn/tools/economy-lab/types/node-26.6.12`

- **SHA original:** `7dea01b`
- **Fecha del último commit:** 2026-12-13
- **PR:** #81 (open)
- **Categoría:** `bot`
- **Aportación:** Trabajo con PR abierta.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/dependabot__npm_and_yarn__tools__economy-lab__types__node-26.6.12/UNIQUE_FILES.md`
- **Estado:** Se conserva la rama.
- **Autorización de borrado:** no

### `dependabot/npm_and_yarn/tools/economy-lab/typescript-7.0.2`

- **SHA original:** `3ebb38b`
- **Fecha del último commit:** 2026-12-13
- **PR:** #82 (open)
- **Categoría:** `bot`
- **Aportación:** Trabajo con PR abierta.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/dependabot__npm_and_yarn__tools__economy-lab__typescript-7.0.2/UNIQUE_FILES.md`
- **Estado:** Se conserva la rama.
- **Autorización de borrado:** no

### `dependabot/npm_and_yarn/vite-8.4.2`

- **SHA original:** `5d24879`
- **Fecha del último commit:** 2026-12-13
- **PR:** #88 (open)
- **Categoría:** `bot`
- **Aportación:** Trabajo con PR abierta.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/dependabot__npm_and_yarn__vite-8.4.2/UNIQUE_FILES.md`
- **Estado:** Se conserva la rama.
- **Autorización de borrado:** no

### `dependabot/npm_and_yarn/vitest-4.1.11`

- **SHA original:** `b529272`
- **Fecha del último commit:** 2026-12-13
- **PR:** #91 (open)
- **Categoría:** `bot`
- **Aportación:** Trabajo con PR abierta.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/dependabot__npm_and_yarn__vitest-4.1.11/UNIQUE_FILES.md`
- **Estado:** Se conserva la rama.
- **Autorización de borrado:** no

### `dependabot/npm_and_yarn/vitest-5.1.2`

- **SHA original:** `236bed4`
- **Fecha del último commit:** 2026-12-13
- **PR:** #83 (open)
- **Categoría:** `bot`
- **Aportación:** Trabajo con PR abierta.
- **Cambios ya presentes en main:** no verificables como tales
- **Archivos conservados literalmente:** ninguno (solo inventario de blobs)
- **Inventario de archivos únicos:** `branches/dependabot__npm_and_yarn__vitest-5.1.2/UNIQUE_FILES.md`
- **Estado:** Se conserva la rama.
- **Autorización de borrado:** no
