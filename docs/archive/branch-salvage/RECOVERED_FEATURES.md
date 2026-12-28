# Funcionalidades y materiales recuperados

Registro de todo lo que aportaban las ramas históricas, dónde queda conservado y
qué se hizo con ello. La columna **Estado** usa los estados del `AGENT_GUIDE`:
`INTEGRADA`, `ARCHIVADA`, `SUPERADA`, `ACTIVA`, `DESCARTADA`.

## 1. Resumen

| Tema | Ramas de origen | Ubicación del material | Estado |
|---|---|---|---|
| Pack visual y marca | `art/visual-foundation-pack-2026-12-04` | `branches/art__visual-foundation-pack-2026-12-04/` + etiqueta | ACTIVA (PR #2) |
| Auditoría de assets | `audit/assets-review-2026-12-11` | `branches/audit__assets-review-2026-12-11/` | ACTIVA (PR #59) |
| Integración del pack en web | `feat/asset-pack-integration-2026-12-12` | `branches/feat__asset-pack-integration-2026-12-12/` | ACTIVA (PR #64) |
| Geografía nacional | `feat/national-geography-foundation`, `feat/motor-geografico-sin-datos-49be9b23` | `branches/feat__national-geography-foundation/` | ACTIVA (PR #75, #79) |
| Laboratorio económico | `feature/economy-simulation-lab`, `feature/economy-lab-merge`, `docs/national-economy-world-foundation` | `branches/*/docs/economy/` | ARCHIVADA / ACTIVA (PR #4, #5) |
| Metabolismo, instituciones y misiones | `feature/metabolism-nutrition`, `feature/mission-windows-tutorial`, `integrate/40-metabolism`, `coderabbit/consolidacion-integral-main/49be9b23` | `branches/*/docs/` | ACTIVA (PR #40, #41, #65, #74) |
| NPC Fase 6 | `feature/phase-6-npc-ai` | `branches/feature__phase-6-npc-ai/` | ACTIVA (PR #42) |
| Entregas durables del kernel | `feature/world-kernel-foundation`, `feat/kernel-delivery-schema`, `feat/kernel-entregas-runtime-49be9b23` | `branches/*/docs/implementation/65_EVENT_BUS_PERSISTENCE.md` | ACTIVA (PR #19, #26, #80) |
| Propuestas NPC | `feat/npc-propuestas-49be9b23` | `branches/feat__npc-propuestas-49be9b23/` | ACTIVA (PR #92) |
| Políticas económicas TEST_ONLY | `feat/econ-politicas-test-only-49be9b23` | `branches/feat__econ-politicas-test-only-49be9b23/` | ACTIVA (PR #93) |
| Gobernanza y auditoría | `maintenance/audit-2026-12-10`, `maintenance/docs-truth-2026-12-10`, `maintenance/m4b-governance-2026-12-10`, `governance/nc-reconciliation` | `branches/*/docs/audit/`, `branches/governance__nc-reconciliation/` | ACTIVA / ARCHIVADA |
| Notificaciones UI | `feature/web-visual-notifications`, `feature/ui-002-notification-queue-management` | `branches/*/docs/implementation/NOTIFICATIONS_UI.md` | ACTIVA (PR #11, #14) |
| Identidad de barrio | `integration/notifications-phone` | `branches/integration__notifications-phone/` | ARCHIVADA (sustituida) |
| Movimiento por destino y cámara | `feat/movement-destination-camera`, `feature/first-playable-place-interactions` | `branches/feature__first-playable-place-interactions/` | EN CURSO / SUPERADA |
| Chat multinivel | `feat/multilevel-chat` | `branches/feat__multilevel-chat/` | SUPERADA (chat en main desde #34) |
| Revisión en español (CodeRabbit) | `coderabbit/coderabbit-review-config/6020da08`, `test/revision-es-49be9b23` | `branches/*/.coderabbit.yaml` | ACTIVA (PR #68, #94) |
| Base backend y P1/P2 | `feature/phase-a-foundation`, `feature/foundation-phase1-runtime`, `infra/neon-cloudflare-foundation`, `hardening/outbox-*`, `feature/p2-*` | `branches/*/UNIQUE_FILES.md` | SUPERADA |
| Experimentos de transporte y sondas | `transport/*`, `probe/app-permissions` | `branches/transport__*`, `branches/probe__app-permissions/` | DESCARTADA |

## 2. Detalle

### 2.1 Pack visual y marca

La rama `art/visual-foundation-pack-2026-12-04` (PR #2, `dd7a20e`) aporta 890
archivos: iconos, kit 9-slice, props urbanos, emotes, viento, clima, marketing,
logotipo y muestras maestras, además de 12 documentos de dirección de arte.

- **Conservado aquí:** `docs/art/` completo (dirección, guía de estilo,
  especificación de sprites, referencias cubanas, mockups de UI, auditoría
  visual) y el catálogo `assets/catalog/ASSET_CATALOG.json`.
- **No duplicado:** los 852 binarios (≈3,5 MB). Quedan en la etiqueta
  `archive/art/visual-foundation-pack-2026-12-04` y en la PR #2.
- **Motivo:** la licencia de publicación externa sigue pendiente (gate F0-003).
  La auditoría independiente lo confirma en
  `branches/audit__assets-review-2026-12-11/docs/art/ASSET_AUDIT_2026-12-11.md`.

Hallazgos de la auditoría que deben guiar la integración futura:

- 844 recursos registrados, con hashes reproducibles y sin archivos corruptos.
- 383 recursos aptos para integración interna; 190 necesitan corrección; 186
  pendientes de revisión humana; 18 deben recrearse; 67 se rechazan.
- Los 5 NPC de producción son recolores de una misma silueta.
- El primer barrio jugable no tiene prefabs de bodega, consultorio, escuela,
  parque, mercado ni delegación.

### 2.2 Auditoría y herramientas de assets

La rama `audit/assets-review-2026-12-11` (PR #59) aporta un pipeline Python
reproducible: `audit_assets.py`, `validate_manifest.py`, `provenance.py`,
`contact_sheets.py`, `export_registry_stub.py`, reglas y pruebas. Se archiva
completo en `branches/audit__assets-review-2026-12-11/tools/asset-audit/`.

El manifiesto reproducible (1,7 MB) y el CSV (306 KB) no se copian por tamaño;
su SHA-256 consta en el informe y en `UNIQUE_FILES.md`.

### 2.3 Geografía nacional

`feat/national-geography-foundation` (PR #75) aporta 10 documentos de geografía,
el pipeline geoespacial y el piloto de Camagüey. `feat/motor-geografico-sin-datos-49be9b23`
(PR #79) aporta el motor sin datos. La documentación se archiva; los datos OSM y
los módulos `tools/world-content/src/geo/**` **no se duplican** porque son el
objeto de una PR abierta y de la línea de trabajo activa.

### 2.4 Economía

- `docs/economy/54_ECONOMIC_SIMULATION_LAB.md` y
  `55_ECONOMIC_SCENARIO_RESULTS.md` se archivan desde `feature/economy-lab-merge`
  y `feature/economy-simulation-lab`. Su sucesor en `main` es
  `docs/economy/81_ECONOMY_SIMULATION_RESULTS.md`.
- `docs/national-economy-world-foundation` (PR #5) aporta
  `56_NATIONAL_ECONOMY_AND_WORLD_SIMULATION.md` y
  `57_FOUNDATION_ENGINES_IMPLEMENTATION_PROMPT.md`.
- `docs/provincial-institutions-and-release-roadmap` (PR #8) aporta
  `63_PROVINCIAL_GOVERNANCE_BANKING_AND_ECONOMY.md`,
  `64_GAME_RELEASE_ROADMAP.md` y `65_PROVINCIAL_MODEL_ALIGNMENT_AUDIT.md`.
- La rama `feature/economy-core-assembled` deja `currencies.ts` como referencia
  histórica; el modelo vigente es `packages/economy/src/money.ts`.

### 2.5 Metabolismo, instituciones y misiones

Las ramas #40, #41 y #65 usaban migraciones `0024_food_catalog_base.sql` y
`0026_mission_windows.sql`, que chocan con las migraciones actuales
`0024_origin_territory_reference.sql` y `0026_admin_presence_editorial.sql`.
**No se renumeraron migraciones históricas.** La consolidación vigente es la PR
#74, que usa `0031_mission_windows.sql`. Se archivan los contratos
`INSTITUTIONS_OPENAPI.yaml`, `METABOLISM_OPENAPI.yaml`, `MISSIONS_OPENAPI.yaml`
y los `README.md` de instituciones, metabolismo y misiones.

### 2.6 NPC Fase 6

`feature/phase-6-npc-ai` (PR #42) aporta percepción, agregado, producción,
gobierno y asesor, además de `0023_npc_phase6.sql`. Ese contenido **no está en
`main`** (`packages/npc/src` solo tiene `engine`, `needs`, `routine`,
`first-neighborhood`, `types`). Se conserva el código en la rama y el documento
`docs/status/88_PHASE_6_NPC_AI_CLOSURE.md` en el archivo. Sigue pendiente de
integración coordinada.

### 2.7 Entregas durables del kernel

`feature/world-kernel-foundation` (PR #19) aporta
`docs/implementation/65_EVENT_BUS_PERSISTENCE.md`, `postgresEventDeliveryStore`
y `0003_kernel_event_deliveries.sql`; `feat/kernel-delivery-schema` (PR #26) y
`feat/kernel-entregas-runtime-49be9b23` (PR #80) añaden herramientas de
laboratorio. El documento se archiva; el código permanece en sus PR abiertas.

### 2.8 Gobernanza, auditoría y seguridad

Se archivan `docs/audit/FINDINGS_REGISTER.md`, `MASTER_PLAN.md`,
`ASSET_AUDIT_SCOPE.md`, `M4B_GOVERNANCE_2026-12-10.md`,
`M5_1_VITEST_2026-12-10.md`, `TEST_EVIDENCE_2026-12-10.md`,
`PR_COMMENTS_2026-12-10.md`, `docs/governance/NC_RECONCILIATION.md` y los
archivos de `maintenance/m4b-governance` (`.github/CODEOWNERS` y
`dependency-review.yml`). El baseline de seguridad de #54 ya está en `main`.

### 2.9 Identidad de barrio (sustituida)

`integration/notifications-phone` aportaba `barrio.ts`, `barrio.test.ts`,
`0019_barrio_visits.sql`, `BARRIO_IDENTITY_OPENAPI.yaml`,
`FIRST_PLAYABLE_BARRIO.md`, `barrio-lab/run.mjs` y
`NotificationInboxApp.test.tsx`. El modelo fue sustituido por
`packages/domain/src/neighborhood.ts` y `apps/web/src/game/placeInteraction.ts`
en `main`. Se archiva como referencia; no se reintroduce.

### 2.10 Movimiento por destino y cámara

`feature/first-playable-place-interactions` (PR #70, fusionada) y
`feat/movement-destination-camera` aportaban `cameraView.ts` y `routePlan.ts`.
En `main` esa responsabilidad vive en `movementClient.ts` y
`placeInteraction.ts`. `feat/movement-destination-camera` se conserva por ser
trabajo reciente de la línea de movimiento.

### 2.11 Descartado sin recuperación

- `transport/report`, `transport/sync-p2`, `transport/sync-p21`: workflows y
  un informe de sincronización de una fase ya cerrada. Solo se archiva el
  informe de texto.
- `probe/app-permissions`: sonda de permisos de GitHub Actions, sin valor de
  producto.
- `brand/official-palm-logo-2026-12-11`, `freebuff/audit-probe`: sin cambios
  propios respecto a su base.
- Dependabot cerradas (`multi-d1a076962d`): sustituidas por las PR de
  dependencias abiertas y por el estado actual de `package.json`.

## 3. Lo que no se recuperó y por qué

| Elemento | Motivo |
|---|---|
| Binarios del pack visual | Licencia de publicación pendiente (F0-003); preservados por etiqueta. |
| Datos OSM de Camagüey | PR abierta #75; no se duplican datos geoespaciales. |
| Migraciones `0024`/`0026` de metabolismo y misiones | Chocan con migraciones históricas aplicadas; la PR #74 las renumera a `0031`. |
| Implementaciones antiguas de escena y borde | Sustituidas por `NeighborhoodScene`, `placeInteraction` y `proxy.mjs`. |
| Workflows de sincronización y sondas | Experimentos sin valor de producto. |
