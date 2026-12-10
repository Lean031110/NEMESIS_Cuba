# 42 — Lista maestra de preparación para implementación

> **Aviso de estado (2026-12-10):** las secciones F0–F10 y el addendum NC-067 son **CONTEXTO HISTÓRICO** (2026-12-02/03) y se conservan para trazabilidad. Varias filas se anotan con el estado 2026-12-10; ante cualquier duda, prevalece §0 y `CURRENT_STATUS.md`.

## 0. Snapshot de aceptación — 2026-12-10

**Base:** `main` @ `71e9eaeb981a7027ad5f6744954c4d604479e075`. **Evidencia:** `../audit/TEST_EVIDENCE_2026-12-10.md`.

| Área | Estado | Evidencia / límite |
|---|---|---|
| Repositorio y CI | VERIFIED | Público, `main` sin protección; CI 5/5 workflows en success |
| Monorepo, build, tipos, lint y formato | VERIFIED | `npm ci`, `build`, `typecheck`, `lint`, `format:check`, `design:check` |
| Identidad, sesiones y administración | VERIFIED | `test:auth` 16/16; `ADMIN_TOKEN` deny-by-default |
| Movimiento autoritativo | VERIFIED | `test:pg-p2` 18/18 |
| Ledger y contabilidad | VERIFIED | `test:ledger` 17/17; doble partida, idempotencia y concurrencia |
| Economía CUP/NEM/CADECA, mercados y tesorería | VERIFIED (núcleo) | `test:economy-core` 46/46; empresas/nómina pendientes |
| Juego, NPC, misiones, eventos, social, chat y políticas | VERIFIED | `test:game` 59/59 |
| Migraciones y bootstrap | VERIFIED | `test:migrations` 0016 → 0017 |
| E2E y demo | VERIFIED | 3 viewports; demo con reinicio y diario cuadrado |
| Mundo nacional, metabolismo y frontend completo | PARCIAL | Zona de prueba, tick pendiente y shell mínimo; #39/#44 en ramas |
| Producción, pagos, NEM real y casino | BLOCKED / DISABLED | Sin hosting duradero ni habilitación comercial |
| Gobierno de GitHub | BLOCKED | `main` sin protección y Actions sin pinning (AUD-002) |
| Assets visuales | PROTEGIDO | Rama `art/visual-foundation-pack-2026-12-04`, Fase V |

Este checklist controla evidencia. No se marca “implementado” porque exista un documento, una idea o un commit que no se haya probado.

## Estados permitidos

- [ ] NOT_STARTED — no trabajado.
- [~] SPECIFIED — documentación suficientemente descrita; no hay implementación.
- [>] IN_PROGRESS — implementación en curso con rama/PR identificable.
- [x] VERIFIED — comportamiento ejecutable probado con evidencia y aceptación revisada.
- [!] BLOCKED — existe bloqueo explícito.
- [-] DEFERRED — fuera de fase; conservar contrato/diseño.
- [R] REOPENED — prueba o cambio posterior invalida la aprobación anterior.

Cada fila registra ID, alcance, evidencia, commit/build/test, fecha, revisor y riesgo. Solo el revisor diario puede promover SPECIFIED/IN_PROGRESS a VERIFIED cuando haya pruebas que reproduzcan el comportamiento. Un texto actualizado nunca demuestra que el software funcione.

## F0 — diseño, licencias y evidencia

- [~] F0-001 Visión, pilares y alcance nacional (docs 01, 05, 28).
- [~] F0-002 Cámara 2D oblicua 3/4 y dirección artística ligera (docs 24, 27).
- [>] F0-003 Repositorio independiente creado (hoy público); licencia provisional de derechos reservados; licencia final de distribución y revisión legal pendientes (doc 54 §7 / AUD-001).
- [~] F0-004 Contratos y límites de módulos, monolito modular y autoridad de servidor (docs 03, 08, 32).
- [~] F0-005 CUP/NEM/CUP-R y reglas sin pay-to-win (docs 25, 41).
- [~] F0-006 Banca, ahorro, préstamos y Tesorería (docs 04, 37).
- [~] F0-007 Vivienda compartida, energía y descanso (doc 30).
- [~] F0-008 Revolico, Mercado Estatal, impuestos y cadena de suministro (docs 31, 25).
- [~] F0-009 Social, perfiles, feed, amistad, grupos, salas, regalos y fiestas (doc 36).
- [~] F0-010 Misiones, eventos, encuestas, elecciones y ranking provincial (docs 29, 36).
- [~] F0-011 Radio, música, assets y licencias (docs 21, 38).
- [~] F0-012 Loading, error, reconnect y offline fallback (doc 39).
- [~] F0-013 Dashboard, soporte, telemetría, moderación y auditoría (doc 33).
- [~] F0-014 Monetización sostenible y no P2W (doc 41).
- [~] F0-015 Tutorial, manuales y ayuda por sistema (doc 34).
- [~] F0-016 Staging/CI/CD y separación de entornos (doc 40).
- [~] F0-017 Revisión legal actualizada de datos, pagos, chat, música y distribución (docs 10, 38, SOURCES).
- [~] F0-018 Threat model, privacidad y moderación revisados independientemente (docs 06, 11, 19, 33).
- [~] F0-019 Modelo de datos y contratos por módulo (doc 12 y contratos por crear).
- [~] F0-020 Simulador económico y presupuestos/fuentes/sumideros.
- [!] F0-021 Parámetros de equilibrio: salarios, precios, impuestos, remesa, ahorro y crédito.
- [!] F0-022 Benchmark de aceptación Phaser 4 en Android modesto y navegador móvil; no reimplementar el juego en otros motores.
- [!] F0-023 Coste de hosting y objetivo de concurrencia.
- [!] F0-024 Inventario municipal, barrios y establecimientos con fuente/licencia.
- [!] F0-025 Edad mínima, política de menores y clasificación por canal.

- [~] F0-026 Registro de parámetros y gates para valores no aprobados (doc 44).
- [~] F0-027 Contrato estándar de módulos e integración (doc 45).

## F1 — plataforma de ingeniería

- [>] F1-001 Repositorio independiente creado/verificado (hoy público); la licencia actual reserva derechos, pero la licencia final de distribución sigue pendiente.
- [x] F1-002 CI activo y verde a 2026-12-10; workflows en `.github/workflows/` y checks en PR/main.
- [~] F1-003 Entornos local, preview, staging y producción especificados; todavía no desplegados/configurados.
- [~] F1-004 API de registro/login y sesiones verificada; portal público visual pendiente (#44).
- [x] F1-005 API Fastify modular con dominio, economía, juego, social, chat y administración; ver `test:pg-p1`/`test:game`.
- [x] F1-006 PostgreSQL conectado; migraciones 0001–0017 y Compose verificados en CI. Backups/restore de producción pendientes.
- [~] F1-007 Diseño de telemetría/Dashboard especificado; observabilidad operativa no implementada.
- [~] F1-008 Estados de carga/error/reconexión especificados en doc 39; implementación pendiente.
- [!] F1-009 Cloudflare documentado con evidencia histórica; no revalidado en la auditoría 2026-12-10.
- [~] F1-010 Auth/sesiones, CSRF y CORS implementados; MFA/RBAC avanzado y threat model de producción pendientes.

## F2 — vertical slice jugable

- [~] F2-001 Zona de prueba 2D; sin mapa nacional, chunks ni interiores completos.
- [x] F2-002 Movimiento autoritativo y colisión verificados; interiores y puertas completas pendientes.
- [ ] F2-003 Fachadas compartidas y unidades privadas instanciadas.
- [ ] F2-004 20–30 NPC visibles en benchmark con stress test documentado.
- [ ] F2-005 Teléfono, tutorial y ayuda completos no están en `main`; el teléfono está en #39.
- [x] F2-006 Identidad, personaje y movimiento con autoridad de servidor; el prototipo local del doc 46 es histórico.
- [~] F2-007 Recarga y persistencia E2E verificadas; idempotencia de acciones cubierta en API; reconexión multi-instancia pendiente.
- [ ] F2-008 Rendimiento validado en Android objetivo y navegador.

## F3–F10 — expansión sistémica

- [x] F3 Economía CUP, ledger, mercados, impuestos y tesorería verificados; empleo/nómina y conciliación externa pendientes.
- [~] F4 Vivienda lógica y compras implementadas; ahorro, banca comercial y préstamos pendientes o desactivados.
- [~] F5 Mercado Estatal, Revolico, inventarios y escrow implementados; cadena de suministro completa pendiente.
- [ ] F6 Transporte, bodega, correos/remesas y electricidad no implementados.
- [~] F7 Misiones, eventos, amistades y chat implementados; feed, grupos y dominó pendientes.
- [ ] F8 Fiestas, encuestas, elecciones y ranking provincial no implementados.
- [ ] F9 Préstamos, intereses de ahorro y crédito empresarial desactivados por gates.
- [ ] F10 NEM real, radio comercial, donaciones y publicidad deshabilitados por gates.

## Regla de revisión

Una tarea VERIFIED exige: código localizado, versión exacta, pruebas relevantes PASS, evidencia enlazada, regresiones comprobadas, privacidad/licencia validada y aceptación funcional. La revisión diaria actualiza el estado y registra por qué una tarea avanzó, retrocedió o sigue bloqueada.


## Addendum NC-067 a NC-073 — nueva línea base de implementación

Los ítems históricos de selección de motor que comparaban Godot/Phaser/Defold quedan supersedidos por NC-068: Phaser 4 + TypeScript es la selección de producción para el cliente web. El benchmark en Android/navegador es una puerta de aceptación. F0 diseño documental no significa que backend, seguridad o release estén completados.

### Gate de entrada del repositorio de producción
- [x] (histórico 2026-12-03) Repositorio independiente creado. A 2026-12-10 es público y permite forks; visibilidad/licencia pendientes (AUD-001).
- [x] Corpus documental y marca migrados; auditoría de migración y READMEs recuperados en PR #1 (docs 53/54).
- [~] LICENSE reserva derechos y THIRD_PARTY_NOTICES existe; revisar licencias de cada dependencia/asset y decidir licencia final de distribución.
- [!] Proteger main con reglas de PR y checks CI reales: sigue pendiente a 2026-12-10 (AUD-002).
- [x] NEMESIS_MCA se conserva como origen histórico/prototipo; el código de producción se trabaja en NEMESIS_Cuba.

### Fase A — plataforma difícil primero
- [x] CI GitHub Actions activo y verde a 2026-12-10; la plantilla histórica quedó superada por los workflows de `.github/workflows/`.
- [x] Monorepo integrado en `main`; PR #1 es histórico y su contenido entró por squash en #23/#25/#27.
- [x] Node 22 + Fastify + TypeScript + PostgreSQL conectados; migraciones 0001–0017 y Compose verificados en CI. Backups/restore de producción pendientes.
- [x] Auth, sesiones, administración deny-by-default y auditoría implementadas; MFA/RBAC avanzado y telemetría de producción pendientes.
- [x] Ledger autoritativo CUP/NEM/CUP-R con idempotencia, concurrencia, reversos y reconciliación; ver `test:ledger`.
- [x] Scheduler durable, outbox/inbox y recuperación tras reinicio; ver `test:pg-p1` y demo.
- [x] API/WebSocket y sincronización con reconexión/fallback; chat y movimiento verificados.
- [x] Modelo de pruebas por módulo y evidencia enlazada; ver `docs/testing/TEST_MATRIX.md` y `docs/audit/TEST_EVIDENCE_2026-12-10.md`.

### Fase B — mundo cliente/servidor
- [~] Shell React/Vite y Phaser 4 en `apps/web`; PWA, portal y teléfono completos están en ramas activas (#39/#44).
- [~] Movimiento autoritativo verificado; zona de prueba sin mapa nacional, fachadas compartidas ni interiores completos.
- [~] NPC determinista persistido; percepción automática, rutinas y simulación agregada pendientes.
- [~] E2E en 3 viewports; benchmark en Android modesto pendiente.
- [~] Capturas E2E disponibles; regresión visual automatizada pendiente.

### Preview y CI
- [x] GitHub Actions ejecuta checks en PR y `main`, y publica artefactos E2E.
- [!] Cloudflare está documentado; esta auditoría no revalidó la integración ni el Worker.
- [~] Worker documentado con evidencia histórica; el backend sigue sin hosting duradero.
- [~] Previews no verificadas en esta auditoría; `main` no se vincula a producción.
- [!] Backend de staging aislado pendiente; sin NEM real ni pagos.

### Calidad por funcionalidad
- [ ] 100% de criterios de aceptación con prueba trazable (positivo, negativo y borde).
- [ ] ≥85% statement coverage general objetivo.
- [ ] ≥95% statement/branch coverage objetivo en economía, identidad/permisos, scheduler y propiedad.
- [ ] Property/fuzz, integración PostgreSQL, E2E, seguridad, carga/soak, desconexión y restauración.
- [ ] Prueba física Android y revisión accesibilidad/visual antes de aceptar cada etapa.
- [ ] Nunca cambiar NOT TESTED/BLOCKED por PASS sin evidencia.

Nota: la cobertura de código no puede probar ausencia de errores. Para detalles y prompt operativo, ver documentos 48–49.

## Snapshot histórico de aceptación de Fase A (auditoría 2026-12-03)

Este snapshot histórico se limita al repositorio de producción (hoy público) y a PR #1; el estado en GitHub debe reconsultarse antes de cada cambio.

- [>] F1-A-001 Corrección de campos opcionales y tres pruebas nuevas: implementada en la rama, aún NOT VERIFIED porque no se pudo ejecutar Vitest tras el cambio.
- [!] F1-A-002 Lockfile npm real + `npm ci`: bloqueado; no inventar el archivo.
- [!] F1-A-003 Ejecutar format/lint/typecheck/test/build con Node 22/npm 10: pendiente.
- [!] F1-A-004 Probar Docker Compose/PostgreSQL/API health y reset: pendiente.
- [!] F1-A-005 Crear workflow GitHub Actions y obtener checks verdes del HEAD actual: bloqueado por permiso Workflows; plantilla en docs/operations/CI_SETUP.md.
- [!] F1-A-006 Verificar branch protection de main con PR obligatoria y checks: pendiente.
- [!] F1-A-007 Cloudflare Worker Preview con dos pushes y URL comprobada: no configurada.

La evidencia y los comandos requeridos están en `docs/implementation/54_PHASE_A_OWNER_AUDIT_2026-12-03.md`. Ninguno de los ítems anteriores permite fusionar automáticamente la PR. La revisión del titular mantiene la PR en Draft hasta cierre de los gates.
