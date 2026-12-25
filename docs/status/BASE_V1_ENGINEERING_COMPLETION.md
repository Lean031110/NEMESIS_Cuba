<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:1f37f59b6418d7edf5cd20b581fb46677e43f23310a0c49f71622493113e59f8 -->

# Base v1 de ingeniería · PARTIAL

25 de diciembre de 2026 · [tarea 473eee0e-48ac-4ac5-a9b4-2e693dc261b0](https://app.coderabbit.ai/code/tasks/473eee0e-48ac-4ac5-a9b4-2e693dc261b0) · Lean031110/NEMESIS_Cuba

## Alcance comprobado

Base exacta y último main verificado: 387e84aca6fff6a4f9b6764265e5f3fe072abcf5 (#123), protegida. [PR #139](https://github.com/Lean031110/NEMESIS_Cuba/pull/139) de integration/base-ready-v1 contra main. Los cuatro commits hasta cb3e8e3 reconstruyen el árbol 90ccb0444616f21195d21032b3af32f7296ddfec del parche original. Las revisiones posteriores añaden controles de sesión y carga en Misiones, selección de proveedor y recuperación concurrente de ventanas. Cero merges, cierres, archivados y eliminaciones remotas. [Matriz de ramas y dependencias](../audit/BRANCH_RECONCILIATION_MASTER.md). Los checks de las ramas de origen no validan esta composición.

| Área | Estado y límite |
|---|---|
| API y servidor | VERIFIED local: Node/Fastify, health y readiness, sesión, administración, portal y arranque con PostgreSQL. No se certifica disponibilidad remota. |
| Persistencia | VERIFIED local: base canónica hasta 0032; en la rama 0033/0034 aditivas. Migración y reconciliación 17/18. |
| Simulación | IMPLEMENTED: rescate adaptado #131 d075d85. Cursor, aviso y ciclos cruzados en la misma transacción. Un ciclo dead no revive; alertar y conciliar manualmente. Identidades en conflicto siguen abortando. Relevo sin sintetizar huecos históricos; logística separa tick programado de ejecución. La prueba del relevo reproduce un cursor legado, no una actualización de producción. |
| Juego y economía | VERIFIED en laboratorios: personaje, necesidades, inventario, misiones/recompensas, pagos, ledger, comercio, producción y empleo existentes. PARTIAL: ciclo social completo, vivienda y cobertura de cada servicio extremo a extremo. |
| IA/NPC | IMPLEMENTED: rutinas persistentes y [diálogo central](../architecture/GAME_AI_ARCHITECTURE.md) local/simulado. NOT_IMPLEMENTED: conversación en UI, modelos externos, coordinación de cuotas entre réplicas, planificación social nacional. |
| Mundo | PARTIAL: fe82ab1 adapta #134 y #135 con recuperación de los dos parches y sin reaplicar #132. React conserva Phaser, API autoriza posición, PostgreSQL guarda zona. [Zonas](../geography/PLAYER_ZONES.md). Piloto EXPERIMENTAL: exige NODE_ENV=test o development explícito y MOVEMENT_ALLOW_TEST_ONLY=true. Sin producción verificada la API de movimiento deniega acceso. |
| Territorio y recursos | EXPERIMENTAL: 12 sectores de decoración, geometría base local. Referencias no habilitan viajes. GEO-001=PENDING_SOURCE_VALIDATION. Sin arte pendiente ni pack legado. NOT_IMPLEMENTED: ciudades en streaming, viajes intermunicipales y mapas reales jugables. |
| Seguridad y conectividad | PARTIAL: suites de identidad, permisos, notificaciones y administración; faltan comprobación conjunta de dos jugadores, WebSocket tras corte, reconexión y datos económicos obsoletos en navegador. |
| Despliegue | BLOCKED: sin evidencia remota de V1. Los permisos de la integración devuelven 403 al listar metadatos de secretos. En Settings → Environments → staging comprobar CLOUDFLARE_API_TOKEN, cuenta, STAGING_BASE_URL y E2E_USERNAME/E2E_PASSWORD sintéticos. Aislar Neon, migrar y verificar API/Render, Worker, cookies, WebSocket, SHA y smoke antes de anunciar disponibilidad. |

## Validaciones históricas de la entrega inicial (no certifican #139)

898 es el total de npm test. La suma 943 mezcla 620 pruebas ya incluidas (444 web + 155 API + 21 worker) y 323 comprobaciones externas (101 geografía + 16 NPC + 18 identidad + 65 juego + 26 notificaciones + 18 portal + 65 administración + 10 borde + 4 diseño). No sumar ambos totales ni contar repeticiones por versión PostgreSQL como casos únicos.

Ubuntu 26.04.1, Node 24.21.0, npm 11.19.0. Instalación npm ci. Build incremental por entregas (monorepo antes del diálogo y API tras añadirlo), formato frente a origin/main, ESLint, TypeScript, diseño y sus 4 pruebas, escaneo del código y npm test 898/898 (444 web, 155 API, 21 worker). Geografía 101/101 y generación de sectores. Worker 21/21 en el primer lote. P1 23/23 por versión (17 antes de zonas, 18 con zonas); P2 38/38 por versión. Ledger 17, economía nacional 28 y núcleo económico 46 en cada versión PostgreSQL 17.12 y 18.7. En 17: NPC 16, identidad 18, juego 65, notificaciones 26, portal 18 y administración 65. Worker de borde 10. Comandos: scripts test:pg-p1, test:pg-p2, test:migrations, test:ledger, test:economy-world, test:economy-core, test:npc, test:auth, test:game, test:notifications, test:portal, test:admin y test:edge.

Preview Chromium con fixtures de laboratorio: registro y correo local, sesión, creación, seis NPC, Inicio/Mundo, 360×640, 390×844, 844×390, 768×1024, 1280×720 y 1366×768 conservando el canvas. Entrada a consultorio, recarga y reapertura de Mundo, vuelta a barrio. No se afirma cobertura de toda la suite Playwright, hardware Android ni rendimiento físico.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:e5568f76a2d3358b332dc17845c46ebd6e288c163adfb21aa7a575370f4d0f9e -->

## Consistencia de llegada P2

Con PostgreSQL 17.12, dos lecturas simultáneas llegaron a devolver una ruta finalizada con versión 2 cuando la posición confirmada tenía versión 3. La regresión de tools/p2-movement/run.mjs intercala una segunda conexión después de leer el jugador: falló antes del arreglo y pasó después (39/39). PlayerStateStore lee el estado y su ruta activa o reciente en una sola sentencia. Si el reloj indica llegada, vuelve a verificar bajo bloqueo en el orden jugador → ruta. Las lecturas durante el trayecto no consumen secuencia ni generan eventos. Reproducir con npm run build y npm run test:pg-p2 sobre cada versión de PostgreSQL.

## Orden para continuar

<!-- /coderabbit-ai-generated:v1 -->

1. Verificar los [checks de #139](https://github.com/Lean031110/NEMESIS_Cuba/pull/139/checks) sobre una sola revisión. No volver a aplicar el parche. Ejecutar con Node 22 y el lockfile de esa revisión. El laboratorio P1 incluye cuatro workers con 48 relevos y un día de recuperación, además del historial discontinuo y los ciclos agotados.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:ec2b2dc7a6bf9b09688c986793d52e624e433a7e8ec981ab402ff31474ddf500 -->

2. Validar [#139](https://github.com/Lean031110/NEMESIS_Cuba/pull/139/checks) por SHA. En el [E2E de 06eec27](https://github.com/Lean031110/NEMESIS_Cuba/actions/runs/51827055610), la traza de 360×640 registró dos GET de Misiones al abrir la aplicación. Tras el 503, el 200 llegó 2 ms después y ocultó la alerta. MissionsApp comparte la promesa mientras está pendiente para la misma API, invalida lecturas anteriores y vuelve a consultar al reabrir. La regresión con StrictMode exige una petición y la alerta. El E2E mantiene el rechazo, reintento, pago y comprobación de un solo asiento. El laboratorio de juego prueba también ocho diálogos concurrentes con el perfil persistido y exige que la respuesta solo contenga texto. Conservar [Android físico](../geography/ANDROID_PHYSICAL_QA.md) como prueba independiente.

<!-- /coderabbit-ai-generated:v1 -->
3. Decidir UX #138, conectar diálogo en UI, aprobar arte y procedencia, construir zonas con red y portales validados. Validar transferencias en servidor antes de habilitar viajes.
4. Tras revisión y merge autorizado, comparar cada rama con main, conservar referencias y solo entonces tramitar cierres. El inventario de referencias no equivale a una revisión semántica completa de cada implementación.

<!-- /coderabbit-ai-generated:v1 -->
