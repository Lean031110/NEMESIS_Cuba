# Estado actual de NÉMESIS CUBA

**Fecha de corte:** 2026-12-10 (America/Havana).
**Rama:** `main` @ `71e9eaeb981a7027ad5f6744954c4d604479e075`.
**Fuente de verdad:** código + pruebas ejecutadas. Este documento resume; la evidencia completa está en `docs/audit/TEST_EVIDENCE_2026-12-10.md` y la auditoría del repositorio en `docs/audit/REPOSITORY_STATUS.md`.

## 1. Entrega actual

- Backend modular ejecutable: API Fastify, worker, kernel, runtime, dominio, economía/ledger, juego, NPC, misiones, eventos, social, chat y políticas.
- Migraciones `0001`–`0017` reproducibles desde vacío y sobre versiones anteriores.
- `npm run demo` ejecuta un flujo vertical real contra PostgreSQL y verifica persistencia tras reiniciar el pool.
- La batería local verificada pasa: build, 305 pruebas de workspace, 175 pruebas de laboratorios PostgreSQL, migraciones, E2E de navegador y demo.
- CI de `main`: 5/5 workflows en success sobre `71e9eae` (CI, P1, P2, Economía PG17/18 y PG17/18).
- PR fusionados que construyeron el estado actual: #16, #23, #24, #25, #27, #28, #29, #30, #31, #32, #33, #34, #35 y #36.
- La auditoría 2026-12-10 vive en la PR #52 (Draft) y no se ha fusionado.

## 2. Verificado

| Área | Estado | Evidencia |
|---|---|---|
| Build, tipos, lint, formato y diseño | PASS | `design:check`, `test:design-system` 4/4, `format:check`, `lint`, `typecheck`, `build` |
| Identidad, registro, login, sesiones | PASS | `test:auth` 16/16 |
| Movimiento autoritativo | PASS | `test:pg-p2` 18/18 |
| Ledger de doble partida, idempotencia y reconciliación | PASS | `test:ledger` 17/17 |
| Economía CUP/NEM/CADECA, mercados, tesorería | PASS | `test:economy-core` 46/46 |
| Juego, reloj, vida, siesta, inventario, auditoría, NPC, misiones, eventos, social, chat y políticas | PASS | `test:game` 59/59 |
| P1: API, migraciones y worker | PASS | `test:pg-p1` 19/19 |
| Migraciones y bootstrap atómico | PASS | `test:migrations` 0016 → 0017 |
| E2E web | PASS | 3 viewports; movimiento, recarga, persistencia y logout |
| Demo backend con reinicio | PASS | 17 migraciones, compra, diario cuadrado y evento persistido |
| Escaneo de secretos | PASS | 0 hallazgos en 484 archivos; escáner personalizado conservado |
| Dependencias de producción | PASS | `npm audit --omit=dev` 0 vulnerabilidades |
| Dependencias de desarrollo | PASS | `npm audit` 0 vulnerabilidades tras Vitest 5.1.2 |
| Gobierno de GitHub | PASS | `main` protegido: PR, 12 checks, 0 aprobaciones, `enforce_admins`, sin force-push ni borrado; secret scanning, push protection y Dependabot activos |
| Licencia y derechos | PASS | PolyForm Strict 1.0.0 en `LICENSE`; reserva creativa separada en `NOTICE.md` |

## 3. Implementado pero parcial

- **Mundo:** zona de prueba; no existe mapa nacional ni densidad territorial completa.
- **Metabolismo:** energía y hambre persistidos; falta alimentación y tick por lotes del worker.
- **NPC:** motor determinista, persistencia y API; faltan percepción automática y rutinas.
- **Misiones:** definiciones, progreso y reclamo idempotente; faltan expiraciones.
- **Eventos:** lectura del log durable; falta emisión de eventos de dominio.
- **Social:** relaciones unidireccionales, perfiles, visitas y bloqueo; faltan reputación, grupos y fiestas.
- **Políticas:** motor versionado y API; falta aplicarlas en todos los flujos económicos y sociales.
- **Frontend:** shell mínimo en `main`; el portal, el teléfono, las notificaciones y la administración visual están en ramas activas (#39 y #44), no integrados.
- **Banca y crédito:** ledger y cuentas; préstamos e intereses siguen desactivados por gates.
- **Producción, empresas y nómina:** no implementados.
- **Gobierno e IA estatal:** no implementados.

## 4. No habilitado o bloqueado

- **Producción pública:** no hay hosting duradero del backend ni servicio multijugador público.
- **Pagos y NEM real:** compra real, catálogo premium y CADECA comercial permanecen deshabilitados por decisión.
- **Casino y lotería con apuestas:** apagados.
- **Neon/Cloudflare:** documentados y con evidencia histórica; esta auditoría no se conectó a ellos ni revalidó producción.
- **Gobierno de GitHub:** `main` está protegido con PR, 12 checks CI, resolución de conversaciones, sin force-push ni borrado y `enforce_admins`; no se exige aprobación humana hasta que exista un segundo mantenedor (LEG-002). Secret scanning, push protection, Dependabot alerts y security updates están activos (LEG-003). El repositorio es público y el software usa PolyForm Strict 1.0.0; los derechos creativos están reservados (LEG-001).
- **Assets visuales:** la rama `art/visual-foundation-pack-2026-12-04` permanece separada y no se fusiona hasta completar la Fase V.

## 5. Comandos

```bash
npm ci
npm run build
npm run test
npm run test:tools
npm run test:pg-p1
npm run test:pg-p2
npm run test:auth
npm run test:ledger
npm run test:economy-core
npm run test:game
npm run test:migrations
npm run test:e2e
npm run demo
npm run test:all
```

Guías:

- `docs/audit/REPOSITORY_STATUS.md` — estado real y límites.
- `docs/audit/TEST_EVIDENCE_2026-12-10.md` — evidencia ejecutada.
- `docs/audit/FINDINGS_REGISTER.md` — hallazgos `AUD-001`–`AUD-021`.
- `docs/audit/MASTER_PLAN.md` — misiones `M1`–`M10`.
- `docs/testing/TEST_MATRIX.md` — matriz por módulo.
- `docs/roadmap/PHASES_AND_ACCEPTANCE.md` — fases y criterios.
- `docs/operations/LOCAL_DEVELOPMENT.md` — entorno local.
- `docs/architecture/FRONTEND_CONTRACT.md` — contrato del cliente.
- `docs/design/DESIGN_SYSTEM.md` — autoridad visual.

## 6. Regla de actualización

- Toda actualización de este documento debe indicar fecha, SHA de `main` y evidencia reproducible.
- `SPECIFIED` no es `IMPLEMENTED`; `IMPLEMENTED` no es `VERIFIED`; `VERIFIED` no es `APPROVED_FOR_RELEASE`.
- Un CI verde de una rama no se hereda tras un rebase.
- Los documentos históricos (`50`, `59`, `60`, `62`, `66`, `67`, `68`, `69`, `70`, `72`, `74`, `76`) son `CONTEXTO`; no sustituyen este estado.
