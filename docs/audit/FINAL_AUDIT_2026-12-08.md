# Auditoría final de la experiencia de dos jugadores — 2026-12-08

> **HISTORICAL_SNAPSHOT — EVIDENCIA FECHADA.** Este documento conserva el estado, SHA, ramas, PR, pruebas y resultados del momento descrito en su contenido. No representa el estado actual de `main` ni autoriza a repetir acciones de integración/despliegue. Consulta [CURRENT_STATUS](../status/CURRENT_STATUS.md) y la fuente normativa del dominio antes de actuar.


**Rama auditada:** `feature/two-player-phone-experience`
**Base:** `main` @ `38f53d2` (PR #36 fusionado)
**Alcance:** backend, API, chat, privacidad social, WebSocket y E2E de dos
jugadores. No se amplió el alcance al mapa nacional ni al frontend visual.
**Atribución:** `38f53d2` es la base de la rama, no el SHA exacto del árbol probado. Los resultados locales 61/61 y 62/62 no registran un SHA verificable y se marcan como **no atribuibles** a un commit concreto.
**Regla:** solo se marca PASS lo que se ejecutó y produjo evidencia. Los
bloqueos externos se declaran como tales.

## 1. Método

1. Se comprobó el estado real de la rama, `main`, el remoto y la autenticación
   de GitHub.
2. Se revisaron los módulos de chat, relaciones, perfiles, búsqueda, sesión y
   el recorrido E2E de dos jugadores.
3. Se reprodujeron los defectos con pruebas de integración o E2E antes de
   corregirlos.
4. Se ejecutó la suite canónica completa y se guardaron los artefactos.
5. Se revisó la exposición de datos en respuestas, logs y artefactos.

## 2. Defectos encontrados y corregidos

| # | Defecto real | Causa | Corrección | Regresión |
|---|---|---|---|---|
| 1 | Al reconectar el WebSocket se ignoraba el backlog de `subscribed`; los mensajes enviados mientras el cliente estaba desconectado podían no aparecer | `useChatSocket` solo cambiaba el estado a `live`, sin procesar `record.messages` | Se procesa el backlog en lote mediante `subscribedMessages` y `applyIncoming`; se marca leído el último `seq` una sola vez | `apps/web/src/phone/chatMessages.test.ts` + `tools/game-core` (backlog de `subscribed`) |
| 2 | Un socket ya abierto seguía suscrito después de un bloqueo | El bloqueo solo cerraba el acceso HTTP; el hub no cerraba el privado de la pareja | `ChatHub.closePair()` cierra únicamente las suscripciones del `scope_id` de la pareja con `1008 chat_blocked`; `social.ts` lo invoca al crear el bloqueo | `tools/game-core`: bloqueo cierra el WebSocket y deniega historial/perfil/visita; E2E: frame `close` de B |
| 3 | Un usuario bloqueado podía seguir viendo `bio`/`city` en la búsqueda y podía encontrar a quien lo bloqueó | La búsqueda no filtraba bloqueos entrantes ni ocultaba campos | Se excluyen de la búsqueda los personajes que bloquearon al consultante y se ocultan `bio`/`city` cuando el consultante bloqueó al resultado | `tools/game-core`: búsqueda oculta al bloqueador y campos privados |
| 4 | Una respuesta antigua de `loadActive` podía sobrescribir los mensajes de otra conversación | No había cancelación ni token de petición | `loadRequestRef` + comprobación de `activeRef` tras cada `await` | Typecheck + E2E de dos jugadores |
| 5 | Una sesión HTTP revocada no sacaba al usuario del teléfono | `PhoneShell` ignoraba los `401` de sus sondeos | `PhoneShell` llama a `onSignOut` ante `401` en resumen y no leídos; el WebSocket ya cerraba con `1008` | Typecheck + E2E de sesión/reinicio |
| 6 | El búfer de mensajes WebSocket anteriores a la autenticación no tenía límite | Se acumulaban mensajes hasta resolver la sesión | Máximo 8; el exceso cierra con `1009 too_many_early_messages` | Suite de API y E2E de chat |
| 7 | `ChatApp` comprobaba dos veces la visibilidad de la pestaña | Duplicación accidental | Se eliminó la comprobación repetida | Lint/typecheck |

## 3. Verificación ejecutada

Fecha de la última ejecución completa: **2026-12-08**.

| Comprobación | Comando | Resultado |
|---|---|---|
| Build de todos los workspaces | `npm run build` | PASS |
| Typecheck | `npm run typecheck` | PASS |
| Lint | `npm run lint` | PASS |
| Formato de archivos cambiados | `prettier --check` | PASS |
| Workspaces | `npm test` | **333/333 PASS** |
| P1 PostgreSQL | `npm run test:pg-p1` | **19/19 PASS** |
| P2 PostgreSQL | `npm run test:pg-p2` | **18/18 PASS** |
| Identidad | `npm run test:auth` | **16/16 PASS** |
| Ledger | `npm run test:ledger` | **17/17 PASS** |
| Economía | `npm run test:economy-core` | **46/46 PASS** |
| Núcleo lúdico, social, chat y API | `npm run test:game` | **61/61 PASS** |
| Migraciones | `npm run test:migrations` | **PASS** (`0016 → 0017`, datos preservados) |
| E2E navegador | `npm run test:e2e` | **PASS** (360×640, 768×1024, 1280×720 + dos jugadores) |
| Demo backend | `npm run demo` | **PASS** (flujo vertical + reinicio) |
| Suite completa | `npm run test:all` | **EXIT 0** |
| Escaneo de secretos | `npm run test:tools` | **PASS (1 suite)** |

**Total workspace + laboratorios: 333 + 178 = 511 pruebas.** El E2E y la demo
se ejecutan aparte y también terminaron en 0.

Artefacto de la ejecución completa:
`artifacts/e2e/mxfcvvst_hk92/` (tres viewports, `two-player/`, capturas,
`summary.json`, `network.json` y `api.log`). El `api.log` quedó vacío; no
contiene credenciales.

## 4. Privacidad y seguridad comprobadas

- La búsqueda no devuelve correo, teléfono, nombre completo ni `password_hash`.
- El perfil público exige relación autorizada y respeta `show_bio`,
  `show_city` y `show_province`.
- Un bloqueo deniega perfil, visita, solicitud y acceso al privado en HTTP.
- El bloqueo cierra el WebSocket ya establecido del privado.
- El historial del privado exige amistad bilateral en cada lectura; no basta
  una solicitud pendiente ni conocer el UUID.
- El WebSocket exige `Origin` permitido, sesión válida y revalida la sesión.
- Los errores HTTP no exponen SQL ni detalles internos.
- No se añadieron secretos al repositorio; `.env.example` sigue sin valores
  reales.
- Los artefactos E2E no contienen tokens ni correos: los datos de prueba son
  sintéticos.

## 5. Límites reales que permanecen

1. **WebSocket de una instancia.** `ChatHub` vive en memoria; no hay bus
   distribuido ni sticky routing. No se declara soporte de flota.
2. **Límite de búsqueda por proceso.** Al reiniciar la API el contador se
   reinicia. Para varias instancias hace falta un almacén compartido.
3. **Desbloquear no restaura la amistad.** Hay que volver a enviar y aceptar la
   solicitud; la UI lo refleja.
4. **Mapa de prueba.** Phaser sigue mostrando una zona `TEST_ONLY`, no el mapa
   nacional.
5. **Sin despliegue nuevo.** No se usaron credenciales de Cloudflare/Neon en
   esta ronda; la integración previa no se revalida aquí.
6. **PR abierta, pendiente de CI y revisión.** La rama remota
   `feature/two-player-phone-experience` y la PR **#38** en Draft existen:
   https://github.com/Lean031110/NEMESIS_Cuba/pull/38. No se ha fusionado en
   `main`; hay que esperar CI y revisión independiente. Los artefactos de
   transporte local (`artifacts/transport/two-player.bundle` y
   `artifacts/transport/patches/`) siguen disponibles como respaldo.

## 6. Conclusión

La rama cierra el recorrido de dos jugadores con correcciones verificables en
privacidad, bloqueo y WebSocket. La suite completa termina en 0 y el E2E real de
dos contextos pasa. No se declara el juego visual terminado ni un despliegue de
producción nuevo.

## 7. Continuación de auditoría: aislamiento, concurrencia y recursos

Fecha: **2026-12-08** (misma rama y PR #38). Esta sección corrige y amplía la
evidencia anterior; no sustituye la sección 2.

### 7.1 Defectos encontrados y corregidos

| # | Defecto | Causa verificada | Corrección | Prueba |
|---|---|---|---|---|
| 1 | Cambiar de conversación con una petición HTTP antigua en vuelo podía mezclar mensajes o borradores | `ChatApp` usaba un único estado de mensajes y no comprobaba la conversación al resolver cada `await` | Hilos por conversación (`threadsRef`), token de petición y actualización solo del hilo solicitado; el borrador pertenece al hilo | `chatMessages.test.ts` (promesas diferidas, mismo `seq` en A/B) + E2E de cambio rápido |
| 2 | Un `subscribed`/mensaje en vivo de la conversación anterior podía entrar en la nueva | Estado de sincronización único en `useChatSocket` y suscripciones antiguas no invalidadas | `syncStates`, `seen` y `pending` por conversación; `afterSeq` por suscripción; el servidor invalida el suscriptor al cerrar | `chat.test.ts`, `chat-websocket.test.ts`, game lab y E2E |
| 3 | Un bloqueo podía competir con una suscripción y entregar backlog después del cierre | La pertenencia se comprobaba antes de esperar el historial; no se revalidaba antes de enviar | `subscriberActive` + comprobación antes de cada envío; cierre 1008 gana la carrera | `chat-websocket.test.ts` (promesa diferida) |
| 4 | El límite de búsqueda se podía eludir creando identidades | Mapa de ventanas sin cota que expulsaba entradas activas | `SearchWindowLimiter` con capacidad máxima; rechaza identidad nueva si está lleno | `searchLimiter.test.ts` |
| 5 | Un `401` en una app no cerraba la sesión | Llamadas `fetch` dispersas; solo algunas manejaban 401 | `PhoneApi` centraliza, notifica una vez y limpia el callback | `phoneApi.test.ts` + E2E de revocación |
| 6 | Deduplicación por `messageId` en vez de conversación + secuencia | La identidad no incluía explícitamente la conversación | `mergeMessages` usa `conversationId + seq`; ignora mensajes malformados | `chatMessages.test.ts` |
| 7 | El backlog de `subscribed` >100 se quedaba en la primera página | El cliente no reenviaba `afterSeq` con `hasMore` | Paginación sucesiva con `afterSeq`; game lab verifica 120 mensajes contiguos | game lab |
| 8 | Un perfil podía mostrarse en un sentido del bloqueo y no en el otro | La prueba solo cubría un sentido | Se añadieron ambas direcciones y campos ocultos por separado | game lab |
| 9 | Un socket antiguo podía emitir `close`/`message` después de reconectar y alterar el socket nuevo | Los manejadores usaban la variable mutable `socket` | `const ws` + comprobación `socket !== ws`; se ignoran mensajes con `seq` no entero | Typecheck + E2E de reconexión |

### 7.2 Escenarios E2E añadidos

- Envío de A retenido, cambio al canal nacional, liberación: el mensaje no
  aparece en el canal nacional y sí en el privado al volver.
- Carga de mensajes anteriores retenida, cambio de conversación: la página
  antigua no contamina la nueva y aparece al volver.
- 55 mensajes de historial para forzar `hasMore`.
- Revocación de sesión seguida de una llamada a la cartera: la UI vuelve a
  autenticación.

### 7.3 Verificación final de esta continuación

| Comprobación | Resultado |
|---|---|
| `npm run test:all` | **EXIT 0** |
| Workspaces | **333/333 PASS** |
| P1 / P2 / auth / ledger | **19 / 18 / 16 / 17 PASS** |
| Economía | **46/46 PASS** |
| Núcleo lúdico, social, chat y API | **62/62 PASS** |
| Migraciones | **PASS** (`0016 → 0017`) |
| E2E navegador + dos jugadores | **PASS** |
| Demo backend + reinicio | **PASS** |
| Lint / typecheck / formato | **PASS** |

Artefacto: `artifacts/e2e/mxfcvvst_hk92/`.

### 7.4 Corrección de una afirmación anterior

La sección 4 decía que el perfil público “exige relación autorizada”. El
código real no exige amistad para leer un perfil público: oculta los campos
marcados como privados, no devuelve correo/teléfono/nombre real y oculta el
perfil si existe un bloqueo en cualquier dirección. Un UUID válido de otro
mundo o inexistente devuelve `404`. La afirmación correcta es esa, no una
autorización por relación.

### 7.5 Límites que siguen abiertos

- El hub WebSocket y el limitador de búsqueda son de una sola instancia.
- La PR #39 de notificaciones no se fusiona aquí; su plan de integración está
  en `docs/architecture/NOTIFICATIONS_INTEGRATION_PLAN.md`.
- No se declara despliegue nuevo ni migración de producción en esta ronda.
