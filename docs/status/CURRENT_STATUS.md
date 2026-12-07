# Estado actual de NÉMESIS CUBA

**Fecha de corte:** 2026-12-03 19:50 (America/Havana).  
**Fuente de estado:** GitHub del repositorio privado y auditoría 54.

## GitHub y entrega actual

- **Snapshot de auditoría:** main = 272cd91ccf95e8cad92ebba2a82280d9d3abf01a; PR #1 HEAD = ece9791b82327b32c3918d83f8c4cbc86a9cc54d (35 commits ahead, 0 behind; comparación main...feature/phase-a-foundation). PR #1 sigue abierta, Draft y no fusionada.
- **PR #2 visual:** abierta como Draft, rama art/visual-foundation-pack-2026-12-04, base feature/phase-a-foundation en ece9791b82327b32c3918d83f8c4cbc86a9cc54d, HEAD 523f25fcd44deb4418d8fb876436beee8318a660; 28 commits ahead, 0 behind de su base, 300 archivos según comparación. No modifica main directamente y no tiene revisión registrada.
- **Assets PR #2:** catálogo JSON y QA declaran 629 recursos y 0 incidencias automatizadas; esto no equivale a aprobación visual ni integración. Hay contradicción documental: cuerpo de PR dice 612; ASSET_PRODUCTION_STATUS.md dice total 483 y sus familias suman 507; tabla de familias en QA suma 621 mientras encabezado/catálogo dicen 629. Reconciliar un conteo único antes de aceptar el lote.
- **Revisión visual:** mockups y hojas siguen REVIEW_REQUIRED según la PR; QA declara revisión estética humana y Android real pendientes. No se descargaron ni inspeccionaron visualmente los PNG en esta auditoría.
- **Reviews:** PR #1 y PR #2 sin reviews ni review threads registrados.

- **Repositorio de producción:** `Lean031110/NEMESIS_Cuba`, privado; default branch `main`.
- **Rama de Fase A:** `feature/phase-a-foundation`.
- **PR #1:** abierta, Draft, base `main`, no fusionada; GitHub reportó `mergeable=true` pero esto no sustituye CI ni aceptación.
- **HEAD:** cambia con cada commit; consultar GitHub y registrar el SHA exacto en cada reporte de revisión. La auditoría 54 conserva el snapshot inicial que examinó.
- **main:** sin cambios de esta entrega; ninguna fusión ni despliegue productivo autorizado.
- **CI:** no hay `.github/workflows/ci.yml`; plantilla en `docs/operations/CI_SETUP.md`. La integración del agente recibe 403 por falta de permiso Workflows.
- **Lockfile:** `package-lock.json` pendiente; REQ-A-010 BLOCKED.
- **Preview web:** Cloudflare no conectado; no existe Worker Preview URL confirmada.
- **Docker Compose:** definición presente, ejecución no probada. No hay Docker CLI en el entorno de auditoría.
- **Protección de main:** no se ha verificado una ruleset/branch protection con PR obligatoria y checks.

## Fase actual

**Fase A está implementada parcialmente en la rama de la PR, no aceptada ni integrada.** Contiene monorepo npm, shells React/Vite para web/admin, API Fastify mínima con `GET /health`, worker skeleton y packages de dominio/contratos/config. No existe todavía el MMO online ni el servidor de simulación.

**Fase B no debe comenzar sobre main** hasta que se cierren los gates técnicos de la Fase A, la PR se revise y se fusione por decisión expresa.

## Prototipo de referencia separado

El prototipo local descrito en el documento 46 sigue dentro de `games/nemesis-cuba/app/` en el repositorio padre `Lean031110/NEMESIS_MCA`. Se conserva como referencia de diseño y comportamiento; no es el servidor autoritativo, no debe copiarse como backend y no se confunde con la fundación de producción del repositorio privado.

El prototipo tiene la evidencia histórica indicada en doc 46 (11 pruebas), pero esa evidencia no prueba el código del monorepo ni el funcionamiento en producción.

## Evidencia técnica de la PR

- El agente reportó inicialmente 31 pruebas PASS, Prettier, ESLint, typecheck y build PASS con Node 24.22.3/npm 11.19.1.
- La auditoría del titular corrigió la semántica de `required: false` en `packages/config/src/env.ts` y añadió tres pruebas; también alineó `@types/node` a 22 en config/domain/api/worker.
- Esos cambios **no se han vuelto a probar**. La evidencia del primer snapshot es histórica y no cubre el nuevo código.
- El entorno de auditoría usa Node 22.16.0/npm 10.9.2, pero no tiene `node_modules`, no tiene Docker CLI y no logra llegar a `registry.npmjs.org` (`EAI_AGAIN`). No se pudieron ejecutar format/lint/typecheck/tests/build ni Compose con el nuevo snapshot.
- El estado de prueba de configuración y typecheck vuelve a NOT VERIFIED hasta ejecutar en Node 22.

## Lo que aún no existe

Autenticación, sesiones, MFA/RBAC funcional, PostgreSQL conectado a API, migraciones reales, backups/restore probado, ledger autoritativo online, WebSocket, scheduler durable, outbox/inbox, mundo Phaser, mapa geográfico real, NPC del servidor, multijugador, economía multiusuario, panel administrativo operativo, NEM/CUP-R, pagos, Transfermóvil, compras, casino, radio comercial, social online, energía doméstica, Revolico, Mercado Estatal, PWA instalable, analítica real, telemetría de errores integrada, hosting/preview y operación de producción.

## Diseño documentado

Los sistemas de vida, vivienda, energía, apagones, bodega, remesas, bancos, ahorro/préstamos, mercados, impuestos, Revolico, Mercado Estatal, cadenas de suministro, misiones, eventos, encuestas, elecciones, ranking, social, fiestas, radio, monetización y Dashboard están especificados en sus documentos canónicos. **Estar especificado no significa implementado ni probado.**

## Gates críticos abiertos

1. **Fase A:** Node 22/npm 10, lockfile real, `npm ci`, suite completa y build.
2. **CI:** activar GitHub Actions en cada PR con permiso Workflows del repositorio; obtener checks verdes en el HEAD real.
3. **Compose:** probar PostgreSQL, healthcheck, API `/health`, cierre y reset en un host Docker.
4. **Gobierno GitHub:** proteger `main` con PR obligatoria y checks CI reales.
5. **Preview:** conectar Cloudflare Workers Builds con acceso limitado a este repo y comprobar dos pushes/URL; mantener admin privada/protegida y no desplegar producción automáticamente.
6. **Licencia final:** `LICENSE` actual reserva derechos y dice expresamente que la licencia final de distribución sigue pendiente (F0-003).
7. Parámetros económicos, presupuesto de recompensas, salarios, precios, impuestos, remesas, ahorro y crédito.
8. Benchmark Phaser 4 en Android modesto y navegador móvil.
9. Inventario de municipios/barrios/establecimientos con fuentes y licencias.
10. Seguridad, privacidad, edad, moderación, cumplimiento legal y revisión de proveedores/pagos.
11. Hosting, coste mensual, concurrencia, backups/restore, observabilidad y recuperación.
12. Licencias de música (composición y máster), territorios y acuerdos antes de radio comercial.

## Referencias inmediatas

- `docs/README.md` — índice y precedencia.
- `docs/DECISION_LOG.md` — decisiones NC y gates pendientes.
- `docs/status/42_IMPLEMENTATION_READINESS_CHECKLIST.md` — evidencia por tarea.
- `docs/status/44_PARAMETER_REGISTRY_AND_CONFIG_GATES.md` — valores PENDING/DISABLED.
- `docs/architecture/45_MODULE_CONTRACT_TEMPLATE_AND_INTEGRATION_RULES.md` — contratos.
- `docs/implementation/48_IMPLEMENTATION_BASELINE_AND_DECISIONS_2026-12-02.md` — línea base.
- `docs/implementation/49_AGENT_IMPLEMENTATION_PROMPT.md` — prompt de programación.
- `docs/implementation/51_PROTOTYPE_REUSE_AUDIT_AND_MATRIX.md` y `52_REQUIREMENT_TRACEABILITY_MATRIX.md` — auditoría/trazabilidad.
- `docs/implementation/53_PHASE_A_FOUNDATION.md` y `54_PHASE_A_OWNER_AUDIT_2026-12-03.md` — entrega y revisión del titular.
- `docs/operations/40_GITHUB_PREVIEW_DEPLOYMENT_AND_STAGING.md` — previews/CI/CD.

## Integración verificada de ramas (2026-12-07)

Se creó la rama `integration/verified-backend-foundation` a partir de `feature/economy-core`
(PR #21), que ya contiene la cadena verificada Fase A → runtime → P1 → P2 movimiento →
P2.1 identidad → economía. Sobre ella se integraron `main` (documentación canónica) y,
cuando el merge sea limpio y las pruebas vuelvan a pasar, el kernel de mundo y la
infraestructura Neon/Cloudflare. Nada se fusiona a `main` sin autorización del propietario
(AGENT_GUIDE §2). Este estado debe regenerarse tras cada integración.

### Evidencia de la rama de integración (2026-12-07)

Sobre `integration/verified-backend-foundation` (base `feature/economy-core` + `main` +
kernel + infra) se ejecutaron y aprobaron:

- `npm run build`, `npm run lint` y `npm run format:check`: PASS.
- `npm test`: **211/211**.
- `npm run test:economy-core`: **46/46** contra PostgreSQL 17.12 real.
- `npm run test:pg-p1`: **19/19**; `test:pg-p2`: **18/18**; `test:auth`: **16/16**.
- `npm audit --omit=dev`: **0 vulnerabilidades**.

Total: **310 pruebas**. No se ejecutó E2E de Chromium en esta sesión ni despliegue
Cloudflare/Neon. La siesta de 30 s está probada como regla pura, pero su persistencia y API
siguen pendientes. NPC AI, misiones, social y producción no están implementados. El detalle
y los bloqueos están en `docs/audit/REPOSITORY_STATUS.md`; el inventario de ramas, en
`docs/audit/BRANCH_INVENTORY.md`.
