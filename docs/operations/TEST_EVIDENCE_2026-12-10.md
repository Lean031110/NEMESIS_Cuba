# Evidencia de pruebas — 2026-12-10

Entorno local: Node 24.22.3 (CI usa Node 22), PostgreSQL 17.12 embebido para
laboratorios, Neon PostgreSQL 18.7 para la verificación de staging.

## Comandos y resultados

> Tabla de la primera validación de la entrega. La consolidación final de la
> PR #44 está al final del documento.

| Comando | Resultado |
|---|---|
| `npm run typecheck` | PASS — todos los workspaces |
| `npm run lint` | PASS — 0 errores |
| `npm run design:check` | PASS |
| `npm test` | PASS — 467 pruebas, 0 fallos |
| `npm run test:edge` | PASS — 10/10 |
| `npm run test:tools` | PASS — 8/8 |
| `npm run test:design-system` | PASS — 4/4 |
| `npm run test:migrations` | PASS — `0017 → 0019`, datos preservados |
| `npm run test:portal` | PASS — 17/17 |
| `npm run test:admin` | PASS — 17/17 |
| `npm run build` | PASS |
| `npm run test:e2e` | PASS — 59 comprobaciones, 5 viewports, 100 capturas |
| `npm run test:e2e:remote` (local Neon, HTTP permitido) | PASS — 2 viewports, login/sesión/onboarding/logout |
| `npm run test:all` | PASS — incluye build, unitarias, laboratorios, E2E y demo |
| `node tools/security/scan-secrets.mjs --root .` | PASS — 812 archivos, 0 secretos |
| `wrangler deploy --dry-run` | PASS — configuración válida, 40 assets, Worker 7,80 KiB; sin desplegar |

## E2E de navegador

Viewports ejecutados: `360×640`, `390×844`, `768×1024`, `1280×720`,
`1366×768`. Cada uno recorre portada, secciones públicas, anuncio, registro,
verificación, login, creación/configuración del personaje, estado del jugador,
perfil, mundo, Phaser, movimiento por teclado y táctil, recarga/persistencia,
logout, recuperación y ruta protegida sin sesión.

Artefactos: `artifacts/e2e/<run>/<viewport>/*.png` y `summary.json`.
`artifacts/` está ignorado por Git.

## Verificación contra Neon

| Comprobación | Resultado |
|---|---|
| Migraciones | 19/19 |
| Contenido editorial | 11 entradas |
| `/health` y `/ready` | 200 |
| `/public/status` sin secreto | 403 |
| `/public/status` con secreto | 200 |
| Login `qa_nemesis` | 200, sesión `__Host-` |
| Onboarding GET/PUT | 200 / 201, origen persistido |
| Estadísticas públicas | 1 cuenta, 1 personaje, 184 territorios |

## Integración continua del HEAD `a21a1dd`

| Workflow | Resultado | Enlace |
|---|---|---|
| CI (formato, lint, tipos, 467 pruebas, build y borde) | PASS | https://github.com/Lean031110/NEMESIS_Cuba/actions/runs/48646437321 |
| E2E — navegador real (Chromium, 3 viewports) | PASS | https://github.com/Lean031110/NEMESIS_Cuba/actions/runs/48646437297 |
| PostgreSQL 17/18 — runtime y migraciones | PASS | https://github.com/Lean031110/NEMESIS_Cuba/actions/runs/48646437307 |
| Economía — PostgreSQL 17/18 | PASS | https://github.com/Lean031110/NEMESIS_Cuba/actions/runs/48646437415 |
| P1/P2 y contenedor | PASS | https://github.com/Lean031110/NEMESIS_Cuba/actions/runs/48646437252 |

## Pendiente de ejecutar

- Smoke remoto real: requiere URL pública de Render + Cloudflare.
- Registro con correo real: requiere `BREVO_API_KEY` y dominio autenticado.
- `CLOUDFLARE_API_TOKEN`: sin él no se despliega el Worker.

## Consolidación de PR #44 (2026-12-10)

| Comando | Resultado |
|---|---|
| `npm run typecheck` | PASS — todos los workspaces |
| `npm run lint` | PASS — 0 errores |
| `npm test` | PASS — 472 pruebas, 0 fallos, 65 archivos |
| `npm run test:edge` | PASS — 10/10 |
| `npm run test:tools` | PASS — 8/8 |
| `npm run design:check` | PASS |
| `npm run test:portal` | PASS — 17/17 contra PostgreSQL 17.12 |
| `npm run test:admin` | PASS — 17/17 |
| `npm run test:migrations` | PASS — 0017 → 0019, datos preservados |
| `npm run build -w @nemesis/web` | PASS — entrada 280,29 kB (86,83 kB gzip); Phaser en chunk aparte (1.405,82 kB / 378,55 kB gzip) |
| `npm run test:e2e` | PASS — 5 viewports, 19 pasos por viewport; `artifacts/e2e/mxi5zcgl_5qvf` |
| `node tools/security/scan-secrets.mjs --root .` | PASS — 828 archivos, 0 secretos |

GitHub Actions sobre `fe4dd71`: 14/14 checks en PASS (CI Node 22, E2E Chromium 3 viewports, PostgreSQL 17/18, economía PG17/PG18, P1/P2, imagen de contenedor y escaneo de secretos).

El HEAD `fe4dd71` incorpora los commits de staging y CI añadidos después de la consolidación: correo deshabilitado en staging con verificación obligatoria, Worker con secreto preaprovisionado, proyecto Render aislado, parseo robusto de la URL del Worker y formato exacto de Prettier.

Los artefactos E2E incluyen capturas por viewport y `summary.json`. No se
ejecutó `test:e2e:remote` en esta pasada porque el entorno Render/Cloudflare no
está desplegado ni autorizado; no se declara PASS remoto.
