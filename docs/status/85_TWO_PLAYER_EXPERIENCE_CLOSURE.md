# Cierre de la experiencia de dos jugadores — 2026-12-08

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

La suite completa terminó en 0 con **316** pruebas de workspace y **177** de
laboratorios. Evidencia: `artifacts/e2e/mxfa7vjr_dmb8/` y
`docs/audit/FINAL_AUDIT_2026-12-08.md`.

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
`artifacts/e2e/mxfa7vjr_dmb8/two-player/` (capturas A/B, `summary.json` y
`failure.json` solo cuando falla).

## 3. Pruebas ejecutadas

| Comprobación | Resultado |
|---|---|
| `npm run build` | PASS |
| `npm run typecheck` | PASS |
| `npm run lint` | PASS |
| `npm run format:check` | PASS |
| Workspaces (`npm test`) | **316/316 PASS** |
| Laboratorios PostgreSQL (P1, P2, auth, ledger, economía, juego) | **177/177 PASS** |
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
- La entrega está en la rama local; no se ha fusionado en `main`. La
  publicación remota está bloqueada por permisos del token: `git push` y
  `POST /git/refs` responden 403. Falta `Contents: Read and write` y
  `Pull requests: Read and write`; no se declara PR creada.

## 6. Cómo reproducir

```bash
npm run build
npm run test:e2e
# solo el escenario de dos jugadores, sin repetir los tres viewports:
E2E_VIEWPORTS=360x640 npm run test:e2e
```

El E2E usa PostgreSQL embebido si no se define `NEMESIS_TEST_PG_URL`; no toca
producción ni requiere secretos externos.
