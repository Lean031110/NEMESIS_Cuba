# Cierre de la experiencia de dos jugadores — 2026-12-08

> **HISTORICAL_SNAPSHOT — EVIDENCIA FECHADA.** Las ramas, SHA, PR, cobertura, capturas y pruebas descritas corresponden al corte de este informe. No son el estado actual ni instrucciones de integración activas. Consulta [CURRENT_STATUS](CURRENT_STATUS.md) y `docs/DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md` antes de actuar.


**Rama:** `feature/two-player-phone-experience`
**Base:** `main` @ `38f53d2` (PR #36 fusionado)
**Entrega inicial:** `f0115c0` — teléfono React 19 + Phaser 4 con Gente, Chat,
Mundo, Economía, Inventario, Misiones y Perfil.
**Estado:** implementada y validada en local; **no fusionada** en `main` ni
desplegada a producción.

Este documento separa lo que realmente se ejecutó de lo que sigue pendiente.
La evidencia principal es `npm run test:e2e`, que usa dos contextos de
Chromium aislados, PostgreSQL 17.12 real, la API Fastify real y su WebSocket.

## 1. Qué se cerró en esta continuación

La primera entrega era funcional pero no cerraba el recorrido real de dos
personas. Se encontraron y corrigieron defectos verificables:

| Defecto | Causa real | Corrección | Prueba de regresión |
|---|---|---|---|
| A no podía enviar una solicitud de amistad sin mensaje | La ruta exigía que `message` estuviera presente; el cliente lo omite | El mensaje es opcional; solo se rechaza si viene y es inválido | `social-network.test.ts` + E2E de dos jugadores |
| El primer `subscribe` del WebSocket podía perderse | El servidor adjuntaba `message` después de resolver la sesión | Búfer de mensajes tempranos antes de autenticar; se procesan al quedar listo el socket | E2E: B recibe `subscribed` y mensajes en vivo |
| A no veía la amistad recién aceptada por B | `SocialApp` cargaba una vez y no al cambiar de pestaña | Recarga al cambiar de pestaña y cada 15 s | E2E: A abre Amigos y ve a B |
| El resultado de búsqueda seguía mostrando “Agregar” tras enviar | La acción recargaba amigos/solicitudes pero no la búsqueda | Se vuelve a consultar la búsqueda activa después de cada acción | E2E: aparece “pendiente” sin recargar |
| B seguía viendo el privado después de que A lo bloqueara | `ChatApp` no refrescaba la lista si no cambiaba de conversación | Sondeo de conversaciones cada 10 s; se descarta la conversación activa si deja de estar autorizada | E2E: B pierde el privado tras el bloqueo |
| El contador de no leídos no se actualizaba al abrir el chat | `ChatApp` marcaba leído pero no recalculaba el badge del teléfono | `loadConversations()` tras `markRead`; sondeo del teléfono cada 5 s | E2E: badge `1` y desaparición al leer |
| La escena Phaser se destruía al cambiar de app | `WorldApp` se desmontaba al navegar | `WorldApp` se conserva montado y oculto; la escena no acepta input mientras no está visible | E2E: un solo canvas, mismo motor, sin POST de movimiento oculto |
| El chat dependía solo del WebSocket | Si el socket no estaba `live`, no había recuperación | Fallback HTTP por `afterSeq` cada 4 s, al volver a la pestaña y al recuperar red; reintento con la misma clave de idempotencia | E2E: mensaje pendiente tras logout/login |
| El buzón de captura era accesible fuera de desarrollo | Solo se excluía `production` | `testMailboxEnabled()` exige `development` o `test`; el botón de la UI solo existe con `import.meta.env.DEV` | `auth.test.ts` (staging y producción rechazados) |
| Búsqueda de personas sin límite de ritmo | Solo había límites de longitud | 30 búsquedas por jugador y minuto; `429 rate_limited` | `social-network.test.ts` + E2E |

## 1.1. Auditoría final (2026-12-08)

La revisión final encontró y corrigió estos defectos adicionales:

| Defecto | Corrección | Prueba |
|---|---|---|
| El backlog de `subscribed` se ignoraba al reconectar | `useChatSocket` procesa `messages` en lote y `ChatApp` lo fusiona | `chatMessages.test.ts` + game lab |
| El bloqueo no cerraba un WebSocket ya suscrito | `ChatHub.closePair()` cierra solo el privado de la pareja | game lab + E2E (frame `close`) |
| La búsqueda mostraba campos de un perfil bloqueado o permitía encontrar al bloqueador | exclusión de bloqueos entrantes y ocultación de `bio`/`city` | game lab |
| Una respuesta antigua de `loadActive` podía pisar otra conversación | token de petición y comprobación de la conversación activa | typecheck + E2E |
| Un `401` HTTP no sacaba al usuario | `PhoneShell` cierra sesión ante `401` | typecheck + E2E |
| Búfer WebSocket temprano sin límite | máximo 8 mensajes; exceso cierra con `1009` | game lab |

La suite completa terminó en 0 con **333** pruebas de workspace y **180** de
laboratorios. Evidencia: `artifacts/e2e/mxfcvvst_hk92/` y
`docs/audit/FINAL_AUDIT_2026-12-08.md`.

## 1.2. Continuación: aislamiento, concurrencia y recursos (2026-12-08)

La auditoría posterior encontró defectos que no aparecían en el recorrido
feliz. Todos se corrigieron y tienen una prueba real:

| Defecto | Causa | Corrección | Prueba |
|---|---|---|---|
| Cambiar de conversación mientras una respuesta HTTP antigua estaba en vuelo podía mezclar mensajes o borradores | `ChatApp` guardaba los mensajes en un único estado y no comprobaba la conversación al resolver cada `await` | Caché por conversación (`threadsRef`), token de petición por carga y actualización solo del hilo solicitado; el borrador vive en el hilo | `chatMessages.test.ts` (promesas diferidas y mismo `seq` en A/B) + E2E de cambio rápido |
| Un `subscribed` o mensaje en vivo de una conversación anterior podía entrar en la nueva | `useChatSocket` tenía un solo estado de sincronización y el servidor no invalidaba suscripciones antiguas | `syncStates` por conversación, `seen` por conversación, `pending` por conversación y `subscribe` con `afterSeq`; el servidor marca el suscriptor inactivo y no envía backlog tras un cierre | `services/api/src/chat.test.ts`, `chat-websocket.test.ts`, game lab y E2E |
| El bloqueo podía competir con una suscripción en curso y entregar el backlog después del cierre | El servidor comprobaba la pertenencia antes de esperar el historial y no revalidaba antes de enviar | `subscriberActive` se invalida en `closePair()` y se comprueba antes de cada envío; el cierre 1008 gana la carrera | `chat-websocket.test.ts` (promesa diferida) |
| El límite de búsqueda se podía eludir creando muchas identidades | El mapa de ventanas no tenía cota y expulsaba entradas activas | `SearchWindowLimiter` con máximo de claves; rechaza identidades nuevas si el mapa está lleno en vez de expulsar una activa | `searchLimiter.test.ts` (30/31, ventana y capacidad) |
| Un `401` en una app del teléfono no cerraba la sesión | Cada app llamaba `fetch` directamente y solo algunas manejaban 401 | `PhoneApi` centraliza las llamadas, notifica una sola vez `onUnauthorized` y luego limpia el callback | `phoneApi.test.ts` + E2E de revocación de sesión |
| Un mensaje duplicado se deduplicaba por `messageId`, no por conversación + secuencia | La identidad no incluía la conversación de forma explícita | `mergeMessages` usa `conversationId + seq`; los mensajes malformados se ignoran | `chatMessages.test.ts` (mismo `seq` en A/B) |
| El backlog de `subscribed` podía superar 100 mensajes y quedarse en la primera página | El cliente no reenviaba `afterSeq` al recibir `hasMore` | `useChatSocket` pide páginas sucesivas con `afterSeq`; game lab verifica 120 mensajes contiguos sin duplicados | game lab “recupera más de 100 mensajes…” |
| Un socket antiguo podía emitir `close`/`message` después de reconectar y alterar el estado del socket nuevo | Los manejadores usaban la variable mutable `socket` en vez de la instancia que los creó | `const ws` + comprobación `socket !== ws` en `open`, `message`, `close` y `error`; se ignoran mensajes con `seq` no entero | Typecheck + E2E de reconexión |

También se añadieron al E2E dos escenarios de carrera:

1. Un envío de A retenido por `page.route`; A cambia al canal nacional; el
   envío se libera. El mensaje no aparece en el canal nacional y sí en el
   privado al volver.
2. Una carga de mensajes anteriores retenida; A cambia de conversación; la
   página antigua no contamina la nueva y aparece al volver al privado.

El escenario de dos jugadores se amplió con 55 mensajes de historial y una
revocación de sesión seguida de una llamada a la cartera; el `401` lleva a la
pantalla de autenticación. La tasa de chat del E2E se eleva a 120 solo en el
proceso de prueba (`tools/e2e/run.mjs`); no cambia el valor de producción.

### Verificación de esta continuación

| Comprobación | Resultado |
|---|---|
| `npm run test:all` | **EXIT 0** |
| Workspaces | **333/333 PASS** |
| P1 / P2 / auth / ledger | **19 / 18 / 16 / 17 PASS** |
| Economía | **46/46 PASS** |
| Núcleo lúdico, social, chat y API | **64/64 PASS** |
| Migraciones | **PASS** (`0016 → 0017`) |
| E2E navegador + dos jugadores | **PASS** |
| Demo backend + reinicio | **PASS** |
| `npm run lint` | **PASS** |
| `npm run typecheck` | **PASS** |
| `npm run format:check` | **PASS** |

Artefacto: `artifacts/e2e/mxfcvvst_hk92/` (tres viewports y
`two-player/summary.json` con `rapidSwitchIsolated`, `olderPageIsolated` y
`sessionRevocationRedirected`).

### Integración pendiente de PR #39

La PR #39 (notificaciones) no se fusiona aquí. Su `PhoneShell` es una bandeja
independiente y colisiona con el teléfono principal de #38. El plan file por
file está en `docs/architecture/NOTIFICATIONS_INTEGRATION_PLAN.md`; la regla
es conservar un solo teléfono y convertir la bandeja en una app dentro del
dock.

## 2. Recorrido E2E verificado

`tools/e2e/two-player.mjs` crea dos contextos de navegador independientes:

1. A y B se registran, verifican el correo capturado y entran.
2. Ambos quedan en el mismo mundo persistente.
3. A busca a B por nombre de personaje.
4. A envía la solicitud sin mensaje; B la ve y la acepta.
5. A y B ven la amistad bilateral.
6. A abre el privado desde Gente; B lo abre desde Mensajes.
7. A envía un mensaje mientras B está fuera del chat; B ve el badge `1`.
8. B abre el privado, lo marca leído y el badge desaparece.
9. A envía un segundo mensaje; B lo recibe por WebSocket (se comprueba el
   frame real, no solo el DOM).
10. B responde; A recibe la respuesta por WebSocket.
11. Ambos historiales coinciden en `seq` y cuerpo, sin duplicados.
12. A y B recargan; la conversación sigue.
13. A cierra sesión; B envía un mensaje; A vuelve a entrar y recupera solo lo
    pendiente con `afterSeq`.
14. Se reinicia el proceso de API con la misma base; ambos reconectan el
    WebSocket y siguen conversando.
15. A bloquea a B; el privado desaparece para ambos, el socket ya abierto
    se cierra y el envío directo por API es rechazado. B tampoco puede leer el
    historial ni el perfil de A.
16. A desbloquea desde la búsqueda; la UI vuelve a ofrecer “Agregar”.
17. Se agota el límite de búsqueda y la API responde `429`.
18. B comprueba que el privado sigue cerrado tras el desbloqueo: desbloquear
    no restaura la amistad.

Artefactos de la última ejecución completa:
`artifacts/e2e/mxfcvvst_hk92/two-player/` (capturas A/B, `summary.json` y
`failure.json` solo cuando falla).

## 3. Pruebas ejecutadas

| Comprobación | Resultado |
|---|---|
| `npm run build` | PASS |
| `npm run typecheck` | PASS |
| `npm run lint` | PASS |
| `npm run format:check` | PASS |
| Workspaces (`npm test`) | **333/333 PASS** |
| Laboratorios PostgreSQL (P1, P2, auth, ledger, economía, juego) | **178/178 PASS** |
| E2E Chromium (360×640, 768×1024, 1280×720) | PASS |
| E2E dos jugadores | PASS |
| Demo backend con reinicio | PASS |
| Migraciones | PASS (`0016 → 0017`) |

## 4. Implementado y verificado

- Registro, verificación de correo y login en dos contextos.
- Búsqueda de personajes sin correo, teléfono ni nombre real.
- Solicitud, aceptación y amistad bilateral.
- Chat privado con historial, cursores, no leídos, lectura e idempotencia.
- WebSocket con backlog, deduplicación por `seq`, reconexión y cierre 1008.
- Fallback HTTP si el WebSocket no está disponible.
- Bloqueo y desbloqueo con reflejo inmediato en la UI.
- Persistencia tras recarga, logout/login y reinicio del proceso API.
- Una sola instancia de Phaser conservada entre apps.
- Límite de ritmo de búsqueda.
- Buzón de captura restringido a desarrollo/pruebas.

## 5. Pendiente y límites reales

- El WebSocket es de **una sola instancia**; no hay bus distribuido ni sticky
  routing. No se declara soporte de flota.
- El límite de búsqueda es en memoria por proceso; al reiniciar se reinicia.
  Para varias instancias hace falta un almacén compartido.
- El bloqueo elimina la amistad. Desbloquear no la restaura: hay que volver a
  enviar y aceptar la solicitud. La UI lo refleja.
- El mapa sigue siendo una zona de prueba (`TEST_ONLY`), no el mapa nacional.
- No hay despliegue de producción ni credenciales de Cloudflare/Neon usadas en
  esta continuación.
- La entrega está publicada en la rama y tiene la PR **#38** en Draft:
  https://github.com/Lean031110/NEMESIS_Cuba/pull/38. No se ha fusionado en
  `main`; falta CI y revisión independiente.

## 6. Cómo reproducir

```bash
npm run build
npm run test:e2e
# solo el escenario de dos jugadores, sin repetir los tres viewports:
E2E_VIEWPORTS=360x640 npm run test:e2e
```

El E2E usa PostgreSQL embebido si no se define `NEMESIS_TEST_PG_URL`; no toca
producción ni requiere secretos externos.
