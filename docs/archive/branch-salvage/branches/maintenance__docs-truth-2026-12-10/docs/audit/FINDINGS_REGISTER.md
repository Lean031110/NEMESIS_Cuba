# Registro de hallazgos de auditoría — 2026-12-10

**Base:** `main` @ `71e9eaeb981a7027ad5f6744954c4d604479e075`.
**Regla:** cada hallazgo tiene identificador estable, evidencia verificable, prioridad, solución propuesta, dependencias y criterio de aceptación. No se cierra un hallazgo sin evidencia de la comprobación correspondiente.
**Relación con GUARDIAN:** los hallazgos `G-2026-12-10-01` a `G-2026-12-10-06` de las issues #45–#50 se conservan y se mapean a `AUD-001`–`AUD-006`; este registro añade los hallazgos de integración, documentación y pruebas detectados en esta auditoría.

## 1. Prioridades

| Prioridad | Criterio |
|---|---|
| **P0** | Pérdida de datos, corrupción económica, secreto expuesto, imposibilidad de operar. |
| **P1** | Fallo central, integración rota, bloqueo de compilación o seguridad grave. |
| **P2** | Error funcional secundario, duplicación importante o documentación contradictoria. |
| **P3** | Limpieza, optimización, deuda técnica o mejora no bloqueante. |

## 2. Resumen

| ID | Prioridad | Título | Estado |
|---|---|---|---|
| AUD-001 | P1 | Repositorio público con forking y `LICENSE` que se declara privado | Resuelto en M4b (LEG-001: público + PolyForm Strict 1.0.0) |
| AUD-002 | P1 | `main` sin protección y Actions sin pinning | Resuelto en M4b (protección activa + pinning) |
| AUD-003 | P1 | Workflows de transporte/bootstrap con `contents: write` | Abierto — requiere permiso de workflows |
| AUD-004 | P2 | Sin Dependabot/dependency-review; 2 críticas y 5 moderadas en dev | Resuelto en M4b (0 vulnerabilidades; Dependabot activo; review no obligatorio aún) |
| AUD-005 | P3 | `e2e-browser.yml` puede enmascarar fallos con `if-no-files-found: error` | Resuelto en M4b (`if-no-files-found: warn`) |
| AUD-006 | P2 | 42 ramas y 27 PR abiertas sin plan de aterrizaje | En tratamiento (este plan) |
| AUD-007 | P2 | Deriva documental: estado real contradicho por `docs/README.md`, `CURRENT_STATUS` y auditorías | Resuelto en M2 (PR #53) |
| AUD-008 | P1 | Colisiones de numeración de migraciones entre líneas activas | Abierto — requiere decisión de orden |
| AUD-009 | P2 | PR #37: `format:check` falla en 67 archivos | Resuelto en #37 (`e2b5ee8`) |
| AUD-010 | P1 | PR #39: CSS de notificaciones fuera del sistema de diseño y base obsoleta | Abierto |
| AUD-011 | P2 | Cadena #39 sin CI fresco; #40 no tiene check-runs | Abierto |
| AUD-012 | P2 | Kernel de entregas (#19/#26): migración `0003` colisionada y #26 superada | Abierto |
| AUD-013 | P2 | Ramas y PR redundantes o superadas | Abierto — cierre tras autorización |
| AUD-014 | P2 | Dispersión de fuentes de estado y auditoría | Mitigado en M2; seguimiento |
| AUD-015 | P3 | Bundle web de 1,63 MB sin code splitting | Abierto |
| AUD-016 | P2 | E2E no se ejecuta en pushes a `main` | Resuelto por LEG-004; primera nocturna pendiente |
| AUD-017 | P2 | `CURRENT_STATUS.md` desactualizado (0001–0011, fecha 2026-12-08) | Resuelto en M2 (PR #53) |
| AUD-018 | P3 | Informes CSV grandes versionados en `tools/economy-lab` | Aceptado con seguimiento |
| AUD-019 | P3 | Falta `SECURITY.md`, `CODEOWNERS` y plantilla de PR | Resuelto en M4b (sin aprobación humana obligatoria) |
| AUD-020 | P2 | El control de diseño es nuevo y no está presente en ramas antiguas | Abierto |
| AUD-021 | P2 | Identificadores de infraestructura (Neon) en `.env.example` y documentación pública | Resuelto en M4b (decisión: público; sin secretos) |
| AUD-022 | P2 | Las 168 pruebas de `tools/world-content` no se ejecutan en CI | Abierto — seguimiento |
| AUD-023 | P2 | Secret scanning, push protection y Dependabot alerts desactivados | Resuelto en M4b (servicios activos; escáner propio conservado) |

## 3. Detalle

### AUD-001 — Repositorio público, forking habilitado y `LICENSE` privado

- **Evidencia:** `GET /repos/Lean031110/NEMESIS_Cuba` → `private: false`, `visibility: public`, `allow_forking: true`. `LICENSE` línea 5: «Este repositorio privado contiene…». `README.md` línea 57 lo describe como público.
- **Impacto:** exposición de código, documentación, historial e identificadores de infraestructura; contradicción legal entre la licencia y la visibilidad real.
- **Solución:** decisión del titular. Si debe ser privado: cambiar visibilidad y desactivar forks. Si sigue público: actualizar `LICENSE`, `NOTICE.md`, README y la especificación de la automatización para reflejarlo. No se modifica `LICENSE` sin autorización expresa.
- **Dependencias:** ninguna.
- **Aceptación:** visibilidad y licencia coherentes; documentación sin afirmaciones contradictorias; escaneo de secretos sin hallazgos.
- **Resolución (2026-12-10, M4b/LEG-001):** el repositorio sigue público y el software original adopta **PolyForm Strict 1.0.0**. `LICENSE` contiene el texto oficial; `NOTICE.md` reserva por separado marca, personajes, ilustraciones, música, narrativa y demás recursos creativos; `README.md`, `CURRENT_STATUS.md`, `MIGRATION.md`, `brand/BRAND.md`, `MASTER_PROMPT.md`, `docs/03` y `docs/PRODUCT_VISION...` se alinearon. Evidencia: `LICENSE`, `NOTICE.md`, `docs/DECISION_LOG.md` (LEG-001) y escaneo de secretos sin hallazgos.
- **Estado:** resuelto en M4b (LEG-001).

### AUD-002 — `main` sin protección y Actions sin pinning

- **Evidencia:** `GET /branches/main/protection` → `404 Branch not protected`. `GET /actions/permissions` → `allowed_actions: all`, `sha_pinning_required: false`. `CONTRIBUTING.md` exige CI verde y revisión, pero no hay enforcement.
- **Impacto:** cualquier persona con escritura puede empujar a `main` o fusionar sin CI/revisión; una acción de terceros no fijada puede introducir código en CI.
- **Solución:** configurar protección de `main` (PR obligatorio, al menos una revisión, checks `CI` y `Escaneo de secretos`, prohibir force-push y borrado, conversaciones resueltas) y restringir Actions a acciones seleccionadas o exigir pin por SHA.
- **Dependencias:** permisos de administración; decisión del titular.
- **Aceptación:** `GET /branches/main/protection` devuelve reglas activas; un push directo a `main` es rechazado; `sha_pinning_required: true` o lista blanca equivalente.
- **Mitigación (2026-12-10, PR #54):** los 6 workflows de `main` fijan `actions/checkout`, `actions/setup-node` y `actions/upload-artifact` a SHA de commit.
- **Resolución (2026-12-10, M4b/LEG-002):** `GET /branches/main/protection` → protección activa con PR obligatorio, 12 checks CI, 0 aprobaciones, `enforce_admins: true`, `allow_force_pushes: false`, `allow_deletions: false` y `required_conversation_resolution: true`. `strict` queda en `false` para no bloquear las PR abiertas; el CI de `main` sigue ejecutándose en cada push. La aprobación humana se activará cuando exista un segundo mantenedor. `sha_pinning_required` sigue en `false`, pero los workflows están fijados a SHA.
- **Estado:** resuelto en M4b; seguimiento: `strict: true` y aprobación humana cuando exista segundo mantenedor.

### AUD-003 — Workflows de transporte y bootstrap con escritura

- **Evidencia:** workflows registrados sin archivo en `main`: `__bootstrap-apply` (id 443115559), `transport-p2`, `transport-sync-p21`, `transport-sync`, `UI-002 CI`. Las ramas `transport/sync-p2` y `transport/sync-p21` contienen workflows con `contents: write` que empujan a otras ramas; `__bootstrap-apply` aplicaba un árbol externo con `git read-tree`.
- **Impacto:** ejecución de código con permiso de escritura y salto de la revisión por PR; superficie de inyección desde un repositorio externo.
- **Solución:** eliminar los workflows registrados y los archivos de transporte; sustituirlos por PR normales. Si el transporte sigue siendo necesario, usar `workflow_dispatch` con entorno protegido y revisión obligatoria. Verificar que no quedan workflows registrados sin archivo.
- **Dependencias:** permiso de workflows/administración.
- **Aceptación:** `GET /actions/workflows` solo muestra los 6 workflows de `main`; no existe ningún workflow con `contents: write` en ramas de trabajo; el repositorio no ejecuta árboles externos.
- **Estado:** abierto.

### AUD-004 — Dependencias: sin Dependabot y vulnerabilidades de desarrollo

- **Evidencia:** no existe `.github/dependabot.yml` ni job de `dependency-review`/CodeQL. `npm audit --audit-level=high` → 7 vulnerabilidades (5 moderadas, 2 críticas) en `tinypool`/`vitest`; `npm audit --omit=dev` → 0.
- **Impacto:** las vulnerabilidades de la cadena de desarrollo/CI no se detectan automáticamente; el repositorio es público.
- **Solución:** añadir Dependabot (npm semanal, agrupado) y `dependency-review-action` en PR; planificar la actualización de `vitest` a una versión sin las advisories, evaluando compatibilidad y reejecutando la suite. No aplicar `npm audit fix --force` sin revisar el cambio mayor.
- **Dependencias:** permisos de workflows; pruebas de regresión.
- **Aceptación:** Dependabot activo; `npm audit --audit-level=high` sin críticas; suite completa en verde tras la actualización.
- **Mitigación (2026-12-10, PR #54):** `.github/dependabot.yml` configura actualizaciones semanales de npm y GitHub Actions.
- **Resolución (2026-12-10, M4b/LEG-003):** `vitest` y `@vitest/coverage-v8` actualizados a `5.1.2` en los 13 paquetes; `npm audit` → 0 vulnerabilidades en la raíz, `tools/economy-lab` y `tools/runtime-hardening-pg17`; `npm ci`, lint, typecheck, 212 pruebas y build en verde. Dependabot alerts (`204`) y security updates (`enabled: true`) activos. `.github/workflows/dependency-review.yml` añadido con `fail-on-severity: high`, pero **no es obligatorio todavía** para no bloquear #37/#53/#54, que no contienen el workflow.
- **Estado:** resuelto en M4b; seguimiento: hacer Dependency Review obligatorio tras integrar y rebasar las PR abiertas.

### AUD-005 — Artefacto E2E que puede enmascarar fallos

- **Evidencia:** `.github/workflows/e2e-browser.yml`: paso `Publicar capturas y trazas de red` con `if: always()` y `if-no-files-found: error`.
- **Impacto:** si el E2E falla antes de generar capturas, el paso de artefacto también falla y oculta el error original.
- **Solución:** `if-no-files-found: warn` o `continue-on-error: true` en el paso de artefacto.
- **Aceptación:** una ejecución E2E fallida conserva el error de la prueba como causa principal y publica artefactos si existen.
- **Resolución (2026-12-10, M4b/PR #55):** `if-no-files-found: warn` en `.github/workflows/e2e-browser.yml`.
- **Estado:** resuelto en M4b.

### AUD-006 — Backlog de ramas y PR sin plan de aterrizaje

- **Evidencia:** 42 ramas no principales; 27 PR abiertas; cadenas apiladas #1→#6→#9→#12→#15→#17→#18→#21, #38→#39→#40→#41 y #39→#42/#43; ramas sin PR (`transport/*`, `probe/*`, `governance/nc-reconciliation`).
- **Impacto:** divergencia, conflictos y trabajo perdido; coste de revisión creciente.
- **Solución:** este inventario y `MASTER_PLAN.md`; cerrar ramas D/E tras autorización; congelar ramas sin dueño; integrar una cadena por vez.
- **Aceptación:** cada rama tiene clase, decisión y responsable; no quedan ramas sin clasificar; las PR abiertas tienen criterio de cierre.
- **Estado:** en tratamiento.

### AUD-007 — Deriva documental

- **Evidencia:** `docs/README.md` línea 196 afirma que la Fase A sigue en PR #1 Draft y que CI/lockfile/Compose no están verificados; `README.md` línea 190 repite que la fundación está en PR #1; `docs/status/CURRENT_STATUS.md` (2026-12-08) dice migraciones 0001–0011 y solo PR #23/#25/#27; `docs/audit/REPOSITORY_STATUS.md` y `BRANCH_INVENTORY.md` tenían base `5c16356`/`62fd86a`; `docs/status/67` tiene base `62fd86a`.
- **Impacto:** un lector nuevo no puede saber qué está integrado; se toman decisiones sobre estados falsos.
- **Solución:** reescribir los documentos de estado con la base actual; marcar los históricos como `CONTEXTO`/`SUPERSEDIDO`; mantener una sola fuente de estado vigente; actualizar en cada misión.
- **Dependencias:** AUD-014.
- **Aceptación:** `docs/README.md`, `README.md`, `docs/status/CURRENT_STATUS.md` y `docs/audit/*` coinciden con `main` y con la evidencia de pruebas; no quedan afirmaciones de PR #1 como bloqueante.
- **Estado:** resuelto en M2 (PR #53): `README.md`, `docs/README.md`, `CURRENT_STATUS.md`, `42` y la matriz de pruebas se alinearon con `main`; los informes históricos quedaron etiquetados como CONTEXTO.

### AUD-008 — Colisiones de numeración de migraciones

- **Evidencia:** `feature/frontend-progressive-development` (#44) añade `0018_public_portal.sql` y `0019_admin_presence_editorial.sql`; `feature/notification-system-completion` (#39) añade `0018_notifications.sql`, `0019_notification_retention_and_chat_mute.sql`, `0020`–`0022`; `feature/phase-6-npc-ai` (#42) añade `0023_npc_phase6.sql`; `feature/national-territory-frontend` (#43) añade `0023_character_origin_territory.sql`; `feature/metabolism-nutrition` (#40) usa `0023`–`0025`.
- **Impacto:** dos ramas pueden aplicar migraciones distintas con el mismo número; el checksum/orden se rompe y el despliegue queda indeterminado.
- **Solución:** reservar bloques antes de integrar. Si #44 entra primero: #39 renumera a 0020+ y #42/#43 a 0027+. Si #39 entra primero: #44 renumera a 0023+. Las migraciones publicadas no se renumeran; las ramas no publicadas sí.
- **Dependencias:** decisión del titular sobre el orden de integración.
- **Aceptación:** no existen dos archivos con el mismo `NNNN` en la base final; `test:migrations` pasa desde vacío y sobre la versión anterior; el checksum es estable.
- **Estado:** abierto; requiere decisión.

### AUD-009 — PR #37 con formato roto

- **Evidencia:** check-run `Node 22 — formato, lint, tipos, pruebas y build` en `48154918511` → failure; log: «Code style issues found in 67 files»; el resto de checks (11) en success.
- **Impacto:** la PR no puede integrarse con el gate de formato; el cuerpo de la PR afirma que formato está verde, lo que no coincide con CI.
- **Solución:** ejecutar `npx prettier --write` sobre los 67 archivos, commit, push y reejecutar CI; después revisar el diff y fusionar si sigue limpio.
- **Aceptación:** `format:check` y los 12 checks en verde sobre el HEAD final; merge limpio contra `main`.
- **Resolución (2026-12-10):** `d5453b4` formatea los 67 archivos y `e2b5ee8` actualiza README/CHANGELOG; los generadores emiten JSON con Prettier (`json-format.mjs`, `printWidth: 100`), de modo que `--check` sigue siendo byte-idéntico. `format:check` → 73 archivos correctos; `npm run verify --prefix tools/world-content` → 168/168; CI 12/12; `mergeable_state: clean`. Los 38 JSON afectados comparan semánticamente iguales.
- **Estado:** resuelto en #37 (`e2b5ee8`); pendiente de fusión.

### AUD-010 — PR #39: CSS fuera del sistema de diseño y base obsoleta

- **Evidencia:** el verificador de `main` ejecutado sobre el árbol de `feature/notification-system-completion` devuelve múltiples hallazgos en `apps/web/src/notifications/notificationCenter.css`: colores hexadecimales (`#17242a`, `#fffaf0`, `#d86352`, `#c99a3d`, `#2c7a78`, `#5c686c`, `#287c57`, `#b87918`, `#fff`) y medidas literales (`min(90vh, 45rem)`, `gap: 0.65rem`, `padding: 0.85rem…`, `border-radius: 0.4rem`, `font-size: 0.72rem`, etc.). La rama tiene 5 conflictos con `main` (`apps/web/src/App.tsx`, `AuthPanel.tsx`, `GameView.tsx`, `styles.css`, `package.json`) y su base `cf2d85c` es anterior al control de diseño.
- **Impacto:** al rebasar, `design:check` fallará; el CSS local duplica tokens y rompe la identidad visual compartida.
- **Solución:** rebasar sobre `main`; sustituir colores/medidas por variables `--nc-*` y componentes compartidos; ejecutar `design:check`, `test:design-system`, `npm test`, laboratorios y E2E; resolver conflictos conservando la estructura actual de `main`.
- **Aceptación:** `design:check` y `test:design-system` en verde; 0 hallazgos de estilo; CI completo en verde; sin conflictos.
- **Estado:** abierto.

### AUD-011 — Cadena #39 sin CI fresco

- **Evidencia:** #39 tiene 12 checks en success en `c7597c2` (2026-12-09), pero su base es `cf2d85c` y `main` avanzó 68 commits después; #40 no tiene check-runs publicados; #41/#42/#43 tienen checks en sus HEAD, pero heredan la base de #39.
- **Impacto:** el verde no se hereda; tras el rebase pueden aparecer fallos de diseño, tipos, migraciones o E2E.
- **Solución:** reejecutar la batería completa en cada rama después de cada rebase; no promover #40–#43 hasta que #39 esté estable.
- **Aceptación:** cada PR tiene CI completo en verde sobre su base final; #40 deja de estar sin checks.
- **Estado:** abierto.

### AUD-012 — Kernel de entregas (#19/#26)

- **Evidencia:** `feature/world-kernel-foundation` conserva 4 archivos exclusivos: `db/migrations/0003_kernel_event_deliveries.sql`, `packages/kernel/src/postgresEventDeliveryStore.ts` (+ test) y documentación. `0003` colisiona con `0003_player_state.sql` de `main`; `feat/kernel-delivery-schema` (#26) añade otra migración `0003_kernel_event_deliveries.sql` y no incluye el adaptador TypeScript.
- **Impacto:** no se puede integrar sin renumerar y reconciliar con el outbox durable `0002`; #26 está superada.
- **Solución:** rebasar #19 sobre `main`, renumerar la migración al siguiente número libre, integrar el store con pruebas contra PostgreSQL real, documentar la relación con `runtime_outbox` y cerrar #26.
- **Aceptación:** migración única y no colisionada; `test:pg-p1`/`test:pg-p2`/`test:migrations` en verde; store cubierto por pruebas; #26 cerrada con justificación.
- **Estado:** abierto.

### AUD-013 — Ramas y PR redundantes

- **Evidencia:** 18 ramas D con 0 archivos exclusivos (cadena Fase A/P1/P2/economía/kernel/hardening/infra) y 12 ramas E de andamiaje; #38 es ancestro de #39; los archivos de notificaciones de #11/#14 son idénticos a los de #39.
- **Impacto:** ruido, riesgo de re-fusión accidental y confusión sobre la fuente de verdad.
- **Solución:** cerrar PR y eliminar ramas tras autorización, con comentario que referencie la implementación sustituta; conservar assets.
- **Aceptación:** solo quedan ramas con trabajo exclusivo o assets; cada cierre tiene justificación y referencia.
- **Estado:** abierto.

### AUD-014 — Dispersión de fuentes de estado

- **Evidencia:** `docs/status/` (17 archivos), `docs/audit/` (5), `docs/reviews/`, `docs/planning/`, `docs/roadmap/`; `CURRENT_STATUS.md`, `REPOSITORY_STATUS.md`, `42`, `50`, `67`, `72`, `74`, `76` repiten estados con fechas y SHA distintos.
- **Impacto:** contradicciones y documentación sin propietario.
- **Solución:** un índice único; `CURRENT_STATUS.md` como fuente vigente; los informes históricos se marcan como `CONTEXTO`/`SUPERSEDIDO` y no se actualizan salvo para corregir una contradicción peligrosa.
- **Aceptación:** un lector encuentra el estado vigente en un solo documento; los históricos están etiquetados.
- **Estado:** mitigado en M2 (PR #53): índice único y etiquetas CONTEXTO/HISTÓRICO; queda revisar los documentos históricos restantes en M9.

### AUD-015 — Bundle web grande

- **Evidencia:** build de `apps/web` en `npm run demo`: `dist/assets/index-BA0MicyV.js 1,632.65 kB │ gzip: 448.67 kB`; Vite advierte «Some chunks are larger than 500 kB».
- **Impacto:** carga inicial alta en redes móviles lentas, contrario al objetivo de equipos modestos.
- **Solución:** cargar Phaser/`GameSurface` bajo demanda (ya hay un chunk separado según el PR #44, verificar en `main`), dividir el portal y medir el bundle con `vite build --report` o equivalente.
- **Aceptación:** bundle inicial por debajo del umbral acordado; medición antes/después; sin regresión funcional.
- **Estado:** abierto.

### AUD-016 — E2E no se ejecuta en pushes a `main`

- **Evidencia:** `.github/workflows/e2e-browser.yml` se dispara en `pull_request` y en pushes a `feature/p2-account-auth-browser-e2e` y `feature/p2-authoritative-player-movement`; no en `main`.
- **Impacto:** una fusión puede dejar `main` sin verificación E2E en CI; la verificación local de esta auditoría sí pasó, pero no queda registrada como check de `main`.
- **Solución:** añadir `main` a `push.branches` o convertir el E2E en check obligatorio de PR y ejecutarlo también tras la fusión.
- **Aceptación:** el HEAD de `main` tiene un run E2E en success.
- **Resolución (2026-12-10, M4b/LEG-004):** decisión del titular: E2E en PR, programación nocturna (03:00 UTC), `workflow_dispatch` y `workflow_call` para pre-release; **no** en cada push a `main`. El CI normal sigue en cada push a `main`. La primera ejecución nocturna se verificará tras el merge de #55.
- **Estado:** resuelto por decisión; primera ejecución programada pendiente.

### AUD-017 — `CURRENT_STATUS.md` desactualizado

- **Evidencia:** `docs/status/CURRENT_STATUS.md` fecha 2026-12-08; dice «migraciones 0001–0011» y «PR #23, #25 y #27»; `main` tiene 0001–0017 y los PR #28–#36 fusionados.
- **Impacto:** estado de producto incorrecto para agentes y revisores.
- **Solución:** reescribir con la base actual y la matriz de capacidades verificada; enlazar a `TEST_EVIDENCE_2026-12-10.md`.
- **Aceptación:** el documento cita `71e9eae`, 0001–0017 y los PR fusionados; no contradice `REPOSITORY_STATUS.md`.
- **Estado:** resuelto en M2 (PR #53).

### AUD-018 — CSV grandes versionados

- **Evidencia:** `tools/economy-lab/reports/examples/long-5y-seed99.csv` 816K, `long-3y-seed7.csv` 488K, etc.; `.git` 23 MB.
- **Impacto:** crecimiento del repositorio; no bloquea.
- **Solución:** conservar si son evidencia reproducible; si no, mover a artefactos de CI o a un almacenamiento externo. No eliminar sin comprobar referencias.
- **Aceptación:** decisión documentada; el repositorio no crece con nuevos CSV sin justificación.
- **Estado:** aceptado con seguimiento.

### AUD-019 — Falta `SECURITY.md`, `CODEOWNERS` y plantilla de PR

- **Evidencia:** `.github/` solo contiene `workflows/`; no hay `SECURITY.md`, `CODEOWNERS`, `PULL_REQUEST_TEMPLATE.md` ni `ISSUE_TEMPLATE/`.
- **Impacto:** en un repositorio público no hay canal de divulgación de vulnerabilidades ni propiedad clara de revisión.
- **Solución:** añadir `SECURITY.md` (canal privado, alcance, plazos), `CODEOWNERS` y plantilla de PR con evidencia/estados.
- **Aceptación:** archivos presentes; la plantilla exige pruebas y estados VERIFIED/NOT TESTED/BLOCKED.
- **Mitigación (2026-12-10, PR #54):** `SECURITY.md` y `.github/pull_request_template.md` añadidos.
- **Resolución (2026-12-10, M4b):** `.github/CODEOWNERS` asigna todas las rutas, incluido el propio archivo, a `@Lean031110`. Por decisión del titular no se exige aprobación humana todavía; `require_code_owner_reviews` permanece en `false` hasta que exista un segundo mantenedor de confianza.
- **Estado:** resuelto en M4b; aprobación humana pendiente de segundo mantenedor.

### AUD-020 — Control de diseño nuevo y ramas antiguas

- **Evidencia:** `tools/ci/check-design-system.mjs` se introdujo en `306ee17` y se endureció hasta `71e9eae`; `cf2d85c` (base de #39) no lo contiene. `npm run design:check` sobre #39 falla.
- **Impacto:** ramas antiguas pueden parecer verdes y romper el gate al rebasar.
- **Solución:** incluir `design:check` y `test:design-system` en la checklist de rebase de toda rama de UI; no aceptar un CI anterior a la introducción del gate como evidencia.
- **Aceptación:** toda rama de UI tiene un run con `design:check` en success sobre su base final.
- **Estado:** abierto.

### AUD-021 — Identificadores de infraestructura en documentación pública

- **Evidencia:** `.env.example` incluye `NEON_PROJECT_ID=crimson-mode-01412023`, `NEON_DATABASE`, `NEON_BRANCH`; `docs/operations/NEON_TEST_DATABASE.md` describe el proyecto y roles; `README.md` cita el proyecto.
- **Impacto:** no es un secreto, pero facilita reconocimiento y no debería publicarse si el repositorio se trata como producción privada.
- **Solución:** decisión del titular. Si el repositorio sigue público, documentar que son identificadores no sensibles y rotar cualquier credencial; si pasa a privado, mantenerlos. No incluir cadenas de conexión ni contraseñas.
- **Aceptación:** no hay secretos ni cadenas con contraseña en el árbol; la documentación distingue identificador de credencial.
- **Resolución (2026-12-10, M4b/LEG-001):** el titular decide mantener el repositorio público. Los identificadores de Neon no son credenciales; no hay cadenas de conexión con contraseña y el escáner de secretos da 0 hallazgos. Se mantiene la recomendación de rotar cualquier credencial que se haya expuesto y no publicar secretos.
- **Estado:** resuelto en M4b (decisión: público; sin secretos).

### AUD-022 — Pruebas de world-content fuera del CI

- **Evidencia:** `tools/world-content` contiene 168 pruebas (`npm test --prefix tools/world-content`) y un `verify` con fixtures, referencia y validación estricta. El job `Node 22` de `.github/workflows/ci.yml` ejecuta `npm test`, que solo recorre los workspaces; no hay paso `test:world-content` ni inclusión del módulo en `workspaces`. El PR #37 declara 168/168 ejecutadas localmente, pero CI no las ejecuta.
- **Impacto:** una regresión futura en el registro de contenido mundial puede pasar desapercibida aunque el resto del CI esté verde.
- **Solución:** añadir un script raíz `test:world-content` y un paso en CI (o declarar `tools/world-content` como workspace si no altera build/typecheck). Ejecutar `npm run test:world-content` y `npm run verify --prefix tools/world-content` en el job Node.
- **Aceptación:** el job Node ejecuta las 168 pruebas y el `verify` del módulo; una rotura en `tools/world-content` pone el CI en rojo.
- **Estado:** abierto; se abordará en M4 (GitHub Actions) o en una misión de seguimiento.

### AUD-023 — Secret scanning y push protection desactivados

- **Evidencia:** `GET /repos/Lean031110/NEMESIS_Cuba` → `secret_scanning: disabled`, `secret_scanning_push_protection: disabled`, `dependabot_security_updates: disabled`; `GET /vulnerability-alerts` → `404 Vulnerability alerts are disabled`; `GET /automated-security-fixes` → `enabled: false`.
- **Impacto:** un secreto empujado al repositorio público no se detecta ni se bloquea automáticamente; las alertas de dependencias tampoco están activas.
- **Solución:** activar secret scanning, push protection y Dependabot alerts/security updates desde la configuración de seguridad; revisar y rotar cualquier secreto histórico.
- **Aceptación:** `secret_scanning` y `secret_scanning_push_protection` en `enabled`; `vulnerability-alerts` responde `204`; security updates `enabled: true`; no hay secretos abiertos.
- **Resolución (2026-12-10, M4b/LEG-003):** `secret_scanning` y `secret_scanning_push_protection` en `enabled`; `PUT /vulnerability-alerts` → `204`; `GET /automated-security-fixes` → `enabled: true`; dependency graph disponible (`GET /dependency-graph/sbom` → `200`). Se conserva `tools/security/scan-secrets.mjs` en CI. `secret_scanning_non_provider_patterns` y `secret_scanning_validity_checks` siguen desactivados; no formaban parte de la decisión y se documentan como limitación.
- **Estado:** resuelto en M4b.

## 4. Hallazgos descartados o no confirmados

- **Duplicación de archivos por hash:** no se encontraron archivos idénticos duplicados fuera de `node_modules`/`dist` en `main`.
- **Inyección SQL por interpolación:** no se encontraron consultas con interpolación de plantillas en `services/`/`packages/`; las migraciones usan SQL estático y `exec` controlado.
- **Secretos reales:** el escáner encontró 0 hallazgos en 484 archivos. Esto no sustituye un escaneo del historial completo; se declara como limitación.
- **Cookies:** `Secure`, `HttpOnly` (sesión) y `SameSite=Lax`; el token CSRF se expone en cookie no HttpOnly de forma deliberada y se valida por cabecera.
- **Admin:** `ADMIN_TOKEN` se compara en tiempo constante contra un hash; sin token no hay administradores.

## 5. Mapa a misiones

| Misión | Hallazgos |
|---|---|
| M1 — Registro central | AUD-006, AUD-014 (parcial) |
| M2 — Verdad documental | AUD-007, AUD-014, AUD-017, AUD-019 (docs), AUD-021 (docs) |
| M3 — Integrar #37 | AUD-009 |
| M4 — Seguridad GitHub | AUD-001, AUD-002, AUD-003, AUD-004, AUD-005, AUD-016, AUD-019, AUD-021, AUD-022, AUD-023 |
| M5 — Corregir #39 | AUD-010, AUD-011, AUD-020 |
| M6 — Integrar #44 | AUD-008 (si entra primero) |
| M7 — Kernel #19/#26 | AUD-012 |
| M8 — Limpieza | AUD-013 |
| M9 — Auditoría final | Todos |
| M10 — Fase V assets | Rama F |
