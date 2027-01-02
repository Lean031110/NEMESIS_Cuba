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

## Android: emuladores, teléfonos y compatibilidad de WebView

- [ANDROID_EMULATOR_MATRIX.md](./ANDROID_EMULATOR_MATRIX.md): matriz de
  emuladores API 26/34/35, conteos por nivel y artefactos de CI.
- [ANDROID_WEBVIEW_API26.md](./ANDROID_WEBVIEW_API26.md): por qué el nivel 26
  pasa las pruebas y aun así no valida el render; opciones y quién decide.
- [ANDROID_TWO_DEVICE_TEST.md](./ANDROID_TWO_DEVICE_TEST.md): procedimiento en
  dos teléfonos, selección por serial, versión de WebView por dispositivo y
  captura de logs sin datos personales.
- [ANDROID_DEVICE_BENCHMARK.md](./ANDROID_DEVICE_BENCHMARK.md): medición de
  rendimiento en hardware real y origen HTTPS obligatorio.

Ninguna de estas pruebas se ha ejecutado en teléfonos físicos. La cobertura
actual es de emuladores en CI; no se anota como medición de hardware.
