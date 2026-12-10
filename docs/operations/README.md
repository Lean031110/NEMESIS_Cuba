# Operación, staging y gobierno documental

Fuentes canónicas: `../08_MODULES_AND_ZERO_DOWNTIME.md`, `../19_ADMIN_SECURITY_ANTICHEAT_ANALYTICS.md`, `../33_ADMIN_DASHBOARD_MONETIZATION_AND_DONATIONS_2026-12-02.md`, `40_GITHUB_PREVIEW_DEPLOYMENT_AND_STAGING.md` y `43_DAILY_REVIEW_AND_DOCUMENT_GOVERNANCE.md`.

Staging de frontend: **Cloudflare Workers Builds + Workers Static Assets + Worker Previews** (NC-072). Neon PostgreSQL y Cloudflare están documentados con evidencia histórica, pero esta auditoría (2026-12-10) no revalidó ninguno de los dos; el backend sigue sin hosting duradero. El repositorio es público. Estado y pasos: [NEON_CLOUDFLARE_FOUNDATION.md](./NEON_CLOUDFLARE_FOUNDATION.md). El backend persistente MMO se aloja aparte; previews con datos sintéticos y entorno separado.

**Nota de restauración (2026-12-03):** este README se restauró al migrar el expediente y se corrigió la recomendación histórica de Cloudflare Pages, supersedida por NC-072 (Workers Builds + Static Assets). La forma original está en la rama de origen del repositorio padre.
