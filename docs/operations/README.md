# Operación, staging y gobierno documental

Fuentes canónicas: `../08_MODULES_AND_ZERO_DOWNTIME.md`, `../19_ADMIN_SECURITY_ANTICHEAT_ANALYTICS.md`, `../33_ADMIN_DASHBOARD_MONETIZATION_AND_DONATIONS_2026-12-02.md`, `40_GITHUB_PREVIEW_DEPLOYMENT_AND_STAGING.md` y `43_DAILY_REVIEW_AND_DOCUMENT_GOVERNANCE.md`.

Staging de frontend: **Cloudflare Workers Builds + Workers Static Assets + Worker Previews** (NC-072). Neon PostgreSQL está provisionado con bases aisladas para development/production; Cloudflare está autenticado pero la GitHub App todavía debe autorizar el repositorio privado. Estado y pasos: [NEON_CLOUDFLARE_FOUNDATION.md](./NEON_CLOUDFLARE_FOUNDATION.md). El backend persistente MMO se aloja aparte; previews con datos sintéticos y entorno separado.

**Nota de restauración (2026-12-03):** este README se restauró al migrar el expediente y se corrigió la recomendación histórica de Cloudflare Pages, supersedida por NC-072 (Workers Builds + Static Assets). La forma original está en la rama de origen del repositorio padre.

## Entorno de pruebas Free (2026-12-10)

- [FREE_TIER_RUNBOOK.md](./FREE_TIER_RUNBOOK.md): pasos exactos para Render, Cloudflare, Brevo y verificación remota.
- [TEST_ENVIRONMENT.md](./TEST_ENVIRONMENT.md): arquitectura, límites Free, variables y estado verificado.
- [CLOUDFLARE_DEPLOYMENT.md](./CLOUDFLARE_DEPLOYMENT.md): Worker, assets, secreto de borde y bloqueos.
- [NEON_TEST_DATABASE.md](./NEON_TEST_DATABASE.md): proyecto histórico; el proyecto vigente es `nemesis-cuba-test`.
- [TEST_EVIDENCE_2026-12-10.md](./TEST_EVIDENCE_2026-12-10.md): comandos, resultados y límites de la verificación.
- [STAGING_VERIFICATION_2026-12-11.md](./STAGING_VERIFICATION_2026-12-11.md): estado real de Render, Worker, correo y bloqueos del despliegue.
