<!-- coderabbit-ai-generated:v1 -->

# Base v1 de ingeniería · PARTIAL

25 de diciembre de 2026 · [tarea 473eee0e-48ac-4ac5-a9b4-2e693dc261b0](https://app.coderabbit.ai/code/tasks/473eee0e-48ac-4ac5-a9b4-2e693dc261b0) · Lean031110/NEMESIS_Cuba

## Alcance comprobado

Base exacta y último main verificado: 387e84aca6fff6a4f9b6764265e5f3fe072abcf5 (#123), protegida. Rama local integration/base-ready-v1. Código final ab79700157d46beb8ea139830cc5fa0db064d81b, después solo documentación. No publicado. Cero merges, cierres, archivados y eliminaciones remotas. [Matriz de ramas y dependencias](../audit/BRANCH_RECONCILIATION_MASTER.md). Los checks de las ramas de origen no validan esta composición.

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
| Despliegue | BLOCKED: publicación diferida por recuperación. Sin CI del SHA nuevo ni despliegue. Verificar Environment staging, CLOUDFLARE_API_TOKEN, cuenta, SHA y smoke tras autorización. Ninguna base externa modificada. |

## Validaciones locales

Ubuntu 26.04.1, Node 24.21.0, npm 11.19.0. Instalación npm ci. Build incremental por entregas (monorepo antes del diálogo y API tras añadirlo), formato frente a origin/main, ESLint, TypeScript, diseño y sus 4 pruebas, escaneo del código y npm test 898/898 (444 web, 155 API, 21 worker). Geografía 101/101 y generación de sectores. Worker 21/21 en el primer lote. P1 23/23 por versión (17 antes de zonas, 18 con zonas); P2 38/38 por versión. Ledger 17, economía nacional 28 y núcleo económico 46 en cada versión PostgreSQL 17.12 y 18.7. En 17: NPC 16, identidad 18, juego 65, notificaciones 26, portal 18 y administración 65. Worker de borde 10. Comandos: scripts test:pg-p1, test:pg-p2, test:migrations, test:ledger, test:economy-world, test:economy-core, test:npc, test:auth, test:game, test:notifications, test:portal, test:admin y test:edge.

Preview Chromium con fixtures de laboratorio: registro y correo local, sesión, creación, seis NPC, Inicio/Mundo, 360×640, 390×844, 844×390, 768×1024, 1280×720 y 1366×768 conservando el canvas. Entrada a consultorio, recarga y reapertura de Mundo, vuelta a barrio. No se afirma cobertura de toda la suite Playwright, hardware Android ni rendimiento físico.

## Orden para continuar

1. Publicador autorizado: verificar el SHA base limpio, aplicar base-v1.patch una sola vez o importar commits de base-v1.mbox, comprobar el árbol y devolver el enlace de una PR Draft a la tarea. Mantener la protección de main.
2. Ejecutar los workflows del nuevo SHA, E2E completo, reconexión, dos jugadores, Docker y [Android físico](../geography/ANDROID_PHYSICAL_QA.md). Resolver el [fallo de Misiones #133](https://github.com/Lean031110/NEMESIS_Cuba/actions/runs/51414860792) y comprobar el [E2E de origen #131](https://github.com/Lean031110/NEMESIS_Cuba/actions/runs/51413498101). No usar el histórico como CI actual.
3. Decidir UX #138, conectar diálogo en UI, aprobar arte y procedencia, construir zonas con red y portales validados. Validar transferencias en servidor antes de habilitar viajes.
4. Tras revisión y merge autorizado, comparar cada rama con main, conservar referencias y solo entonces tramitar cierres. El inventario de referencias no equivale a una revisión semántica completa de cada implementación.
