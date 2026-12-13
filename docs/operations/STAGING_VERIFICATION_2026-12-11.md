# Verificación de staging — 2026-12-11

Este documento registra comprobaciones ejecutadas, no intenciones. El commit
exacto se añade al cerrar la entrega; los resultados de abajo corresponden al
árbol de trabajo con los cambios de autenticación y despliegue de esta sesión.

## Servicios externos

| Comprobación | Comando | Resultado |
|---|---|---|
| Salud del Worker | `curl -fsS https://nemesis-cuba-edge.lean031110-lba.workers.dev/health` | `200`, `status: ok` |
| Readiness de Render | `curl -fsS https://nemesis-cuba-test-api-74wj.onrender.com/ready` | `200`, `database: ok`, `migrations: 19/19`, `kernel: READY` |
| Estado público por el borde | `curl -fsS .../public/status` | `200`, componentes API/base/migraciones operativos |
| Estado directo sin secreto de borde | `curl ... https://nemesis-cuba-test-api-74wj.onrender.com/public/status` | `403 forbidden` (protección correcta) |
| Origen canónico | `POST /auth/password/forgot` con `Origin` del Worker | `202 accepted` |
| Origen ajeno | mismo POST con `Origin: https://atacante.example` | `403 forbidden_origin` |
| Transporte de correo | mismo POST con correo sintético inexistente | `202 accepted` (no revela existencia) |

El bundle HTML que sirve el Worker sigue siendo anterior a esta entrega
(`assets/index-bCnzDH2K.js`) y no contiene el titular actual de portada. Por eso
el smoke remoto de navegador falla en la portada hasta desplegar el nuevo
bundle. No se presenta como release actualizado.

## Pruebas locales ejecutadas

| Comando | Resultado |
|---|---|
| `npm run typecheck` | PASS |
| `npm test` | 478 pruebas PASS (15 archivos API incluidos) |
| `npm run test:auth` | 16/16 PASS |
| `npm run test:portal` | 18/18 PASS |
| `npm run test:admin` | 17/17 PASS |
| `npm run test:migrations` | PASS, 0017 → 0019, datos preservados |
| `npm run test:edge` | 10/10 PASS |
| `npm run test:tools` | 8/8 PASS |
| `npm run design:check` | PASS |
| `npm run test:design-system` | 4/4 PASS |
| `npm run lint` | PASS |
| `npm run format:check` | PASS |
| `npm run test:all` | 19/19 comandos PASS |
| `npm run test:e2e` | PASS en 360x640, 390x844, 768x1024, 1280x720, 1366x768 |
| `npm run build` | PASS |

El E2E local recorre registro, verificación por enlace, login, creación del
personaje, juego, persistencia tras recarga, logout, recuperación de contraseña
y ruta protegida sin sesión.

## CI remoto

Sobre `8b2a683`, los workflows de la rama ejecutaron 16 checks: 15 en PASS y el
job de despliegue en `skipped` porque el Environment `staging` no tiene
`CLOUDFLARE_API_TOKEN`. Pasaron CI, E2E Chromium, PostgreSQL 17/18, P1, P2,
economía PG17/PG18, migraciones 0017 → 0019, contenedor/Compose y escaneo de
secretos. El despliegue no se declara ejecutado.

`workflow_run` no se registra desde una rama no predeterminada; por eso el
workflow de Cloudflare ahora se activa en cada push a
`feature/frontend-progressive-development` y espera los checks del mismo SHA
antes de desplegar.

Evidencia visual en `docs/evidence/2026-12-11/`:

- `360x640-portada.png`, `390x844-portada.png`, `768x1024-portada.png`,
  `1280x720-portada.png`, `1366x768-portada.png`.
- `360x640-registro.png`, `390x844-registro.png`, `768x1024-registro.png`,
  `1280x720-registro.png`, `1366x768-registro.png`.
- `360x640-crear-personaje-resumen.png`,
  `390x844-crear-personaje-resumen.png`,
  `768x1024-crear-personaje-resumen.png`,
  `1280x720-crear-personaje-resumen.png`,
  `1366x768-crear-personaje-resumen.png`.

## Correo transaccional

- `EmailMessage` admite `html` opcional; Brevo envía `htmlContent` y
  `textContent`, SMTP envía `html` y `text`, y el capturador conserva ambos.
- El enlace de verificación es
  `<APP_ORIGIN>/verificar-correo?token=...`; antes apuntaba a `/?verify=...` y
  no abría la pantalla de verificación.
- Las plantillas incluyen caducidad, uso único, aviso de seguridad, enlace de
  respaldo y versión de texto. No usan imágenes ni recursos remotos.
- `render.yaml` fija `APP_ORIGIN` al Worker y conserva `MAIL_TRANSPORT` con
  `sync: false` para no sustituir Brevo por `disabled`.
- La recepción final en un buzón controlado por el propietario no se ha
  comprobado en esta sesión; no se declara entregada.

## Despliegue continuo

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:ab414edcce024e94c3436cd67ef876a95107512af24fcdd5e69d3e1c940a6d3e -->

- La referencia histórica a despliegues por checks no es operativa: el propietario confirmó `autoDeployTrigger: off` el 13 de diciembre de 2026. Consultar [estado y procedimiento](TEST_ENVIRONMENT.md#6-migraciones-y-arranque-de-staging).

<!-- /coderabbit-ai-generated:v1 -->
- Cloudflare: workflow disparado por push a la rama de staging, espera
  CI/E2E/PostgreSQL 17/18/P1/P2/economía/migraciones/contenedor/secretos del
  mismo SHA, compila, despliega y ejecuta smoke HTTP + E2E remoto.
- Si falta `CLOUDFLARE_API_TOKEN`, el `preflight` omite el despliegue con aviso;
  no simula éxito.
- El Environment `staging` de GitHub no expone el token en este entorno, por lo
  que el Worker no se ha reemplazado en esta sesión.

## Bloqueos reales

1. `CLOUDFLARE_API_TOKEN` ausente en el Environment `staging`: impide desplegar
   el nuevo bundle y repetir el smoke remoto contra el portal actualizado.
2. No se ha confirmado la recepción de un correo Brevo en un buzón controlado.
3. El despliegue automático de Render no se ha podido observar desde aquí; el
   blueprint y el commit están preparados, pero la confirmación requiere acceso
   al panel o a la API de Render.
