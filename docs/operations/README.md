# Operación, staging y gobierno documental

Fuentes canónicas: `../08_MODULES_AND_ZERO_DOWNTIME.md`, `../19_ADMIN_SECURITY_ANTICHEAT_ANALYTICS.md`, `../33_ADMIN_DASHBOARD_MONETIZATION_AND_DONATIONS_2026-12-02.md`, `40_GITHUB_PREVIEW_DEPLOYMENT_AND_STAGING.md` y `43_DAILY_REVIEW_AND_DOCUMENT_GOVERNANCE.md`.

Staging de frontend: **Cloudflare Workers Builds + Workers Static Assets + Worker Previews** (NC-072); GitHub Actions ejecuta CI. La conexión del proveedor, el Worker, la URL preview, los entornos Neon/Render y sus estados no deben inferirse de este README: consulta [CURRENT_STATUS](../status/CURRENT_STATUS.md), [CLOUDFLARE_DEPLOYMENT.md](./CLOUDFLARE_DEPLOYMENT.md), [TEST_ENVIRONMENT.md](./TEST_ENVIRONMENT.md) y [NEON_TEST_DATABASE.md](./NEON_TEST_DATABASE.md). El repositorio es público en el corte 2026-12-17; cualquier texto histórico que lo describa como privado se refiere a una etapa anterior. El backend persistente MMO se opera separado del frontend; previews usan entornos y datos sintéticos.

**Nota de restauración (2026-12-03):** se corrigió la opción histórica Cloudflare Pages, supersedida por NC-072. La nota es historial de decisión, no estado de conexión actual.

## Entorno de pruebas Free (2026-12-10)

- [FREE_TIER_RUNBOOK.md](./FREE_TIER_RUNBOOK.md): pasos exactos para Render, Cloudflare, Brevo y verificación remota.
- [TEST_ENVIRONMENT.md](./TEST_ENVIRONMENT.md): arquitectura, límites Free, variables y estado verificado.
- [CLOUDFLARE_DEPLOYMENT.md](./CLOUDFLARE_DEPLOYMENT.md): Worker, assets, secreto de borde y bloqueos.
- [NEON_TEST_DATABASE.md](./NEON_TEST_DATABASE.md): proyecto histórico; el proyecto vigente es `nemesis-cuba-test`.
- [TEST_EVIDENCE_2026-12-10.md](./TEST_EVIDENCE_2026-12-10.md): comandos, resultados y límites de la verificación.
- [STAGING_VERIFICATION_2026-12-11.md](./STAGING_VERIFICATION_2026-12-11.md): estado real de Render, Worker, correo y bloqueos del despliegue.

## Despliegue de staging

- [STAGING_DEPLOY_RUNBOOK.md](./STAGING_DEPLOY_RUNBOOK.md): pasos, checks obligatorios, criterios de PASS/FAIL, aborto, reversión, artefactos y qué acción cambia el estado. Es el procedimiento operativo; el estado vivo no se infiere de aquí.
- [STAGING_READINESS_2026-12-30.md](./STAGING_READINESS_2026-12-30.md): estado de solo lectura separado por conceptos (migraciones, historial legado, backend operativo, despliegue desde `main`, bundle del Worker).

Staging son **cuatro** capas distintas que no se sincronizan: el Worker de
Cloudflare publica `apps/web/dist` mediante `deploy-cloudflare.yml` (manual y
protegido), la API Fastify de Render se despliega por su dashboard con
`autoDeployTrigger: off` en `render.yaml`, la base de datos Neon la actualiza el
migrador del `startCommand` y el Blueprint de Render solo aporta configuración
declarada (y está pausado). Un push a `main` no despliega ninguna de las cuatro.
El estado de cada capa y el preflight están en
[DEPLOY_STAGING_PREFLIGHT.md](./DEPLOY_STAGING_PREFLIGHT.md).
