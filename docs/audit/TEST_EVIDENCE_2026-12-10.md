# Evidencia de pruebas — 2026-12-10

**Base:** `main` @ `71e9eaeb981a7027ad5f6744954c4d604479e075`.
**Entorno:** contenedor Linux, Node `v24.22.3` (el repositorio declara Node 22 en `.nvmrc`), npm `12.2.2`, PostgreSQL `17.12` en contenedor `postgres:17-alpine`, Chromium headless `159.0.8154.6` (Playwright).
**Regla:** solo se marca PASS lo ejecutado en esta sesión. Los resultados de CI remoto se citan por run y no se confunden con los locales.

## 1. Instalación

| Comando | Resultado |
|---|---|
| `npm ci --no-audit --no-fund` | exit 0; 362 paquetes |

## 2. Controles estáticos

| Comando | Resultado |
|---|---|
| `npm run design:check` | exit 0 |
| `npm run test:design-system` | 4/4 PASS |
| `npm run format:check` | exit 0 |
| `npm run lint` | exit 0 |
| `npm run typecheck` | exit 0 |
| `npm run build` | exit 0 |
| `npm test` | **305/305 PASS** en 13 grupos de workspace |
| `npm run test:tools` | 8/8 PASS |
| `git diff --check` | sin errores |
| `node tools/security/scan-secrets.mjs --root .` | 0 hallazgos en 484 archivos |
| `npm audit --omit=dev --audit-level=high` | 0 vulnerabilidades |
| `npm audit --audit-level=high` | 7 vulnerabilidades (5 moderadas, 2 críticas) en `tinypool`/`vitest` (dev) |

## 3. Laboratorios PostgreSQL

Ejecutados con `NEMESIS_TEST_PG_URL=postgres://…@127.0.0.1:55432/postgres` y bases desechables creadas por cada laboratorio.

| Comando | Resultado |
|---|---|
| `npm run test:pg-p1` | 19/19 PASS |
| `npm run test:pg-p2` | 18/18 PASS |
| `npm run test:auth` | 16/16 PASS |
| `npm run test:ledger` | 17/17 PASS |
| `npm run test:economy-core` | 46/46 PASS (PostgreSQL 17.12) |
| `npm run test:game` | 59/59 PASS |
| `npm run test:migrations` | OK: 0016 → 0017, datos preservados y checksum reutilizado |

## 4. E2E de navegador

`npm run test:e2e` → **RESULTADO: E2E OK**.

Viewports ejecutados:

- `375×667`: registro, verificación, login, escena Phaser, movimiento por teclado, movimiento táctil, recarga/persistencia, logout.
- `768×1024`: mismos recorridos.
- `1280×720`: mismos recorridos.

Diagnóstico del servidor en la prueba: `status: conectado · posición del servidor`, `canvases: 1`, `GET /worlds/.../players/...` con `200`. Artefactos generados en `artifacts/e2e/` (ignorados por Git).

## 5. Demo vertical con reinicio

`npm run demo` → exit 0. Salida relevante:

```text
[demo] PostgreSQL listo: PostgreSQL 17.12
[demo] migraciones aplicadas: 17
[demo] economía inicializada (bootstrap atómico)
[demo] jugador demo_player y personaje … creados
[demo] sesión emitida (token de 43 caracteres, no se imprime)
[demo] saldo inicial CUP: 5000
[demo] ajuste auditado: +10000 CUP
[demo] compra: 1 × aceite, impuesto 600, total 12600
[demo] saldo final CUP: 2400
[demo] diario …: 3 líneas, suma 0
[demo] evento persistido: world.demo.purchase
[demo] tras reiniciar el pool: saldo CUP 2400
[demo] eventos recuperados: 1
[demo] OK: flujo vertical completo y persistente
```

## 6. CI remoto de `main`

Cinco workflows en success sobre `71e9eae`:

| Workflow | Run |
|---|---|
| CI | https://github.com/Lean031110/NEMESIS_Cuba/actions/runs/48585864939 |
| P1 — servicios con PostgreSQL real | https://github.com/Lean031110/NEMESIS_Cuba/actions/runs/48585864983 |
| Economía — PostgreSQL 17/18 | https://github.com/Lean031110/NEMESIS_Cuba/actions/runs/48585864992 |
| PostgreSQL 17/18 — runtime | https://github.com/Lean031110/NEMESIS_Cuba/actions/runs/48585865437 |
| P2 — movimiento autoritativo | https://github.com/Lean031110/NEMESIS_Cuba/actions/runs/48585866161 |

El workflow E2E **no** se ejecuta en pushes a `main` (AUD-016). La verificación E2E de esta sesión es local.

## 7. CI de las PR activas

| PR | HEAD | Resultado |
|---|---|---|
| #37 | `1de2f818` | 11 success, 1 failure: `Node 22 — formato, lint, tipos, pruebas y build` (run 48154918511); formato falla en 67 archivos |
| #39 | `c7597c2b` | 12/12 success en run 48415220516 y laboratorios/E2E asociados; base antigua, no incluye el control de diseño |
| #44 | `462fdffd` | 12/12 success en run 48609636089 y laboratorios/E2E asociados |

## 8. Comprobaciones específicas de auditoría

| Comprobación | Resultado |
|---|---|
| `git merge-tree --write-tree main <rama>` para 42 ramas | 3 limpias (`#37`, `#44`, `governance`), 39 con conflictos; el detalle está en `BRANCH_INVENTORY.md` |
| Comparación de blobs rama vs `main` | 18 ramas D con 0 archivos exclusivos; assets F con 890 exclusivos |
| `npm run design:check` sobre el árbol de #39 | **falla**: colores y medidas literales en `apps/web/src/notifications/notificationCenter.css` |
| Numeración de migraciones por rama | colisiones detectadas: #44 vs #39 (0018–0019) y #42 vs #43 (0023) |
| Workflows registrados | 11; 5 sin archivo en `main` (`__bootstrap-apply`, `transport-p2`, `transport-sync-p21`, `transport-sync`, `UI-002 CI`) |
| Protección de `main` | 404, sin protección |
| `actions/permissions` | `allowed_actions: all`, `sha_pinning_required: false` |

## 9. Limitaciones declaradas

- No se ejecutó `npm run test:all` completo en una sola invocación; se ejecutaron todos sus componentes por separado (build, test, tools, pg-p1, pg-p2, auth, ledger, economy-core, game, migrations, e2e, demo).
- No se conectó a Neon ni a Cloudflare; no se probó producción ni staging.
- No se ejecutó carga, soak, accesibilidad formal ni pruebas en dispositivos reales.
- No se ejecutó `docker build`/`docker compose` localmente; CI sí tiene un job `Imagen de contenedor y Compose` en success.
- No se escaneó el historial completo de Git en busca de secretos; el escáner cubre el árbol actual (484 archivos).
- No se auditaron visualmente los 844 assets de la rama protegida.
- Los CI de las ramas activas se citan tal como están publicados; no se reejecutaron tras un rebase porque esta misión no modifica esas ramas.
