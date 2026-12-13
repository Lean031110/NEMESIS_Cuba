# Prompt operativo: movimiento por destino, proximidad, cámara y reloj continuo — NÉMESIS CUBA

Actúa como ingeniero principal responsable de completar el sistema de movimiento y exploración del mundo 2D de NÉMESIS CUBA.

**Repositorio:** Lean031110/NEMESIS_Cuba  
**Rama sugerida:** feature/player-world-movement-camera  
**Documento canónico:** docs/architecture/WORLD_MOVEMENT_CAMERA_AND_CONTINUOUS_TIME.md  
**Decisiones aprobadas:** NC-101 a NC-105 en docs/DECISION_LOG.md

## Misión

Implementa de forma integrada, segura, reutilizable y verificada:

1. Reloj del mundo 1:1 con tiempo real del servidor que nunca se pausa.
2. Siesta de 30 segundos como actividad del personaje, sin detener ni compensar el tiempo mundial.
3. Movimiento por destino: toque en terreno caminable en teléfono y clic en terreno caminable en PC.
4. Interacción por proximidad con NPC, edificios, puertas, comercios y objetos.
5. Cámara de seguimiento y libre, con zoom gradual por rueda del ratón y pellizco táctil.
6. UI sin cruceta ni joystick virtual; botones visibles reservados al teléfono, paneles, ajustes y acciones de interfaz.

No construyas un motor nuevo. Reutiliza y mejora dominio, API, persistencia, cliente de movimiento, Phaser, React, NPC, economía y contenido territorial.

## Autoridad y reglas inmutables

- Lee íntegramente el documento canónico, NC-101..NC-105, AGENT_GUIDE.md, MASTER_PROMPT.md, docs/README.md, documentos 07/14/16, 39/47, 70/71/73 y el contrato frontend vigente.
- Servidor autoritativo para posición, ruta, velocidad, colisiones, tiempo, llegada, presencia e interacciones.
- Cliente envía intención de destino, nunca posición final, velocidad o tiempo transcurrido.
- El reloj global no se pausa por ninguna razón. No existe pausa individual durante siesta ni por desconexión, pestaña oculta, mantenimiento o administración.
- Instantes UTC; presentación America/Havana; escala mundo/real 1:1.
- Siesta 30 000 ms reales. Tiempo y necesidades avanzan; recuperación configurada una sola vez al completar. No inventes valores: respeta parámetros aprobados y marca TEST_ONLY lo no aprobado.
- Teléfono: toque en suelo caminable. PC: clic izquierdo en suelo caminable. WASD/flechas solo fallback accesible si usa el mismo controlador.
- No dibujes controles de movimiento. Botones visibles solo para teléfono, apps, cámara, interfaces, diálogos, paneles y acciones contextuales.
- Proximidad habilita acciones, no ejecuta compras automáticamente. Toda mutación se revalida en servidor.
- Cámara: seguimiento predeterminado y libre; rueda/pellizco para zoom. Cámara/zoom no cambian reglas de juego.
- No promociones geometría, velocidades, radios ni parámetros TEST_ONLY a producción sin fuente y aprobación del registro 44.

## 1. Inspección obligatoria

Comprueba HEAD real de main, rama actual, PR abiertas, workflows, protección, cambios pendientes y árbol de migraciones. No uses informes antiguos como estado actual.

Audita:
- packages/game-store/src/clock.ts, life.ts e índice/fachada.
- services/api/src/game.ts, wiring, auth y pruebas.
- db/migrations/0007_game_core.sql y todas las migraciones posteriores.
- Referencias a pausedAtMs, pauseReason, pauseClock, resumeClock, paused, timeOffsetMs, siestaWorldStartMs y characterWorldTimeAt.
- packages/domain/src/movement.ts, neighborhood.ts y pruebas.
- services/api/src/movement.ts, stores y contrato 71.
- apps/web/src/game/GameView.tsx, NeighborhoodScene.ts, movementClient.ts, API, CSS y E2E.
- findPath, escenas, interactionPoints, modelos de lugar, NPC y proximidad.
- PlayerStatusPanel, teléfono, overlays y estados de desconexión.
- Cámara Phaser, coordenadas de puntero, viewport, zoom, input y ciclo de vida React.

Crea matriz requisito → archivo/módulo → prueba → estado. Identifica contradicciones, pero no te detengas en auditoría.

## 2. Reloj que nunca se detiene

- Retira rutas administrativas pause/resume, métodos store/service, UI, permisos, tipos, validaciones y pruebas de pausa.
- Ocultar botones no basta: rutas antiguas no deben congelar nada.
- Migración aditiva, contigua y compatible con main. Nunca edites migraciones históricas.
- Para relojes antiguos con pausa, conserva epoch_ms y last_real_ms, limpia marcadores y deja que cuente todo el tiempo transcurrido desde last_real_ms. No resetees last_real_ms al migrar.
- Usa expand/contract. Prueba instalación vacía y upgrade con datos poblados.
- Retira timeOffsetMs, siestaWorldStartMs y la resta de hora personal. Todos ven el mismo reloj.
- El reloj refleja downtime/reinicios. Scheduler se pone al día con lotes durables idempotentes; nunca congela el reloj.
- Mantenimiento puede bloquear conexiones/mutaciones, no el reloj.
- Tests controlan el reloj mediante inyección, sin palanca temporal de producción.
- Actualiza API, frontend, administración, contratos, manuales y auditoría.

Regresiones obligatorias: el mundo avanza durante siesta, logout, navegador cerrado, servidor apagado, mantenimiento y reinicio; estado legado pausado continúa desde último tiempo real; endpoints antiguos no pueden detenerlo; recuperación no se duplica.

## 3. Movimiento por destino

No amplíes el sistema con más botones cardinales. Diseña un comando versionado de destino.

**Experiencia**
- Teléfono: toque breve sobre terreno caminable fija destino; otro toque cambia ruta.
- PC: clic izquierdo sobre suelo caminable fija/cambia destino.
- Cámara libre distingue arrastre de toque/clic de destino. Pellizco hace zoom, nunca camina.
- Eventos de HUD, teléfono, paneles y diálogos no llegan a Phaser.
- Sin joystick ni cruceta visual. WASD/flechas solo fallback accesible.
- El personaje camina, no se teletransporta.
- Destino inaccesible muestra error y conserva la última posición confirmada.
- Cambiar destino sustituye ruta atómicamente.

**Arquitectura**
- Reutiliza/evoluciona findPath() y geometría compartida.
- Servidor calcula/valida ruta canónica, huella, límites, velocidad y cada tramo.
- Cliente anticipa visualmente, no confirma colisiones ni llegada.
- Ruta/intención durable; progreso derivado del tiempo autoritativo o ticks durables idempotentes. No HTTP por frame ni píxel.
- Conserva versiones, idempotencia, secuencias, aislamiento y reconciliación.
- Reinicio, timeout, recarga y reconexión no duplican ni pierden silenciosamente una ruta aceptada.
- Diagonal normalizada y sin cortar esquinas si se habilita.
- NPC/jugadores no son paredes permanentes por accidente.
- Versiona el contrato API. La API cardinal existente no acepta destinos mágicamente; diseña transición explícita.

No inventes velocidades productivas ni conviertas TEST_ZONE en mapa real. Usa registro 44 o conserva TEST_ONLY.

## 4. Interacción por proximidad

Implementa una capa común, no handlers dispersos:
- ID estable, punto de aproximación, radio y acciones por objetivo.
- Proximidad basada en posición autoritativa; servidor revalida siempre.
- Entrar en rango muestra tarjeta contextual; salir la oculta; usa histéresis configurable.
- Múltiples candidatos: prioriza distancia/regla estable o selector.
- Acercarse no compra, no abre propiedad privada, no transfiere dinero ni ejecuta mutación.
- Acciones económicas requieren confirmación, sesión, CSRF, idempotencia, disponibilidad, saldo/stock y servicio dueño.
- Conecta lugares y NPC existentes sin duplicar modelos ni economía.
- Verifica puertas, horarios, permisos de vivienda, tiendas estatales y Revolico.
- Tarjetas contextuales pueden tener botones; nunca controles permanentes de movimiento.

Pruebas: entrada/salida de radio, objetivos superpuestos, permiso denegado, comercio cerrado, jugador lejos, doble clic/reintento, compra única y contexto actualizado al moverse.

## 5. Cámara y zoom

**Seguimiento:** predeterminado, sigue suavemente al jugador y respeta límites; no oscila ante correcciones del servidor.

**Libre:** arrastrar para explorar sin mover al jugador. Volver a seguimiento recentra suavemente y no cancela su ruta.

**Zoom:** rueda de ratón en PC; pellizco con dos dedos en teléfono. Rango configurable; culling/LOD al alejarse; etiquetas/props reaparecen al acercarse. Mantén visibles acciones esenciales. Zoom no cambia radios, colisiones, velocidad, permisos ni autoridad. Convierte puntero→mundo usando zoom, scroll, viewport, orientación y resize. Evita input fantasma y limpia listeners. Preferencias locales, no estado mundial.

Prueba hardware PC/móvil y un dispositivo táctil real modesto. Chromium E2E no sustituye hardware real.

## 6. Calidad, rendimiento y seguridad

- No reescribas módulos funcionales sin razón medida.
- Sin bypass, identidad estática ni mocks activables en producción.
- Identidad deriva de sesión; no aceptes playerId en body.
- CSRF, origen permitido, validación estricta, límites e idempotencia.
- No confíes en coordenadas, tiempo, velocidad, permisos o distancia del cliente.
- Limita spam de destinos sin castigar redes lentas.
- Limpia listeners/timers/referencias al desmontar; compatible StrictMode.
- Respeta lazy loading, bundle y evita polling por frame.
- Telemetría no sensible de rutas, latencia, conflictos y sincronización.
- No filtres nombres privados, teléfono, correo, tokens ni ubicaciones privadas.

## 7. Pruebas obligatorias

Usa scripts reales del repo; no inventes comandos:
- Formato, lint, typecheck, todas las pruebas workspace y build.
- Laboratorio reloj/vida con PostgreSQL real.
- Movimiento PostgreSQL 17/18 si CI lo exige.
- Migración vacía y upgrade poblado.
- E2E con API, PostgreSQL, React y Phaser reales, sin mock de escena.
- Viewports actuales de CI y cobertura adicional necesaria.
- Capturas de seguimiento/libre, zoom, toque, clic, ruta, proximidad y error.
- Prueba manual en teléfono real: toque, arrastre, pellizco, orientación, latencia y teléfono.
- Benchmark FPS, memoria, volumen de solicitudes y latencia en gama modesta.

Repite prueba → analiza fallo → corrige → regresión. Compilar no equivale a PASS.

## 8. Documentación

Actualiza documento canónico, docs 07/14/16, contrato frontend/API, esquemas versionados, registro NC, parámetros 44, docs/README.md, manual/tutorial, estado de implementación y matriz requisito→código→test→evidencia. Separa SPECIFIED, IMPLEMENTED, VERIFIED y APPROVED_FOR_RELEASE.

## 9. Ejecución y entrega

- Rama nueva desde main actual; nunca trabajar directamente sobre main.
- Inspecciona ramas relacionadas; no sobrescribas ni reviertas trabajo de otros agentes.
- Commits pequeños y claros.
- PR con migraciones, API, decisiones, resultados y riesgos.
- Draft mientras existan pruebas, prueba de dispositivo o gates pendientes.
- No fusiones ni despliegues sin autorización expresa y checks/protección reales.
- No marques completo por propuesta, mock, build verde o prueba visual aislada.

Continúa hasta completar el alcance verificable. Si hardware, permisos o un parámetro bloquean un aspecto, completa las partes independientes y registra la evidencia y el bloqueo; no inventes valores ni afirmes éxito.

## Definición de terminado

El jugador toca/clica suelo y camina por una ruta validada; cambia destino; al acercarse ve acciones contextuales; la cámara alterna entre seguimiento/libre y zoom; no hay controles de movimiento visibles; el reloj siempre avanza y la siesta no congela ninguna línea temporal; los datos sobreviven reinicios; tests y revisión visual pasan; la documentación/PR reflejan exactamente lo conseguido.
