# Auditoría final de la experiencia de dos jugadores — 2026-12-08

**Rama auditada:** `feature/two-player-phone-experience`
**Base:** `main` @ `38f53d2` (PR #36 fusionado)
**Alcance:** backend, API, chat, privacidad social, WebSocket y E2E de dos
jugadores. No se amplió el alcance al mapa nacional ni al frontend visual.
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
| Workspaces | `npm test` | **316/316 PASS** |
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
| Escaneo de secretos | `npm run test:tools` | **8/8 PASS** |

**Total workspace + laboratorios: 316 + 177 = 493 pruebas.** El E2E y la demo
se ejecutan aparte y también terminaron en 0.

Artefacto de la ejecución completa:
`artifacts/e2e/mxfa7vjr_dmb8/` (tres viewports, `two-player/`, capturas,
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
6. **Publicación bloqueada por permisos.** La rama está confirmada en local
   (`HEAD` local (ver `git log -1`)), pero `git push` devuelve `403 Permission ... denied` y la API
   `POST /git/refs` devuelve `403 Resource not accessible by integration`. El
   token disponible no tiene escritura de contenido ni de Pull Requests. Hace
   falta un token con `Contents: Read and write` y `Pull requests: Read and
   write` (o un PAT con `repo`). No se declara PR creada ni rama remota.

   Para transportar el trabajo sin escritura remota se generaron
   `artifacts/transport/two-player-43071e5.bundle` (bundle incremental desde
   `main`) y `artifacts/transport/patches/` (11 parches). El bundle y los
   parches están ignorados por Git y no se publican automáticamente.

## 6. Conclusión

La rama cierra el recorrido de dos jugadores con correcciones verificables en
privacidad, bloqueo y WebSocket. La suite completa termina en 0 y el E2E real de
dos contextos pasa. No se declara el juego visual terminado ni un despliegue de
producción nuevo.
