# Estabilidad del E2E de navegador real y de los laboratorios PostgreSQL

Corte: 2026-12-30; ampliado 2027-01-02 con §2.4 (smoke E2E remoto). Evidencia de
fallos intermitentes en `e2e-browser.yml` y en el
paso previo de laboratorios PostgreSQL. Este documento describe los fallos
observados, su causa y la corrección aplicada. No cambia umbrales de producto ni
afirma que el hardware Android esté medido.

## 1. Fallos observados

| Run | SHA | Vista / paso | Error |
|---|---|---|---|
| `52760396860` intento 1 | `5d958687` (#164) | `1366x768`, `destino-toque` | `tocar la calle no debe teletransportar al personaje` |
| `52769525435` intento 1 | `e73b6c11` (#159) | `1280x720`, `interior-bodega` | `caminar al lugar no llegó: No se puede caminar hasta ahí` |
| `52851678358` intento 1 | `8c0a4849` (#160) | Paso «Laboratorios PostgreSQL…» | `test:notifications`: `visible antes de expirar` |

Los tres volvieron a pasar al repetir el job, pero un reintento no es una
aprobación: cada uno tenía una causa reproducible en el código.

## 2. Causas y correcciones

### 2.1 `destino-toque`: lectura no atómica del primer paso

- El servidor avanza una ruta activa con el reloj continuo: `travelled =
  speedPerSecond × (now − startedAtMs)` (`services/api/src/player-store.ts`,
  `#progressAt`). No es un «salto máximo» de 3 000 por paso.
- La prueba leía la primera posición con `waitForHudChange` y después hacía otra
  lectura (`readConfirmedPosition`). En un runner lento, entre ambas lecturas
  llegaba otra actualización del HUD: la posición ya no era la primera y su
  distancia L1 superaba 3 000 con la ruta real. Ejemplo del fallo: inicio
  `(10377, 13782)`, destino `(16340, 13782)`, ruta por `(10400, 13600)…`; tras
  ~1,2 s el servidor había avanzado 3 564 unidades, y la lectura capturó un
  avance posterior.
- Corrección (`tools/e2e/run.mjs`): `waitForFirstHudPosition` devuelve posición
  y hora en la misma evaluación del navegador que detecta el cambio. La
  aserción nueva usa la ruta canónica de la respuesta de destino: la primera
  posición debe estar sobre la polilínea (≤ 2 unidades), no haber alcanzado el
  destino (`0 < travelled < routeLength`) y no superar el avance del reloj
  (`floor(3000 × (at − startedAtMs) / 1000) + 100`). Es más estricta que la
  anterior y comprueba el comportamiento real del reloj continuo.

### 2.2 `interior-bodega`: rechazo cardinal atribuido al destino

- Al mantener `s` hasta salir del radio del lugar, el servidor puede recibir un
  segundo paso cardinal y rechazarlo contra el mercado (`422 blocked`).
  `AuthoritativeMovementClient` avisaba todos los rechazos por `onRejected`, y
  `GameView` llamaba a `scene.notifyDestinationRejected(reason)` con cualquiera
  de ellos. Si el destino se acababa de fijar con «Caminar hasta aquí», un
  rechazo cardinal lo marcaba como `unreachable` y lo borraba antes de enviarlo.
- Además, la prueba leía `destination-status` sin esperar a que React pintara el
  estado nuevo; el texto anterior («No se puede caminar hasta ahí») podía
  leerse como desenlace de la nueva intención.
- Correcciones:
  - `apps/web/src/game/movementClient.ts`: nueva opción
    `onDestinationRejected`, invocada solo por `travelTo`, `#pumpDestination` y
    `cancelTravel`. `onRejected` sigue avisando de todos los rechazos para el
    estado de la conexión.
  - `apps/web/src/game/GameView.tsx`: solo `onDestinationRejected` llama a
    `notifyDestinationRejected`.
  - `apps/web/src/game/movementClient.test.ts`: regresión que verifica que un
    `422 blocked` cardinal no dispara el rechazo de destino y que un rechazo del
    destino sí lo dispara.
  - `tools/e2e/run.mjs`: tras pulsar «Caminar hasta aquí» se espera el estado
    nuevo «Caminando» antes de leer el desenlace.

### 2.3 `notifications-lab`: TTL de 60 ms contra el reloj real

- La prueba insertaba una notificación con `ttlMs: 60` y esperaba que una
  consulta `expires_at > now()` la encontrara visible. Bajo carga, la consulta
  podía empezar después de 60 ms y la notificación ya caducaba: es una carrera
  del laboratorio, no un defecto del TTL.
- El primer arreglo de #173 mantuvo el TTL de 60 ms para la rama «visible» y
  falló otra vez en `main` (`527fbcda`, job E2E del run `53045407401`): entre el
  `INSERT` y el `list` podían pasar más de 60 ms. La comprobación de visibilidad
  no puede depender del reloj real.
- Corrección definitiva (`tools/notifications-lab/run.mjs`): el TTL de 60 ms se
  verifica en la fila con `SELECT` (`expires_at − created_at = 60 ms`), sin
  consultar la lista. La rama `visible → caducada → purgeExpired` usa otro aviso
  con TTL de 1 h y fuerza la caducidad con un `UPDATE` que fija `expires_at` en
  el pasado. Ninguna de las dos ramas depende de una espera real.

### 2.4 Smoke E2E remoto: dos `503` sin recurso identificable (2027-01-02)

- Run `53308003681` (despliegue de `main@61009d39` en staging): el gate de
  derechos, el build, el upload de 49 archivos, el smoke HTTP y
  `verify-deployed-bundle` pasaron. El run quedó en `failure` porque el paso
  «Smoke E2E remoto» registró dos errores de consola en el viewport `1280x720`:
  `Failed to load resource: the server responded with a status of 503 ()`.
- El mensaje de consola de Chromium no incluye la URL, y el artifact del
  despliegue (`18470156441`) solo contenía capturas y `deploy.log`. Sin la URL
  no se puede distinguir entre el Worker, el backend de Render y un asset: no se
  identificó el recurso y no se atribuye a una causa concreta.
- Corrección de diagnóstico (no de umbral): `tools/e2e/remote.mjs` registra
  ahora cada respuesta `>= 400` y cada petición sin respuesta con método, ruta
  sin query ni fragmento, estado y tipo de recurso, en el log del job y en
  `artifacts/e2e-remote/<run>/network-<viewport>.json`. El saneado vive en
  `tools/e2e/network-log.mjs` con pruebas en `tools/e2e/network-log.test.mjs`
  (`npm run test:tools`): nunca se guardan query, fragmento, cabeceras, cookies,
  cuerpos ni credenciales, y los segmentos de ruta largos se redactan.
- La exigencia no se relaja: cualquier respuesta `5xx` hace fallar el smoke con
  la lista de recursos afectados, y la aserción de errores de consola sigue
  ignorando solo el `401` esperado de `/auth/session`.
- `net::ERR_ABORTED` en `/public/*` es normal: son peticiones en vuelo que la
  navegación siguiente cancela. Se registran para poder descartarlas con datos.

## 3. Pruebas de estabilidad

- `tools/e2e/run.mjs` se ejecuta completo en cada PR en `e2e-browser.yml`.
- Para demostrar estabilidad se repiten ejecuciones consecutivas del flujo de
  navegador sobre el mismo SHA y se registran los resultados. No se usa un
  reintento como sustituto de una ejecución verde.
- Las pruebas unitarias y de laboratorio se pueden repetir sin tiempos reales:
  `npx --workspace @nemesis/web vitest run src/game/movementClient.test.ts` y
  `npm run test:notifications` (con `NEMESIS_TEST_PG_URL` o PostgreSQL embebido).
