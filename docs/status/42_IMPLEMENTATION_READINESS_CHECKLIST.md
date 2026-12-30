# 42 — Lista maestra de preparación para implementación

> **Estado de las casillas — HISTORICAL_SNAPSHOT.** Los criterios y gates de esta checklist siguen siendo referencia de aceptación, pero las marcas, ramas, PR, bloqueos y estados operativos de las secciones siguientes corresponden a cortes anteriores (principalmente 2026-12-03). No interpretar las casillas como estado actual de `main`. La fuente de estado actual es [CURRENT_STATUS](CURRENT_STATUS.md); las reglas de precedencia, en `docs/DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md`. Actualizar las marcas solo con evidencia reproducible sobre un SHA actual.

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
- [~] F0-002 Proyección isométrica 2.5D 2:1 y dirección artística ligera (VIS-002, docs 24 y 27); especificada y aprobada, migración de escenas/render pendiente.
- [>] F0-003 Repositorio privado independiente creado y licencia provisional de derechos reservados; licencia final de distribución y revisión legal pendientes (doc 54 §7).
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

- [>] F1-001 Repositorio privado independiente creado/verificado; la licencia actual reserva derechos, pero la licencia final de distribución sigue pendiente.
- [!] F1-002 CI pendiente: no existe workflow activo; plantilla preparada, falta permiso Workflows/creación manual y checks verdes (doc 54).
- [~] F1-003 Entornos local, preview, staging y producción especificados; todavía no desplegados/configurados.
- [ ] F1-004 Portal público y login/registro.
- [>] F1-005 API Fastify skeleton con GET /health; dominio productivo y endpoints de juego no implementados.
- [>] F1-006 PostgreSQL declarado en Compose; API no conectada, migraciones/backups/restore pendientes y Compose NOT TESTED.
- [~] F1-007 Diseño de telemetría/Dashboard especificado; observabilidad operativa no implementada.
- [~] F1-008 Estados de carga/error/reconexión especificados en doc 39; implementación pendiente.
- [!] F1-009 Cloudflare Worker Preview no configurada; sin URL ni prueba de dos pushes (doc 40/54).
- [~] F1-010 Threat model y requisitos documentados; auth/sesiones/MFA/RBAC/CORS productivos pendientes.

## F2 — vertical slice jugable

- [>] F2-001 Distrito 2D ligero y chunks. Un distrito generado por territorio, sin chunks ni interiores (doc 46).
- [>] F2-002 Movimiento, colisión y puertas. Movimiento y colisión probados; interiores pendientes.
- [ ] F2-003 Fachadas compartidas y unidades privadas instanciadas.
- [ ] F2-004 20–30 NPC visibles en benchmark con stress test documentado.
- [>] F2-005 Teléfono, tutorial y ayuda. Teléfono y tutorial de cinco pasos; manuales por app pendientes.
- [>] F2-006 Personaje y persistencia local. Sin cuenta ni servidor autoritativo: el cliente es la autoridad en el prototipo.
- [ ] F2-007 Desconexión/reconexión sin duplicar acciones.
- [ ] F2-008 Rendimiento validado en Android objetivo y navegador.

## F3–F10 — expansión sistémica

- [>] F3 Economía CUP, ledger, empleo y necesidades. Ledger, nómina, energía y descanso con 11 pruebas PASS; sin mercado, impuestos ni conciliación externa (doc 46).
- [ ] F4 Vivienda, ahorro, bancos y compras.
- [ ] F5 Revolico, Mercado Estatal, inventarios, escrow y cadena de suministro.
- [ ] F6 Transporte, bodega, correos/remesas y electricidad.
- [ ] F7 Misiones, eventos, feed, amistades, grupos, chat y dominó.
- [ ] F8 Fiestas, encuestas, elecciones y ranking provincial.
- [ ] F9 Préstamos, intereses de ahorro y crédito empresarial tras simulación.
- [ ] F10 NEM, radio comercial, donaciones y publicidad real tras gates legales/comerciales.

## Regla de revisión

Una tarea VERIFIED exige: código localizado, versión exacta, pruebas relevantes PASS, evidencia enlazada, regresiones comprobadas, privacidad/licencia validada y aceptación funcional. La revisión diaria actualiza el estado y registra por qué una tarea avanzó, retrocedió o sigue bloqueada.


## Addendum NC-067 a NC-073 — nueva línea base de implementación

Los ítems históricos de selección de motor que comparaban Godot/Phaser/Defold quedan supersedidos por NC-068: Phaser 4 + TypeScript es la selección de producción para el cliente web. El benchmark en Android/navegador es una puerta de aceptación. F0 diseño documental no significa que backend, seguridad o release estén completados.

### Gate de entrada del repositorio de producción
- [x] Repositorio privado independiente Lean031110/NEMESIS_Cuba creado y visibilidad/permisos verificados (snapshot 2026-12-03).
- [x] Corpus documental y marca migrados; auditoría de migración y READMEs recuperados en PR #1 (docs 53/54).
- [~] LICENSE reserva derechos y THIRD_PARTY_NOTICES existe; revisar licencias de cada dependencia/asset y decidir licencia final de distribución.
- [!] Proteger main con reglas de PR y checks CI reales; no hay evidencia de ruleset activa.
- [x] NEMESIS_MCA se conserva como origen histórico/prototipo; el código de producción se trabaja en NEMESIS_Cuba.

### Fase A — plataforma difícil primero
- [!] CI GitHub Actions pendiente de activación; la plantilla Fase A no incluye todavía integración DB/migraciones, que se añadirán cuando existan (doc 54).
- [>] Monorepo inicial creado en PR #1; sigue Draft y requiere CI/lockfile/Compose antes de aceptar Fase A.
- [>] Node 22 + Fastify + TypeScript + PostgreSQL declarados; DB aún no conectada ni migraciones/backups operativos.
- [ ] Auth, sesiones, RBAC/MFA admin, auditoría, correlation IDs y telemetría saneada.
- [ ] Ledger autoritativo CUP/NEM/CUP-R con idempotencia de retorno, restricciones, concurrencia, reversos y reconciliación.
- [ ] Scheduler durable, outbox/inbox y recuperación después de reinicio.
- [ ] API/WebSocket y sincronización snapshot/delta/reconexión con fallback HTTP.
- [ ] Modelo de pruebas por requisito y evidencia enlazada.

### Fase B — mundo cliente/servidor
- [ ] React/Vite/PWA shell y carga diferida de Phaser 4.
- [ ] Un distrito compacto, movimiento autoritativo, fachadas compartidas e interiores privados.
- [ ] NPC cercanos y simulación agregada por eventos; perfiles de rendimiento.
- [ ] Pruebas en navegador móvil y Android modesto; benchmark medido.
- [ ] Screenshots/visual regression para las vistas del documento 47.

### Preview y CI
- [ ] GitHub Actions ejecuta checks PR y guarda resultados/evidencia.
- [!] Autorizar Cloudflare GitHub App solo para este repo cuando se configure la preview (todavía sin conexión).
- [!] Worker Preview pendiente: la arquitectura está documentada, pero no hay Worker, URL ni runs verificados.
- [ ] Previews usan datos sintéticos; main no se vincula a producción hasta aprobación explícita.
- [ ] Backend de staging aislado; sin NEM real ni pagos.

### Calidad por funcionalidad
- [ ] 100% de criterios de aceptación con prueba trazable (positivo, negativo y borde).
- [ ] ≥85% statement coverage general objetivo.
- [ ] ≥95% statement/branch coverage objetivo en economía, identidad/permisos, scheduler y propiedad.
- [ ] Property/fuzz, integración PostgreSQL, E2E, seguridad, carga/soak, desconexión y restauración.
- [ ] Prueba física Android y revisión accesibilidad/visual antes de aceptar cada etapa.
- [ ] Nunca cambiar NOT TESTED/BLOCKED por PASS sin evidencia.

Nota: la cobertura de código no puede probar ausencia de errores. Para detalles y prompt operativo, ver documentos 48–49.

## Snapshot de aceptación de Fase A (auditoría 2026-12-03)

Este snapshot se limita al repositorio privado de producción y a PR #1; el estado en GitHub debe reconsultarse antes de cada cambio.

- [>] F1-A-001 Corrección de campos opcionales y tres pruebas nuevas: implementada en la rama, aún NOT VERIFIED porque no se pudo ejecutar Vitest tras el cambio.
- [!] F1-A-002 Lockfile npm real + `npm ci`: bloqueado; no inventar el archivo.
- [!] F1-A-003 Ejecutar format/lint/typecheck/test/build con Node 22/npm 10: pendiente.
- [!] F1-A-004 Probar Docker Compose/PostgreSQL/API health y reset: pendiente.
- [!] F1-A-005 Crear workflow GitHub Actions y obtener checks verdes del HEAD actual: bloqueado por permiso Workflows; plantilla en docs/operations/CI_SETUP.md.
- [!] F1-A-006 Verificar branch protection de main con PR obligatoria y checks: pendiente.
- [!] F1-A-007 Cloudflare Worker Preview con dos pushes y URL comprobada: no configurada.

La evidencia y los comandos requeridos están en `docs/implementation/54_PHASE_A_OWNER_AUDIT_2026-12-03.md`. Ninguno de los ítems anteriores permite fusionar automáticamente la PR. La revisión del titular mantiene la PR en Draft hasta cierre de los gates.
