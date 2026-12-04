# 42 — Lista maestra de preparación para implementación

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
- [!] F0-003 Licencia compatible y repositorio independiente del juego antes de crear código productivo.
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

- [ ] F1-001 Repositorio independiente creado con licencia elegida.
- [ ] F1-002 CI de lint, typecheck, unit, contract, integration y build.
- [ ] F1-003 Entornos local, staging y production separados.
- [ ] F1-004 Portal público y login/registro.
- [ ] F1-005 Backend modular y API versionada.
- [ ] F1-006 PostgreSQL, migraciones, backups y restore demostrado.
- [ ] F1-007 Logs, métricas, trazas, alertas y Dashboard mínimo.
- [ ] F1-008 Loading/error screens y protocolo de reconexión.
- [ ] F1-009 Prueba GitHub PR → preview URL → nueva actualización.
- [ ] F1-010 Seguridad de secretos, CORS, sesiones, MFA admin y RBAC.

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
- [ ] Crear repositorio privado independiente Lean031110/NEMESIS_CUBA; verificar visibilidad y permisos.
- [ ] Copiar documentos canónicos 01–50, fuentes, marca y licencias; comparar hashes/contenido.
- [ ] Declarar propiedad reservada y registrar licencias de dependencias/assets; no publicar LICENSE abierta por defecto.
- [ ] Proteger main, ramas feature, PR obligatoria y checks CI.
- [ ] Mantener NEMESIS_MCA como archivo de diseño/prototipo; no escribir backend en el repo padre.

### Fase A — plataforma difícil primero
- [ ] CI GitHub Actions con format/lint, typecheck, unit, contract, migration/integration y build.
- [ ] Monorepo inicial: apps/web, apps/admin, services/api, services/worker, packages/domain, packages/contracts, db/migrations, tests, docs y assets.
- [ ] Node.js LTS + Fastify + TypeScript + PostgreSQL; transacciones, migraciones y backups.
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
- [ ] Propietario autoriza Cloudflare GitHub App para el repositorio privado.
- [ ] Cloudflare Workers Builds + Worker Previews genera URL aislada por PR/branch y un segundo commit actualiza la misma preview.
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

## Addendum NC-082 a NC-090 — economía nacional y fundación headless

La nueva economía nacional (doc 56) y el prompt de fundación (doc 57) amplían el checklist existente sin cambiar sus estados por inferencia documental. Las filas históricas F0–F10 se conservan como registro; no se marcan IMPLEMENTED/VERIFIED por añadir especificaciones.

Agregar al seguimiento del programa estos gates pendientes:
- [ ] Auditoría de integración de PR #1 plataforma, PR #2 assets y PR #4 laboratorio económico; verificar código real, dependencias, CI y conflictos antes de integrarlos.
- [ ] Runtime headless: clock, scheduler durable, event queue, outbox/inbox, RNG versionado, checkpoints, replay y recuperación.
- [ ] Identidad, permisos, auditoría y ledger CUP/NEM/CUP-R; liquidez CUP flexible sin patrón oro ni bóveda física limitante, con contrapartidas verificables.
- [ ] Catálogo de productos, snapshot de inventario inicial finito/idempotente, lotes, almacenes y conservación.
- [ ] Fábricas inicialmente estatales, recetas, insumos, personal, energía, mantenimiento, producción y stock conciliado.
- [ ] Contratos de alquiler/concesión/cooperativa/adquisición; derechos y activos sin duplicación.
- [ ] Hogares NPC agregados, presupuesto/consumo, empleo, cualificaciones, salarios y perfiles socioeconómicos dinámicos.
- [ ] Mercados por canal, motor de precios por oferta/demanda, Revolico, Mercado Estatal y mercados mayoristas.
- [ ] Logística de carga, rutas, transporte, almacenamiento, energía y nodos regionales/portuarios.
- [ ] Comercio exterior abstracto: contratos, importación/exportación, stock y cuentas de divisas conciliadas.
- [ ] NPC locales/ciudad/nacionales y controladores deterministas del Estado sin autoridad LLM de dominio.
- [ ] Motores headless de mundo, movimiento, vivienda, necesidades, educación/habilidades, misiones, eventos, social y administración.
- [ ] APIs HTTP/WebSocket, snapshots/deltas, reconexión y flujo jugador→empleo→nómina→compra→producción→venta→impuestos sin UI.
- [ ] Campañas multisemilla 90 días/1/3/5 años, carga/soak/caos, restore y benchmarks documentados.

La UI completa (portal, HUD, teléfono, apps y Dashboard) permanece como gate posterior a los motores y APIs. Se permiten CLI, harness y pantallas técnicas mínimas para validar. Ver docs 48, 56 y 57.

El registro de cobertura del laboratorio 54 contiene discrepancia (93,33 % vs 93,48 %); permanece pendiente de reejecución y reconciliación. No confundir la cantidad de tests reportada con validación de la economía nacional completa.
