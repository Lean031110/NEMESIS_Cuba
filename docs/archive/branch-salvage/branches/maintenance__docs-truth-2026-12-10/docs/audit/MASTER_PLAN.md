# Plan maestro de correcciones y consolidación — 2026-12-10

**Base:** `main` @ `71e9eaeb981a7027ad5f6744954c4d604479e075`.
**Regla:** una misión por vez. No se inicia la siguiente hasta recibir `CONTINÚA`. Cada misión termina con pruebas, documentación, commit, PR cuando proceda e informe.
**Fuente de hallazgos:** `FINDINGS_REGISTER.md`.

## 1. Orden y dependencias

```text
M1 Registro central (COMPLETADA)
 ├── M2 Verdad documental
 ├── M3 Integrar #37
 ├── M4 Seguridad GitHub (requiere decisiones)
 └── M5 Corregir #39
       ├── M6 Integrar #44 (orden según decisión)
       └── M7 Kernel #19/#26
             └── M8 Limpieza de ramas
                   └── M9 Auditoría final de main
                         └── M10 Fase V assets
```

M2 no bloquea código, pero debe ejecutarse antes de la auditoría final. M3 es independiente de M5/M6 y de bajo riesgo. M4 requiere aprobación del titular para cambios de configuración de GitHub. M5 y M6 compiten por la numeración de migraciones: el orden lo decide el titular.

## 2. Misiones

### M1 — Registro central de auditoría y evidencia

- **Estado:** COMPLETADA (2026-12-10).
- **Objetivo:** dejar una fuente persistente del estado real, el inventario de ramas/PR, los hallazgos, el plan y la evidencia de pruebas.
- **Hallazgos:** AUD-006, AUD-014 (parcial).
- **Archivos:** `docs/audit/REPOSITORY_STATUS.md`, `BRANCH_INVENTORY.md`, `FINDINGS_REGISTER.md`, `MASTER_PLAN.md`, `TEST_EVIDENCE_2026-12-10.md`, `ASSET_AUDIT_SCOPE.md`, `README.md`.
- **Pruebas:** las de `TEST_EVIDENCE_2026-12-10.md` (batería local completa) y `npm run format:check` sobre los documentos.
- **Aceptación:** documentos coherentes, sin secretos, con SHA, comandos y resultados; PR abierta sin fusionar.
- **Resultado:** ver informe de misión.

### M2 — Verdad documental de `main`

- **Estado:** COMPLETADA (2026-12-10).
- **Objetivo:** eliminar las contradicciones entre `README.md`, `docs/README.md`, `docs/status/CURRENT_STATUS.md` y las auditorías; marcar documentos históricos como `CONTEXTO`/`SUPERSEDIDO`; actualizar la matriz de capacidades.
- **Hallazgos:** AUD-007, AUD-014, AUD-017, AUD-019 (parte documental), AUD-021 (parte documental).
- **Archivos:** `README.md`, `docs/README.md`, `docs/status/CURRENT_STATUS.md`, `docs/status/README.md`, `docs/audit/README.md`, documentos 50/67/72/74/76 (etiquetas históricas).
- **Dependencias:** M1.
- **Solución:** una sola fuente de estado vigente; enlaces a evidencia; no borrar historia, etiquetarla.
- **Riesgos:** eliminar contexto útil al “limpiar”; mitigación: conservar históricos y añadir cabecera de estado.
- **Aceptación:** ninguna afirmación de que PR #1 bloquea `main`; `CURRENT_STATUS` cita `71e9eae`, 0001–0017 y los PR fusionados; `npm run format:check` en verde.
- **Pruebas:** `npm run format:check`, revisión de enlaces relativos, `git diff --check`.
- **Resultado:** `README.md`, `docs/README.md`, `CURRENT_STATUS.md`, `docs/status/README.md`, `42` §0, `TEST_MATRIX.md` y `PHASES_AND_ACCEPTANCE.md` alineados con `main` @ `71e9eae`; los informes históricos quedaron etiquetados como CONTEXTO/HISTÓRICO; 0 enlaces relativos rotos y 0 hallazgos de secretos. PR #53 (stacked sobre #52).

### M3 — Integrar #37 `feature/world-content-registry`

- **Estado:** completada; pendiente de fusión por el titular.
- **Objetivo:** corregir el formato, reejecutar CI y preparar la fusión de la adición pura del registro de contenido mundial.
- **Hallazgos:** AUD-009; se detectó AUD-022 (pruebas del módulo fuera del CI).
- **Archivos:** `tools/world-content/**` (67 archivos formateados, más `json-format.mjs`); `docs/world-content/**` sin cambios.
- **Dependencias:** M1.
- **Solución aplicada:** Prettier sobre los 67 archivos; los generadores de fixtures, referencia y benchmark emiten JSON con `json-format.mjs` (`parser: "json"`, `printWidth: 100`); `renderReference()` y `renderCase()` pasan a asíncronas y sus tests las esperan.
- **Riesgos:** reformatear datos y romper comparaciones byte-idénticas. Mitigación: los 38 JSON afectados comparan semánticamente iguales y los `--check` de fixtures/referencia pasan.
- **Aceptación:** 12/12 checks en verde; merge limpio; 168/168 pruebas del módulo; sin migraciones. **Cumplida.**
- **Pruebas:** `FORMAT_BASE=origin/main npm run format:check` → 73 correctos; `npm run lint` → 0; `npm run verify --prefix tools/world-content` → 168/168; `git diff --check` → OK; CI 12/12 sobre `e2b5ee8`; `mergeable_state: clean`.
- **Resultado:** rama `feature/world-content-registry` en `e2b5ee8`, 89 archivos, +31 999/−0, PR #37 Draft con CI 12/12. No se fusionó: falta autorización del titular. Comentarios de evidencia: https://github.com/Lean031110/NEMESIS_Cuba/pull/37#issuecomment-7600444838 y https://github.com/Lean031110/NEMESIS_Cuba/pull/37#issuecomment-7600837871

### M4 — Seguridad y gobierno de GitHub

- **Estado:** M4a completada en PR #54; M4b implementada (configuración aplicada); PRs #53/#54/#55 pendientes de fusión.
- **Objetivo:** cerrar la superficie de exposición y evitar merges sin control.
- **Hallazgos:** AUD-001, AUD-002, AUD-003, AUD-004, AUD-005, AUD-016, AUD-019, AUD-021, AUD-022, AUD-023.

#### M4a — Línea base versionada

- **Estado:** completada; PR #54 Draft, CI 12/12, pendiente de fusión.
- **Cambios:** `SECURITY.md`; `.github/pull_request_template.md`; `.github/dependabot.yml` para npm y GitHub Actions; Actions de los 6 workflows fijadas a SHA (`checkout` v4.4.0, `setup-node` v4.4.0, `upload-artifact` v4.6.2).
- **Pruebas:** `FORMAT_BASE=origin/main npm run format:check` → 7 archivos correctos; `lint` y `typecheck` → 0; `npm test` → 212/212; `build` → 0; escaneo de secretos → 0 en 493 archivos; CI 12/12 sobre `a0636b1` y reejecución sobre `fc1bbf6`.
- **Resultado:** PR #54 (Draft). No se modificaron `main`, licencia, visibilidad, protección de ramas ni funciones de seguridad de GitHub.
- **Documento:** `docs/audit/M4A_SECURITY_BASELINE_2026-12-10.md` (incluido en PR #54).

#### M4b — Configuración de GitHub

- **Estado:** implementada; configuración de GitHub aplicada y verificada; código pendiente de fusión en #55 y licencia/docs en #53.
- **Decisiones aplicadas (LEG-001 a LEG-005):**
  - repositorio público; software bajo PolyForm Strict 1.0.0; derechos creativos reservados por separado;
  - `main` protegido con PR obligatorio, 12 checks CI, 0 aprobaciones, conversaciones resueltas, `enforce_admins`, sin force-push ni borrado;
  - secret scanning y push protection activos; escáner personalizado conservado;
  - Dependabot alerts y security updates activos; actualizaciones semanales;
  - vulnerabilidades de desarrollo corregidas con Vitest 5.1.2; Dependency Review añadido, aún no obligatorio;
  - `.github/CODEOWNERS` con `@Lean031110` en todas las rutas;
  - E2E en PR, nocturno (03:00 UTC), `workflow_dispatch` y `workflow_call`; sin push a `main`; CI normal en cada push a `main`.
- **Evidencia:** `GET /branches/main/protection` → 12 contexts, 0 approvals, `enforce_admins: true`, force-push/borrado `false`, conversaciones `true`; `security_and_analysis` → secret scanning y push protection `enabled`; `GET /vulnerability-alerts` → `204`; `GET /automated-security-fixes` → `enabled: true`; `GET /dependency-graph/sbom` → `200`; `npm audit` → 0 en raíz y laboratorios; CI de #55 pendiente de cierre.
- **Aceptación:** protección activa, servicios de seguridad activos, `CODEOWNERS` presente, 0 vulnerabilidades y E2E reconfigurado. **Pendiente de seguimiento:** hacer Dependency Review obligatorio tras integrar las PR abiertas; verificar la primera ejecución nocturna; eliminar workflows huérfanos (`AUD-003`); activar aprobación humana cuando exista un segundo mantenedor.
- **Pruebas:** `GET /branches/main/protection`, `GET /repos/...`, `GET /vulnerability-alerts`, `GET /automated-security-fixes`, `GET /dependency-graph/sbom`, `npm ci`, `npm audit`, `lint`, `typecheck`, `npm test`, `build`, `design:check`.
- **Resultado:** implementada; PRs #53 (licencia/docs, CI 12/12), #54 (línea base, CI 12/12) y #55 (CODEOWNERS/E2E/dependencias, CI 13/13) en Draft, pendientes de autorización de fusión.
- **Documento:** `docs/audit/M4B_GOVERNANCE_2026-12-10.md`.

### M5 — Corregir la cadena #39

- **Estado:** pendiente.
- **Objetivo:** rebasar `feature/notification-system-completion` sobre `main`, migrar el CSS de notificaciones al sistema de diseño, resolver conflictos, renumerar migraciones y reejecutar la batería.
- **Hallazgos:** AUD-010, AUD-011, AUD-020.
- **Archivos:** `apps/web/src/notifications/**`, `apps/web/src/phone/**`, `apps/web/src/App.tsx`, `apps/web/src/styles.css`, `package.json`, `db/migrations/0018`–`0022`, `services/api/**`, `services/worker/**`, `tools/notifications-lab/**`, `tools/npc-lab/**`.
- **Dependencias:** M1; decisión de orden con M6.
- **Solución:** rebase; reemplazar colores/medidas literales por tokens/componentes; conservar la estructura de `main`; renumerar migraciones si #44 entra primero; ejecutar `design:check` y toda la suite; promover #40–#43 después.
- **Riesgos:** conflictos en `App.tsx`/`styles.css`; pérdida de trabajo al resolver; migraciones mal renumeradas. Mitigación: rebase por commits pequeños, revisión de diff, `test:migrations` desde vacío y sobre la versión anterior.
- **Aceptación:** `design:check` y `test:design-system` en verde; CI completo en verde; 0 conflictos; migraciones únicas; E2E de dos jugadores y notificaciones en verde.
- **Pruebas:** `npm run design:check`, `npm run test:design-system`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:notifications`, `npm run test:npc`, `npm run test:game`, `npm run test:migrations`, `npm run test:e2e`, `npm run demo`.
- **Resultado:** pendiente.

### M6 — Integrar #44 `feature/frontend-progressive-development`

- **Estado:** pendiente; requiere decisión de orden.
- **Objetivo:** integrar portal público, CMS editorial, administración y onboarding, o rebasar si #39 entra primero.
- **Hallazgos:** AUD-008.
- **Archivos:** `apps/web/**`, `apps/admin/**`, `services/api/src/{portal,editorial,adminApi,adminAuth,onboarding,presence,readiness}.ts`, `db/migrations/0018`–`0019`, `packages/territory/**`, `packages/domain/src/{avatarSprite,characterAppearance,markdown}.ts`, `tools/{admin-lab,portal-lab,content}/**`.
- **Dependencias:** M1, M5 (orden), M2 (documentación de estado).
- **Solución:** revisar el alcance, confirmar que no hay funcionalidades a medias; resolver la numeración de migraciones; CI completo; fusión con aprobación del titular.
- **Riesgos:** feature grande (181 archivos) con cambios en `App.tsx`; conflicto con #39; seguridad del panel admin. Mitigación: revisión de auth/CSRF, pruebas de portal/admin, E2E, migraciones.
- **Aceptación:** CI 12/12 en verde sobre la base final; `design:check` en verde; E2E de portal, admin y juego en verde; migraciones únicas; sin secretos.
- **Pruebas:** `npm run test:all`, `npm run design:check`, `npm run test:e2e`, `npm run test:admin`/`test:portal` si existen, `npm audit`.
- **Resultado:** pendiente.

### M7 — Kernel de entregas (#19/#26)

- **Estado:** pendiente.
- **Objetivo:** integrar el `PostgresEventDeliveryStore` y su migración sin colisionar con `main`; cerrar #26.
- **Hallazgos:** AUD-012.
- **Archivos:** `packages/kernel/src/postgresEventDeliveryStore.ts`, su prueba, `db/migrations/00XX_kernel_event_deliveries.sql`, `docs/implementation/65_EVENT_BUS_PERSISTENCE.md`, `docs/status/63`–`65`.
- **Dependencias:** M1, M2.
- **Solución:** rebase; renumerar la migración; reconciliar con `runtime_outbox`; pruebas PostgreSQL; documentar.
- **Riesgos:** duplicar el outbox; malinterpretar leases; migración incompatible. Mitigación: revisar `0002`, pruebas de concurrencia/expiración/dead-letter.
- **Aceptación:** migración única; store probado; `test:pg-p1`, `test:pg-p2`, `test:migrations` en verde; #26 cerrada.
- **Pruebas:** `npm run test:pg-p1`, `npm run test:pg-p2`, `npm run test:migrations`, `npm test`.
- **Resultado:** pendiente.

### M8 — Limpieza de ramas y PR

- **Estado:** pendiente; requiere autorización.
- **Objetivo:** cerrar PR redundantes y eliminar ramas D/E, conservando assets y evidencia.
- **Hallazgos:** AUD-013.
- **Acciones:** comentar y cerrar #1, #4, #6, #7, #9, #11, #12, #13, #14, #15, #17, #18, #20, #21, #26, #38; eliminar ramas D/E; conservar #2 (assets) y las ramas A/B/C.
- **Dependencias:** M3, M5, M6, M7 (para que el contenido sustituto esté en `main`).
- **Riesgos:** borrar trabajo único; mitigación: verificación de 0 archivos exclusivos y comentario de sustitución antes de borrar.
- **Aceptación:** solo quedan ramas con trabajo exclusivo o assets; cada cierre tiene justificación.
- **Pruebas:** `git ls-remote --heads`, comparación de contenido, `GET /pulls?state=open`.
- **Resultado:** pendiente.

### M9 — Auditoría final de `main` (Fase IV)

- **Estado:** pendiente.
- **Objetivo:** revisión transversal tras las integraciones.
- **Comprobaciones:** historial vs PR aprobadas; dependencias y migraciones; contratos entre módulos; duplicaciones; tests; workflows; build; documentación; configuraciones; rutas inexistentes; secretos; lockfiles; separación de base de pruebas; regresiones.
- **Dependencias:** M2–M8.
- **Aceptación:** sin P0/P1 abiertos; P2/P3 registrados con plan; batería completa en verde; documentación sincronizada.
- **Resultado:** pendiente.

### M10 — Fase V: auditoría de assets

- **Estado:** pendiente.
- **Objetivo:** auditar individualmente los 844 recursos de la rama `art/visual-foundation-pack-2026-12-04`, validar licencias y clasificar cada asset.
- **Hallazgos:** rama F.
- **Dependencias:** M9.
- **Regla:** no fusionar la rama de assets; no sustituir originales sin registrar el cambio.
- **Aceptación:** inventario completo, inspección visual individual, validación técnica, clasificación APPROVED/CORREGIBLE/RECREAR/RECHAZADA/PENDIENTE y registro de licencias.
- **Resultado:** pendiente.

## 3. Decisiones que requieren al titular

1. **Visibilidad del repositorio y licencia** (AUD-001/AUD-021): privado con forks desactivados o público con licencia/avisos coherentes.
2. **Protección de `main` y pinning de Actions** (AUD-002): aplicar reglas estrictas o mantener el flujo actual.
3. **Orden de integración #44 vs #39** (AUD-008): decide qué línea renumera migraciones.
4. **Cierre y borrado de ramas D/E** (AUD-013): autorización explícita tras la evidencia.
5. **Retirada de workflows de transporte** (AUD-003): confirmar que no se necesitan para ninguna automatización vigente.
6. **Actualización de `vitest`** (AUD-004): aceptar el cambio mayor y su regresión.

## 4. Criterios de terminación de la operación

La operación principal se dará por terminada cuando:

- todas las ramas estén inspeccionadas y clasificadas;
- las PR relevantes tengan resolución justificada;
- el trabajo útil y validado esté en `main`;
- la rama de assets esté identificada y protegida;
- no queden P0/P1 conocidos sin resolver;
- los P2/P3 restantes estén documentados y priorizados;
- tests, compilaciones y workflows aplicables estén validados;
- las integraciones entre módulos estén comprobadas;
- no haya duplicaciones conocidas sin justificación;
- la documentación esté sincronizada;
- la base de pruebas esté separada;
- se haya hecho la revisión transversal final de `main`.
