# Informe de recuperación de ramas

## 1. Objetivo

Concentrar en una sola rama el trabajo histórico aprovechable del repositorio,
documentar su trazabilidad y retirar las ramas que ya no aportan nada, sin
perder funcionalidades, pruebas, documentación ni recursos.

- Rama de consolidación: `integration/legacy-branches-salvage`
- Base: `main` en `7332c8a8853ae9528ec1848469a53773efe83a91`
- Repositorio: `Lean031110/NEMESIS_Cuba`

## 2. Procedimiento

1. `git fetch --all --prune --tags --unshallow` para obtener historia completa y
   todas las referencias remotas.
2. Inventario de 98 ramas remotas y de todas las PR (abiertas, cerradas y
   fusionadas) mediante la API de GitHub.
3. Para cada rama: SHA, fecha, commits por delante/detrás de `main`, archivos
   presentes en la rama y ausentes en `main`, PR asociada y estado.
4. Comparación de blobs contra `main` para separar lo ya integrado de lo único.
5. Clasificación en `integrada`, `superada`, `archivada`, `activa`, `bot`,
   `en_curso` o `principal`.
6. Copia literal de documentación, herramientas y pruebas únicas a
   `docs/archive/branch-salvage/branches/<rama>/`, excluyendo binarios, datos
   geoespaciales de PR abiertas y evidencias mayores de 150 KB.
7. Inventario de blobs por rama en `UNIQUE_FILES.md`.
8. Etiqueta `archive/<rama>` para cada rama eliminada.
9. Borrado de ramas con contenido íntegramente en `main`, sustituido o
   archivado, sin PR abierta ni trabajo en curso.
10. Validación de la rama de consolidación y publicación de la PR.

## 3. Inventario

| Métrica | Valor |
|---|---|
| Ramas remotas examinadas | 98 (+ `main`) |
| PR examinadas | 93 (50 abiertas, 43 cerradas; 43 fusionadas) |
| Ramas con PR abierta | 50 |
| Ramas integradas en `main` | 21 |
| Ramas superadas o archivadas | 24 |
| Ramas en curso sin PR | 3 |
| Archivos de documentación, herramientas y pruebas archivados | 319 |
| Ramas conservadas | 53 |
| Ramas eliminadas | 45 |

Las cifras de PR incluyen las de dependencias. El detalle rama a rama está en
`BRANCH_SALVAGE_MANIFEST.md`.

## 4. Decisiones

1. **No duplicar binarios.** Los recursos visuales del pack de #2 se preservan
   con la etiqueta de archivo y la rama original. Copiarlos al árbol activo
   habría introducido assets sin licencia de publicación cerrada.
2. **No duplicar datos geoespaciales.** `tools/world-content/data/**` pertenece a
   la PR abierta #75 y a la línea de trabajo activa.
3. **No renumerar migraciones históricas.** Las migraciones `0024` y `0026` de
   las ramas de metabolismo y misiones chocan con las de `main`. Se archivan y se
   remite a la PR #74, que usa `0031`.
4. **No reintroducir implementaciones superadas.** `barrio`, `cameraView`,
   `routePlan`, `TestZoneScene` y los antiguos `cloudflare/src/index.ts` fueron
   sustituidos en `main`. Se documenta la sustitución, no se copia el código.
5. **No cerrar PR abiertas ajenas.** Las 50 PR abiertas conservan su rama. El
   trabajo que contienen sigue vivo y no se considera recuperado hasta que se
   fusione o se archive por decisión del propietario.
6. **No tocar `main` directamente.** Todo el material entra por la PR de esta
   rama.

## 5. Conflictos

No hubo conflictos de fusión: la rama de consolidación no mezcla código de las
ramas históricas, solo añade el archivo documental. La recuperación de código se
deja a las PR abiertas que ya lo contienen.

## 6. Validación

Resultados de la ejecución sobre la rama de consolidación:

| Comando | Resultado |
|---|---|
| `npm ci` | OK (407 paquetes) |
| `npm run design:check` | OK — tokens, medidas y entrypoints verificados |
| `npm run format:check` | OK — 20 archivos correctos frente a la base |
| `npm run lint` | OK — sin errores |
| `npm run typecheck` | OK — todos los workspaces |
| `npm test` | OK — 93 archivos, 738 pruebas, 0 fallos |
| `npm run build` | OK — API, worker, web, admin y paquetes |
| `npm run test:migrations` (PG17 embebido) | OK — 0016 → 0030 con datos preservados |
| `npm run test:admin` (PG17 embebido) | OK — 65 pruebas, 0 fallos |
| `npm run test:portal` (PG17 embebido) | OK — 18 pruebas, 0 fallos |
| `git diff --check` | OK — sin espacios en blanco conflictivos |
| `node tools/security/scan-secrets.mjs --root .` | OK — sin secretos |

## 7. Limitaciones

- La detección de "contenido ya integrado" se basa en comparación de blobs y en
  el estado de la PR, no en una prueba semántica de equivalencia. Las ramas
  marcadas como `integrada` tienen su PR fusionada y su árbol presente en
  `main`.
- El archivo conserva documentación y herramientas; no reconstruye el código
  eliminado en el árbol activo. Para eso están las etiquetas y las PR abiertas.
- Las evidencias grandes (manifiestos de assets, CSV de auditoría, datos OSM) no
  se copian; se referencian por SHA y ubicación original.

## 8. Registro de limpieza

Se eliminaron 45 ramas remotas sin PR abierta ni trabajo en curso. Cada una
conserva una etiqueta `archive/<rama>` que apunta a su commit original.

| Rama eliminada | SHA original | Etiqueta | Motivo |
|---|---|---|---|
| `automation/guardian/main/docs-truth-2026-12-11` | `4a45910` | `archive/automation/guardian/main/docs-truth-2026-12-11` | PR cerrada sin fusionar; implementación superada |
| `automation/guardian/main/ledger-dead-currency-check` | `8166f4f` | `archive/automation/guardian/main/ledger-dead-currency-check` | PR fusionada #66 |
| `brand/official-palm-logo-2026-12-11` | `ffb1331` | `archive/brand/official-palm-logo-2026-12-11` | contenido único archivado |
| `ci/economy-world-lab` | `cc4c540` | `archive/ci/economy-world-lab` | PR fusionada #77 |
| `dependabot/npm_and_yarn/multi-d1a076962d` | `911480a` | `archive/dependabot/npm_and_yarn/multi-d1a076962d` | PR cerrada sin fusionar; implementación superada |
| `docs/agent-guide-full-implementation-mode` | `f7ef2aa` | `archive/docs/agent-guide-full-implementation-mode` | PR fusionada #16 |
| `docs/economy-ci-evidence` | `2cdd179` | `archive/docs/economy-ci-evidence` | PR fusionada #78 |
| `docs/final-status-2026-12-08` | `e5b7389` | `archive/docs/final-status-2026-12-08` | PR fusionada #24 |
| `docs/omega-economy-final-sha` | `ddf7d64` | `archive/docs/omega-economy-final-sha` | PR fusionada #76 |
| `docs/omega-ii-close` | `a0b8db3` | `archive/docs/omega-ii-close` | PR fusionada #103 |
| `docs/world-movement-camera-continuous-time` | `1660727` | `archive/docs/world-movement-camera-continuous-time` | PR cerrada sin fusionar; implementación superada |
| `feat/multilevel-chat` | `123838e` | `archive/feat/multilevel-chat` | contenido único archivado |
| `feat/omega-economy` | `410b6fd` | `archive/feat/omega-economy` | PR fusionada #72 |
| `feature/admin-chat-moderation-center` | `1c83e00` | `archive/feature/admin-chat-moderation-center` | PR fusionada #106 |
| `feature/economy-core` | `4899ba4` | `archive/feature/economy-core` | PR cerrada sin fusionar; implementación superada |
| `feature/economy-core-assembled` | `aae67b5` | `archive/feature/economy-core-assembled` | contenido único archivado |
| `feature/economy-lab-merge` | `f747ca1` | `archive/feature/economy-lab-merge` | contenido único archivado |
| `feature/first-playable-place-interactions` | `15453d6` | `archive/feature/first-playable-place-interactions` | PR fusionada #70 |
| `feature/foundation-phase1-runtime` | `ef69810` | `archive/feature/foundation-phase1-runtime` | PR cerrada sin fusionar; implementación superada |
| `feature/frontend-progressive-development` | `ecaeaa2` | `archive/feature/frontend-progressive-development` | PR fusionada #44 |
| `feature/game-core-life-admin` | `d8e0c85` | `archive/feature/game-core-life-admin` | PR fusionada #25 |
| `feature/national-territory-frontend` | `0c730a3` | `archive/feature/national-territory-frontend` | PR fusionada #43 |
| `feature/notification-system-completion` | `0b24db6` | `archive/feature/notification-system-completion` | PR fusionada #39 |
| `feature/p2-account-auth-browser-e2e` | `9482d18` | `archive/feature/p2-account-auth-browser-e2e` | PR cerrada sin fusionar; implementación superada |
| `feature/p2-authoritative-player-movement` | `b6fe7dc` | `archive/feature/p2-authoritative-player-movement` | PR cerrada sin fusionar; implementación superada |
| `feature/phase-a-foundation` | `3d48639` | `archive/feature/phase-a-foundation` | PR cerrada sin fusionar; implementación superada |
| `feature/policy-engine` | `7640f19` | `archive/feature/policy-engine` | PR fusionada #27 |
| `feature/two-player-phone-experience` | `516330d` | `archive/feature/two-player-phone-experience` | PR fusionada #38 |
| `fix/economy-phone-hardening` | `4ac12fd` | `archive/fix/economy-phone-hardening` | PR fusionada #97 |
| `freebuff/audit-probe` | `23c6473` | `archive/freebuff/audit-probe` | contenido único archivado |
| `freebuff/c40752bc38b7cb5f494e8167` | `a54d27a` | `archive/freebuff/c40752bc38b7cb5f494e8167` | PR fusionada #69 |
| `governance/nc-reconciliation` | `641c4b8` | `archive/governance/nc-reconciliation` | contenido único archivado |
| `hardening/outbox-durable-lease-pg17` | `4703907` | `archive/hardening/outbox-durable-lease-pg17` | PR cerrada sin fusionar; implementación superada |
| `hardening/outbox-lease-expiry-heartbeat` | `362d3c9` | `archive/hardening/outbox-lease-expiry-heartbeat` | PR cerrada sin fusionar; implementación superada |
| `hardening/runtime-pg17-evidence` | `487928c` | `archive/hardening/runtime-pg17-evidence` | sin cambios propios |
| `infra/neon-cloudflare-foundation` | `8a52ab2` | `archive/infra/neon-cloudflare-foundation` | PR cerrada sin fusionar; implementación superada |
| `integrate/44-portal` | `825ffe8` | `archive/integrate/44-portal` | PR fusionada #60 |
| `integration/notifications-phone` | `75411ec` | `archive/integration/notifications-phone` | contenido único archivado |
| `integration/verified-backend-foundation` | `8d2b1c7` | `archive/integration/verified-backend-foundation` | PR fusionada #23 |
| `maintenance/security-baseline-2026-12-10` | `df63abd` | `archive/maintenance/security-baseline-2026-12-10` | PR fusionada #54 |
| `maintenance/vitest-4-2026-12-10` | `a14ff97` | `archive/maintenance/vitest-4-2026-12-10` | PR cerrada sin fusionar; implementación superada |
| `probe/app-permissions` | `2b7341e` | `archive/probe/app-permissions` | contenido único archivado |
| `transport/report` | `840cd01` | `archive/transport/report` | contenido único archivado |
| `transport/sync-p2` | `24d80b3` | `archive/transport/sync-p2` | contenido único archivado |
| `transport/sync-p21` | `7da5425` | `archive/transport/sync-p21` | contenido único archivado |

### Ramas conservadas

| Rama | Motivo |
|---|---|
| 39 ramas con PR abierta | Trabajo pendiente o en revisión. |
| 11 ramas de dependabot con PR abierta | Actualizaciones de dependencias. |
| `feat/movement-destination-camera` | Trabajo reciente de movimiento sin PR. |
| `freebuff/da16c4b7011b6c548b26bcc8` | Reloj continuo y siesta en curso. |
| `integrate/engineering-close-2026-12-17` | Cierre de ingeniería en curso. |

### Observación sobre PR

Durante la consolidación se cerraron sin fusión siete PR (#2, #8, #11, #15,
#19, #40, #42) por una acción externa a este trabajo. Sus ramas siguen
existiendo y su contenido está preservado; no se cerró ninguna PR desde esta
rama.

## 9. Integración final

Pendiente de completar tras el merge en `main`.
