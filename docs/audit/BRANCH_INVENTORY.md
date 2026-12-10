# Inventario de ramas y Pull Requests — 2026-12-10

**Base:** `main` @ `71e9eaeb981a7027ad5f6744954c4d604479e075`.
**Método:** `git for-each-ref`, `git merge-base`, `git merge-tree --write-tree`, `git diff --name-status`, comparación de blobs contra `main`, `git cherry` y API de GitHub para PR, check-runs y workflows.
**Regla:** «archivos exclusivos» = archivos presentes en la rama y ausentes en `main`; «divergentes» = archivos presentes en ambos con contenido distinto. Un número alto de divergentes no implica trabajo único: `main` puede ser una versión posterior del mismo archivo. La clasificación se apoya en el conjunto de archivos exclusivos, la ancestría, la equivalencia de contenido y el estado de CI.

## 1. Resumen

- 47 ramas remotas: `main` + 42 ramas auditadas + 4 ramas de mantenimiento (`maintenance/audit-2026-12-10`, `maintenance/docs-truth-2026-12-10`, `maintenance/security-baseline-2026-12-10`, `maintenance/m4b-governance-2026-12-10`).
- 45 PR: 31 abiertas (30 Draft), 14 cerradas/fusionadas.
- Clasificación de las 42 ramas: **A** 2 · **B** 5 · **C** 4 · **D** 18 · **E** 12 · **F** 1 · **G** 0.
- La mayor parte del trabajo histórico está integrada por squash en `main`; las ramas `D` no contienen archivos exclusivos y no deben re-fusionarse.
- Las ramas con contenido exclusivo real son: `art/...` (F), `feature/frontend-progressive-development` (A), `feature/world-content-registry` (A), la cadena `feature/notification-system-completion` → `#40`/`#41`/`#42`/`#43` (B/C), `feature/world-kernel-foundation` (B), `governance/nc-reconciliation` (B) y las ramas documentales `docs/national-economy-world-foundation` y `docs/provincial-institutions-and-release-roadmap` (B).

## 2. Leyenda de clasificación

| Código | Significado | Acción por defecto |
|---|---|---|
| **A** | Lista para integrar: trabajo útil, CI en verde y merge limpio | Revisión final del titular y PR |
| **B** | Necesita correcciones: trabajo útil con defectos concretos | Misión de corrección; no fusionar aún |
| **C** | En desarrollo: trabajo legítimo incompleto o apilado | Mantener; rebase y CI antes de promover |
| **D** | Redundante: contenido ya integrado o contenido en otra rama | Cerrar PR y eliminar rama tras autorización |
| **E** | Obsoleta: implementación sustituida o andamiaje sin producto | Cerrar y eliminar tras preservar evidencia |
| **F** | Protegida — assets: recursos gráficos | No fusionar; Fase V |
| **G** | Bloqueada: falta decisión, permiso o dependencia | Escalar al titular |

## 3. Inventario de las 42 ramas

| Rama | HEAD | Última actividad | PR | Exclusivos / divergentes | Clase | Diagnóstico y acción |
|---|---|---|---|---|---|---|
| `art/visual-foundation-pack-2026-12-04` | `dd7a20e` | 2026-12-06 | #2 Draft | 890 / 36 | **F** | 890 archivos exclusivos, 794 de ellos media; PR #2. No fusionar. Auditoría visual/licencias en Fase V. |
| `docs/agent-guide-full-implementation-mode` | `f7ef2aa` | 2026-12-06 | #16 Cerrada | 0 / 2 | **D** | 0 archivos exclusivos; PR #16 fusionada. Contenido ya en main. |
| `docs/daily-review-2026-12-06` | `682988c` | 2026-12-06 | #13 Draft | 0 / 1 | **E** | 1 archivo de estado; revisión diaria superada por revisiones posteriores. PR #13. |
| `docs/daily-review-2026-12-07` | `8ecc8c5` | 2026-12-07 | #20 Draft | 0 / 1 | **E** | 1 archivo de estado; revisión diaria superada. PR #20. |
| `docs/final-status-2026-12-08` | `e5b7389` | 2026-12-08 | #24 Cerrada | 0 / 5 | **E** | 0 archivos exclusivos; PR #24 fusionada; estado superado. |
| `docs/national-economy-world-foundation` | `a51e317` | 2026-12-04 | #5 Draft | 4 / 71 | **B** | 4 documentos exclusivos (54–57) y 71 archivos con contenido divergente; conflictos documentales. PR #5. |
| `docs/provincial-institutions-and-release-roadmap` | `c0f453b` | 2026-12-05 | #8 Draft | 3 / 79 | **B** | 3 documentos exclusivos y 79 archivos divergentes; conflictos documentales. PR #8. |
| `feat/kernel-delivery-schema` | `dcb45f9` | 2026-12-08 | #26 Draft | 1 / 74 | **E** | 1 migración exclusiva (0003_kernel_event_deliveries) que colisiona con 0003_player_state; superada por 0002_outbox_durable_lease. PR #26. |
| `feat/multilevel-chat` | `123838e` | 2026-12-08 | — | 0 / 15 | **D** | 0 archivos exclusivos; chat ya en main (#34/#36). Sin PR. |
| `feat/p1-api-migrations-worker` | `ce11808` | 2026-12-07 | #15 Draft | 0 / 59 | **D** | 0 archivos exclusivos; P1 ya en main (#23). PR #15. |
| `feature/economy-core` | `4899ba4` | 2026-12-07 | #21 Draft | 0 / 66 | **D** | 0 archivos exclusivos; economía ya en main (#23). PR #21. |
| `feature/economy-core-assembled` | `aae67b5` | 2026-12-07 | — | 1 / 65 | **E** | 1 archivo exclusivo (currencies.ts); versión temprana superada por #23. Sin PR. |
| `feature/economy-lab-merge` | `f747ca1` | 2026-12-07 | — | 2 / 42 | **E** | 2 documentos exclusivos (54/55); rama auxiliar de merge del laboratorio. Sin PR. |
| `feature/economy-simulation-lab` | `92695e2` | 2026-12-04 | #4 Draft | 2 / 42 | **E** | 2 documentos exclusivos (54/55); laboratorio ya presente en main. PR #4. |
| `feature/foundation-phase1-runtime` | `ef69810` | 2026-12-05 | #6 Draft | 0 / 47 | **D** | 0 archivos exclusivos; integrada por #23. PR #6. |
| `feature/frontend-progressive-development` | `462fdff` | 2026-12-10 | #44 Draft | 145 / 36 | **A** | 181 archivos; merge limpio; CI 12/12 en 462fdff. PR #44 Draft. Requiere coordinar migraciones 0018–0019 con #39. |
| `feature/game-core-life-admin` | `d8e0c85` | 2026-12-08 | #25 Cerrada | 0 / 36 | **D** | 0 archivos exclusivos; integrada por #25. |
| `feature/metabolism-nutrition` | `b3a3e51` | 2026-12-09 | #40 Draft | 103 / 69 | **C** | 103 archivos exclusivos; apilada sobre #39; 5 conflictos; migraciones 0023–0025. PR #40 sin checks publicados. |
| `feature/mission-windows-tutorial` | `9b49f57` | 2026-12-10 | #41 Draft | 109 / 72 | **C** | 109 archivos exclusivos; apilada sobre #40; 5 conflictos; migración 0026. PR #41. |
| `feature/national-territory-frontend` | `4a4bf8c` | 2026-12-10 | #43 Draft | 194 / 66 | **C** | 194 archivos exclusivos; apilada sobre #39; 5 conflictos; migración 0023 colisiona con #42. PR #43. |
| `feature/notification-system-completion` | `c7597c2` | 2026-12-09 | #39 Abierta | 84 / 63 | **B** | 84 archivos exclusivos; 5 conflictos con main; CSS de notificaciones fuera del sistema de diseño; migraciones 0018–0022 colisionan con #44. PR #39. |
| `feature/p2-account-auth-browser-e2e` | `9482d18` | 2026-12-07 | #18 Draft | 0 / 60 | **D** | 0 archivos exclusivos; integrada por #23. PR #18. |
| `feature/p2-authoritative-player-movement` | `b6fe7dc` | 2026-12-07 | #17 Draft | 0 / 61 | **D** | 0 archivos exclusivos; integrada por #23. PR #17. |
| `feature/phase-6-npc-ai` | `7f4d215` | 2026-12-10 | #42 Draft | 96 / 65 | **C** | 96 archivos exclusivos; apilada sobre #39; 5 conflictos; migración 0023 colisiona con #43. PR #42. |
| `feature/phase-a-foundation` | `3d48639` | 2026-12-03 | #1 Draft | 0 / 32 | **D** | 0 archivos exclusivos; integrada por #23. PR #1. |
| `feature/policy-engine` | `7640f19` | 2026-12-08 | #27 Cerrada | 0 / 21 | **D** | 0 archivos exclusivos; integrada por #27. |
| `feature/two-player-phone-experience` | `516330d` | 2026-12-09 | #38 Draft | 32 / 28 | **D** | Contenida en #39 (ancestro directo); PR #38. |
| `feature/ui-002-notification-queue-management` | `0da9d92` | 2026-12-07 | #14 Draft | 8 / 35 | **D** | Archivos de notificaciones idénticos a #39; PR #14. |
| `feature/web-visual-notifications` | `df38430` | 2026-12-06 | #11 Draft | 6 / 33 | **D** | Archivos de notificaciones idénticos a #39; PR #11. |
| `feature/world-content-registry` | `e2b5ee8` | 2026-12-10 | #37 Draft | 89 / 0 | **A** | 89 archivos exclusivos; merge limpio; CI 12/12; formato corregido y regeneración byte-idéntica; pendiente de fusión. PR #37. |
| `feature/world-kernel-foundation` | `c617e13` | 2026-12-08 | #19 Draft | 4 / 76 | **B** | 4 archivos exclusivos (store de entregas, migración 0003, doc y prueba); colisión de migración; PR #19. |
| `governance/nc-reconciliation` | `641c4b8` | 2026-12-04 | — | 1 / 0 | **B** | 1 documento exclusivo; merge limpio; integrar tras revisión. Sin PR. |
| `hardening/outbox-durable-lease-pg17` | `4703907` | 2026-12-05 | #9 Draft | 0 / 64 | **D** | 0 archivos exclusivos; superada por 0002 en main. PR #9. |
| `hardening/outbox-lease-expiry-heartbeat` | `362d3c9` | 2026-12-06 | #12 Draft | 0 / 60 | **D** | 0 archivos exclusivos; superada por 0002 en main. PR #12. |
| `hardening/runtime-pg17-evidence` | `487928c` | 2026-12-05 | — | 0 / 64 | **D** | 0 archivos exclusivos; evidencia ya en main. Sin PR. |
| `infra/neon-cloudflare-foundation` | `8a52ab2` | 2026-12-04 | #7 Draft | 0 / 32 | **D** | 0 archivos exclusivos; documentación ya en main. PR #7. |
| `integration/notifications-phone` | `75411ec` | 2026-12-09 | — | 62 / 49 | **E** | Rama de integración intermedia; 62 archivos exclusivos; superada por #39. Sin PR. |
| `integration/verified-backend-foundation` | `8d2b1c7` | 2026-12-08 | #23 Cerrada | 0 / 49 | **D** | 0 archivos exclusivos; integrada por #23. |
| `probe/app-permissions` | `2b7341e` | 2026-12-07 | — | 1 / 69 | **E** | 1 workflow de sondeo de permisos; no aporta producto. Sin PR. |
| `transport/report` | `840cd01` | 2026-12-07 | — | 1 / 57 | **E** | 1 archivo report-transport.txt; no aporta producto. Sin PR. |
| `transport/sync-p2` | `24d80b3` | 2026-12-07 | — | 1 / 57 | **E** | 1 workflow de transporte con contents: write; eliminar. Sin PR. |
| `transport/sync-p21` | `7da5425` | 2026-12-07 | — | 1 / 0 | **E** | 1 workflow de transporte con contents: write; eliminar. Sin PR. |

## 4. Inventario de Pull Requests

| PR | Rama | Base | Estado | Decisión | Justificación |
|---|---|---|---|---|---|
| #1 | `feature/phase-a-foundation` | `main` | Draft | Cerrar tras autorización | Integrada por #23 (squash). 0 archivos exclusivos. |
| #2 | `art/visual-foundation-pack-2026-12-04` | `feature/phase-a-foundation` | Draft | Conservar (assets) | Rama protegida F; 890 archivos exclusivos, 794 media. Fase V. |
| #4 | `feature/economy-simulation-lab` | `main` | Draft | Cerrar tras preservar docs | Laboratorio ya en main; solo docs 54/55 exclusivos. |
| #5 | `docs/national-economy-world-foundation` | `feature/economy-simulation-lab` | Draft | Revisar e integrar docs | 4 docs exclusivos; conflictos documentales. |
| #6 | `feature/foundation-phase1-runtime` | `feature/phase-a-foundation` | Draft | Cerrar tras autorización | Integrada por #23. |
| #7 | `infra/neon-cloudflare-foundation` | `feature/phase-a-foundation` | Draft | Cerrar tras autorización | Documentación ya en main; 0 exclusivos. |
| #8 | `docs/provincial-institutions-and-release-roadmap` | `hardening/runtime-pg17-evidence` | Draft | Revisar e integrar docs | 3 docs exclusivos; conflictos documentales. |
| #9 | `hardening/outbox-durable-lease-pg17` | `hardening/runtime-pg17-evidence` | Draft | Cerrar | Superada por 0002_outbox_durable_lease en main. |
| #11 | `feature/web-visual-notifications` | `feature/phase-a-foundation` | Draft | Cerrar | Contenido idéntico ya presente en #39. |
| #12 | `hardening/outbox-lease-expiry-heartbeat` | `hardening/outbox-durable-lease-pg17` | Draft | Cerrar | Superada por 0002 en main. |
| #13 | `docs/daily-review-2026-12-06` | `main` | Draft | Cerrar | Revisión diaria superada. |
| #14 | `feature/ui-002-notification-queue-management` | `feature/web-visual-notifications` | Draft | Cerrar | Contenido idéntico ya presente en #39. |
| #15 | `feat/p1-api-migrations-worker` | `hardening/outbox-lease-expiry-heartbeat` | Draft | Cerrar tras autorización | P1 integrada por #23. |
| #16 | `docs/agent-guide-full-implementation-mode` | `main` | Fusionada | Hecho | Fusionada 2026-12-06. |
| #17 | `feature/p2-authoritative-player-movement` | `feat/p1-api-migrations-worker` | Draft | Cerrar tras autorización | Integrada por #23. |
| #18 | `feature/p2-account-auth-browser-e2e` | `feature/p2-authoritative-player-movement` | Draft | Cerrar tras autorización | Integrada por #23. |
| #19 | `feature/world-kernel-foundation` | `hardening/outbox-durable-lease-pg17` | Draft | Corregir | 4 archivos exclusivos; migración 0003 colisiona. Rediseñar numeración e integrar store de entregas. |
| #20 | `docs/daily-review-2026-12-07` | `main` | Draft | Cerrar | Revisión diaria superada. |
| #21 | `feature/economy-core` | `feature/p2-account-auth-browser-e2e` | Draft | Cerrar tras autorización | Economía integrada por #23. |
| #23 | `integration/verified-backend-foundation` | `main` | Fusionada | Hecho | Fusionada 2026-12-08. |
| #24 | `docs/final-status-2026-12-08` | `main` | Fusionada | Hecho | Fusionada 2026-12-08. |
| #25 | `feature/game-core-life-admin` | `main` | Fusionada | Hecho | Fusionada 2026-12-08. |
| #26 | `feat/kernel-delivery-schema` | `feature/world-kernel-foundation` | Draft | Cerrar | Migración 0003 colisiona; superada por 0002. |
| #27 | `feature/policy-engine` | `main` | Fusionada | Hecho | Fusionada 2026-12-08. |
| #28 | `feature/p0-rewards-clock-integrity` | `main` | Fusionada | Hecho | Fusionada 2026-12-08. |
| #29 | `test/policy-gate-market` | `main` | Fusionada | Hecho | Fusionada 2026-12-08. |
| #30 | `docs/final-audit-2026-12-08` | `main` | Fusionada | Hecho | Fusionada 2026-12-08. |
| #31 | `feature/social-network-kernel-lifecycle` | `main` | Fusionada | Hecho | Fusionada 2026-12-08. |
| #32 | `docs/pr31-audit` | `main` | Fusionada | Hecho | Fusionada 2026-12-08. |
| #33 | `fix/social-kernel-integrity` | `main` | Fusionada | Hecho | Fusionada 2026-12-08. |
| #34 | `feat/multilevel-chat-main` | `main` | Fusionada | Hecho | Fusionada 2026-12-08. |
| #35 | `docs/post-merge-chat` | `main` | Fusionada | Hecho | Fusionada 2026-12-08. |
| #36 | `fix/chat-access-and-websocket-integrity` | `main` | Fusionada | Hecho | Fusionada 2026-12-08. |
| #37 | `feature/world-content-registry` | `main` | Draft | Lista para integrar (M3) | 89 exclusivos; merge limpio; CI 12/12 sobre `e2b5ee8`; pendiente de autorización. |
| #38 | `feature/two-player-phone-experience` | `main` | Draft | Cerrar tras #39 | Contenida en #39 (ancestro). |
| #39 | `feature/notification-system-completion` | `main` | Abierta | Corregir | Rebase, conflictos, design:check y numeración de migraciones. |
| #40 | `feature/metabolism-nutrition` | `feature/notification-system-completion` | Draft | En desarrollo | Apilada sobre #39; sin checks publicados; migraciones 0023–0025. |
| #41 | `feature/mission-windows-tutorial` | `feature/metabolism-nutrition` | Draft | En desarrollo | Apilada sobre #40; migración 0026. |
| #42 | `feature/phase-6-npc-ai` | `feature/notification-system-completion` | Draft | En desarrollo | Apilada sobre #39; migración 0023 colisiona con #43. |
| #43 | `feature/national-territory-frontend` | `feature/notification-system-completion` | Draft | En desarrollo | Apilada sobre #39; migración 0023 colisiona con #42. |
| #44 | `feature/frontend-progressive-development` | `main` | Draft | Preparar integración | Merge limpio; CI 12/12; coordinar migraciones 0018–0019 con #39. |
| #52 | `maintenance/audit-2026-12-10` | `main` | Draft | Integrar tras revisión | Registro central de auditoría; CI 12/12; 8 archivos. |
| #53 | `maintenance/docs-truth-2026-12-10` | `maintenance/audit-2026-12-10` | Draft | Integrar tras #52 | Verdad documental, M3 y M4b (licencia/gobierno); CI en curso; 47 archivos. |
| #54 | `maintenance/security-baseline-2026-12-10` | `main` | Draft | Integrar tras revisión | `SECURITY.md`, plantilla PR, Dependabot y pinning de Actions; CI 12/12; 10 archivos. |
| #55 | `maintenance/m4b-governance-2026-12-10` | `maintenance/security-baseline-2026-12-10` | Draft | Integrar tras #54 | `CODEOWNERS`, E2E PR/nocturno/pre-release, Dependency Review y Vitest 5.1.2; CI 13/13; 18 archivos. |

## 4 bis. Ramas de mantenimiento creadas por la auditoría

| Rama | PR | Base | Estado | Contenido |
|---|---|---|---|---|
| `maintenance/audit-2026-12-10` | #52 | `main` | Draft, CI 12/12 | Estado, inventario, hallazgos, plan y evidencia de la auditoría. |
| `maintenance/docs-truth-2026-12-10` | #53 | `maintenance/audit-2026-12-10` | Draft, CI en curso | Alineación documental, registro de M3 y M4b (licencia/gobierno). |
| `maintenance/security-baseline-2026-12-10` | #54 | `main` | Draft, CI 12/12 | `SECURITY.md`, plantilla de PR, Dependabot y Actions fijadas a SHA. |
| `maintenance/m4b-governance-2026-12-10` | #55 | `maintenance/security-baseline-2026-12-10` | Draft, CI 13/13 | `CODEOWNERS`, E2E, Dependency Review y actualización de Vitest. |

Estas ramas no forman parte de las 42 ramas históricas clasificadas A–G; se integran por PR y no se
eliminan hasta que su contenido esté en `main`.

## 5. Rama protegida de assets

**Rama:** `art/visual-foundation-pack-2026-12-04` (PR #2, Draft, base `feature/phase-a-foundation`).

- 890 archivos exclusivos; 794 con extensión de media (PNG, SVG, etc.).
- Catálogo `assets/catalog/ASSET_CATALOG.json` con 844 recursos y estados `PROPOSAL`, `CONCEPT`, `IN_PROGRESS`, `IMPLEMENTATION_READY`, `REVIEW_REQUIRED`, `APPROVED`.
- Procedencia declarada: pipeline artístico original del proyecto; licencia general del titular, con `NOTICE.md` y `THIRD_PARTY_NOTICES.md`.
- **No se fusiona en `main` durante esta operación.** La revisión individual, técnica y de licencias es la Fase V (`ASSET_AUDIT_SCOPE.md`).
- No se elimina ni se reescribe su historia.

## 6. Orden de integración propuesto

El orden definitivo depende de una decisión del titular sobre la prioridad entre la línea de producto (#44) y la línea de juego/notificaciones (#39). Propuesta técnica:

1. **M2 — Documentación:** corregir la deriva documental de `main` (no bloquea código).
2. **M3 — #37 `feature/world-content-registry`:** formato corregido en `e2b5ee8`; CI 12/12 y merge limpio. Es una adición pura, sin migraciones; solo falta la autorización de fusión.
3. **M4 — Seguridad de GitHub:** M4a completada en #54 (`SECURITY.md`, plantilla de PR, Dependabot y pinning). M4b implementada: PolyForm Strict 1.0.0, `main` protegido, secret scanning/push protection/Dependabot activos, `CODEOWNERS`, E2E reconfigurado y Vitest 5.1.2; queda fusionar #53/#54/#55 y hacer Dependency Review obligatorio.
4. **M5 — Cadena #39:** rebase sobre la base resultante, migración al sistema de diseño, resolución de conflictos, renumeración de migraciones y CI completo. Después, promover #40–#43 en orden de dependencia, una por una.
5. **M6 — #44 `feature/frontend-progressive-development`:** ya está basada en `main`, con CI 12/12 y merge limpio. Si se integra antes que #39, reserva las migraciones 0018–0019 y #39 debe renumerar. La numeración M5/M6 sigue el plan maestro; el orden de ejecución puede intercambiarse por decisión del titular.
6. **M7 — #19/#26 Kernel de entregas:** rediseñar la migración (no puede ser `0003`), rebase y pruebas; cerrar #26 por superada.
7. **M8 — Limpieza:** cerrar PR redundantes y eliminar ramas D/E tras autorización, conservando assets.
8. **M9 — Auditoría final de `main` (Fase IV).**
9. **M10 — Fase V de assets** (rama F, sin fusión).

Si el titular prefiere integrar primero #39, el paso 4 y el 5 se intercambian y es #44 quien renumera sus migraciones. En ningún caso se fusionan ambas líneas sin resolver la numeración.

## 7. Reglas de cierre aplicadas

- No se ha borrado ninguna rama ni se ha hecho `force-push`.
- No se ha fusionado nada a `main` en esta misión.
- Las ramas D/E se proponen para cierre, pero no se eliminan hasta que el titular lo autorice y exista evidencia de que su contenido está en `main` o en la rama que lo sustituye.
- Las ramas con trabajo exclusivo (A/B/C/F) se conservan.
- Los comentarios de revisión se publican en las PR activas; los hallazgos sin PR se registran en `FINDINGS_REGISTER.md`.
