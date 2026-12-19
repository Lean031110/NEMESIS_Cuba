# Primer barrio jugable — Barrio Primer Encuentro

**Estado:** contenido `TEST_ONLY` en `main`; el movimiento por destino y la cámara
libre de la PR Draft #110 están **IN_PROGRESS / IMPLEMENTED en la rama**, no
integrados en `main`.
**Naturaleza:** barrio ficticio de La Habana para el vertical slice. No es un
mapa real, no usa geometrías oficiales y no representa producción. `GEO-001`
sigue pendiente y el barrio no se convierte en mapa productivo.

## Qué incluye

- Geometría autoritativa en `packages/domain/src/neighborhood.ts`: dimensiones,
  aparición, obstáculos, velocidad `TEST_ONLY` y siete lugares con identidad,
  radio y app de destino.
- Escena Phaser `apps/web/src/game/NeighborhoodScene.ts` con calles, edificios,
  marcadores y seis NPC `TEST_ONLY`.
- HUD con barrio, hora local, energía/saciedad, posición autoritativa, estado del
  destino y controles de cámara.
- El teléfono conserva la lista accesible de lugares, «Elegir» y «Caminar hasta
  aquí»; las apps y botones HTML no generan órdenes de movimiento.

## Contratos de movimiento

El contrato cardinal P2 sigue disponible para compatibilidad y para WASD/flechas
como alternativa accesible. El mecanismo principal es el destino (NC-103),
versionado en la migración aditiva `0031_player_destination_route.sql` (no está
en `main`; vive en la rama de la PR #110).

### `GET /worlds/:worldId/players/me/position`

- Crea el estado en el aparición si falta.
- Si hay una ruta activa, **avanza la ruta según el reloj del servidor** y
  devuelve la posición confirmada con `route` (o `null`).
- Cabeceras `ETag`, `Cache-Control: no-store`.

### `POST /worlds/:worldId/players/me/movement/destination`

- Cabeceras obligatorias: `Authorization`, `If-Match: "<versión>"` e
  `Idempotency-Key` (8–128 caracteres seguros).
- Cuerpo: `{ "destination": { "x": entero, "y": entero }, "sequence": n }`.
  No acepta velocidad, tiempo, ruta ni posición final del cliente.
- El servidor valida mundo, principal, versión, secuencia, idempotencia, que el
  destino esté dentro del mapa y fuera de edificios, y calcula la ruta canónica
  con `findPath()` del dominio.
- Responde `200` con la posición confirmada y `route`:
  `routeId` UUID estable, `status` (`active`, `arrived`, `cancelled`,
  `replaced`), `destination`, `path`, `routeLength`, `travelled`, `remaining`,
  `startedAtMs`, `updatedAtMs`, `arrivedAtMs`.
- Un destino nuevo marca la ruta anterior como `replaced` y crea la nueva en la
  misma transacción bajo `FOR UPDATE`; el índice único parcial impide dos rutas
  activas por personaje.
- Errores: `400` cuerpo/cabeceras inválidas, `401/403`, `409` secuencia o
  idempotencia, `412` versión obsoleta, `422 invalid_move` con `blocked` o
  `out_of_bounds`.

### `POST /worlds/:worldId/players/me/movement` (cardinal heredado)

- Cuerpo `{ "direction": north|south|east|west, "sequence": n }`.
- Cancela atómicamente una ruta activa y calcula el paso con `moveWithinZone`
  y el tiempo del servidor. Se conserva la idempotencia y el control de versión
  y secuencia del contrato P2.

### `POST /worlds/:worldId/players/me/movement/destination/cancel`

- Cuerpo `{ "sequence": n }`; mismas cabeceras. Congela la ruta en el instante
  del servidor y la marca `cancelled`. No mueve al personaje después.

## Separación de estados y autoridad

- **Ruta previsualizada por el cliente:** `routePlan.ts` puede dibujar una
  propuesta con `findPath`; no confirma posición ni llegada.
- **Intención de movimiento enviada:** `movementClient.ts` / `httpMovementApi.ts`
  envían destino o dirección con versión, secuencia y clave; nunca una
  coordenada de posición final, velocidad ni tiempo.
- **Paso validado por el servidor:** en cardinal, `moveWithinZone`; en destino,
  el servidor calcula la ruta completa canónica y su avance.
- **Posición confirmada:** solo la respuesta del servidor (`x`, `y`, `version`,
  `sequence`, `updatedAtMs`) actualiza la escena y el HUD.
- **Ruta autoritativa y persistente:** `player_movement_route` guarda ruta,
  destino, estado, distancia recorrida y tiempos. Sobrevive recarga, reconexión
  y reinicio del proceso. Su avance se deriva de `startedAtMs` y del reloj del
  servidor; consultar dos veces el mismo instante no duplica avance.
- **Llegada confirmada:** el servidor marca `arrived` cuando `travelled` alcanza
  `routeLength`; el cliente solo muestra «Llegaste al destino».

No se afirma que el contrato cardinal valide una ruta completa de forma atómica:
la ruta completa se valida y persiste en el nuevo contrato de destino. El
cliente consulta el avance aproximadamente dos veces por segundo mientras hay
una ruta activa (no por frame ni por píxel).

## Progreso y atascos

`routePlan.ts` conserva la identidad estable del destino (`identity`). Un
recálculo desde otra posición cambia la firma de la ruta, pero **no reinicia**
el contador de estancamientos ni el mejor resto conocido. `routeRemaining`
proyecta la posición sobre el segmento de ruta; una ruta que rodea un edificio
sigue contando como avance y una oscilación sin reducir el resto real termina
bloqueada. `destinationTick()` ya no estima el paso con la hora del navegador:
la previsualización usa el paso continuo nominal y el servidor es la autoridad
sobre el desplazamiento permitido. En el contrato de destino, el servidor
calcula la posición con su propio reloj, incluso tras latencia, pestaña
suspendida o reinicio.

## Cámara (NC-105)

- **Seguimiento predeterminado** con `startFollow` y amortiguación 0,14; con
  movimiento reducido el encuadre es inmediato.
- **Modo libre:** botón «Cámara libre»; detiene el seguimiento y un arrastre
  (un dedo en táctil o ratón en escritorio) desplaza la cámara sin mover al
  personaje. «Seguir personaje» / «Volver al seguimiento» recentra.
- **Zoom gradual** con rueda del ratón, pellizco de dos dedos y botones −/+;
  límites 1×–3×. El zoom solo cambia presentación; no altera velocidad,
  colisiones, radios ni autoridad del servidor.
- **Gestos:** toque/clic breve fija destino; un arrastre que supera 8 px CSS o
  un pellizco nunca fija destino. Los controles HTML no llegan a Phaser.
- **Límites:** la cámara libre se acota al tamaño del mapa con el zoom actual.
- **Coordenadas:** Phaser convierte pantalla → mundo con zoom y scroll vigentes;
  el radio táctil de marcadores se divide por el zoom efectivo.
- El nivel/zoom se recuerda al abrir y cerrar el teléfono; el modo de cámara es
  preferencia local del dispositivo.

## Objetivos táctiles y accesibilidad

- No existe cruceta ni joystick permanente (`.touch-controls` retirado).
- Los marcadores tienen acierto de 44 px CSS convertido a mundo según zoom.
- Botones de cámara y lista de lugares cumplen el mínimo de 44 px; en móvil los
  controles de cámara usan el token de objetivo táctil grande.
- WASD y flechas siguen disponibles como alternativa de teclado sobre el mismo
  controlador. La lista accesible conserva selección y «Caminar hasta aquí».

## Pruebas

- `packages/domain/src/movement.test.ts`: movimiento cardinal y zona.
- `apps/web/src/game/routePlan.test.ts`: identidad estable, recálculo sin
  reinicio, oscilación, replan tras obstáculo, rechazo, rodeo legítimo, cambio
  de destino con intención pendiente y paso seguro independiente del reloj.
- `apps/web/src/game/cameraView.test.ts`: zoom gradual, rueda, pellizco,
  límites de cámara, umbral de arrastre y memoria.
- `tools/p2-movement/run.mjs`: PostgreSQL 17/18 reales; migración `0031`,
  destino, ruta persistente, llegada, idempotencia, concurrencia, sustitución
  atómica, cancelación, paso manual y recuperación en proceso nuevo.
- `tools/e2e/run.mjs`: cinco viewports con Chromium y PostgreSQL 17 reales,
  toque real en móvil, ausencia de cruceta, controles HTML sin movimiento,
  destino por toque/clic, rodeo del mercado, cámara libre/rueda/arrastre, zoom
  máximo, movimiento reducido y auditoría axe.
- **Pendiente de verificación física:** prueba manual en dispositivo táctil
  real de prestaciones modestas (Chromium no la sustituye).

**Limitación:** la prueba manual en hardware real y la aprobación de parámetros
`TEST_ONLY` (velocidad, celda, radios, límites) siguen pendientes. La
transferencia al mapa productivo depende de `GEO-001` y del registro 44.
