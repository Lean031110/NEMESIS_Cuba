# Primer barrio jugable — Barrio Primer Encuentro

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:5ae8d7b5a4acf72fcc4d4cac2ee493620f7fb0b93c6d725a0d1dca48fc56be2a -->

**Estado:** barrio `TEST_ONLY`. El movimiento por destino y la cámara de
#110 están en `main` desde `30b8731`; #114 incorporó el reloj continuo.
La revisión del renderizador se valida por separado.


<!-- /coderabbit-ai-generated:v1 -->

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

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:7c13d8c45bcfddee478f3803bd0322c89bdf86afff3b123310a3c86313acd0b8 -->

El contrato cardinal P2 sigue disponible para WASD/flechas. El mecanismo
principal es el destino (NC-103), versionado en
`0031_player_destination_route.sql`. La referencia temporal sigue
`0032_continuous_world_clock.sql`.


<!-- /coderabbit-ai-generated:v1 -->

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

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:0cfa010579d14aeb62bb48a65f1f934a03803976c40251796e302f7bb5b575b4 -->

## Descanso y movimiento (NC-102)

`LifeStore.startSiesta` y las dos órdenes de movimiento comparten un bloqueo
de transacción PostgreSQL por mundo y jugador. Una ruta activa impide iniciar
el descanso (`409 movement_active`): llegar y consultar la posición, o cancelar
primero. Durante la ventana de descanso el servidor rechaza nuevas órdenes
con `422 invalid_move`, motivo `resting`, sin consumir secuencia. La repetición
de una orden ya aceptada conserva su respuesta idempotente. No cambia el esquema.

La escena mantiene el mapa, consultas y reloj visibles bajo una tarjeta con
progreso. El contador usa la ventana de la API y el reloj local solo como
orientación; un desfase del dispositivo puede alterar la cuenta visible.
Al agotarse, muestra «Confirmando…» hasta recibir la vida actualizada. Solo
esa respuesta habilita el movimiento y actualiza la energía. Cambiar de
aplicación sin red conserva la referencia monotónica de la hora mundial.

Reproducir con `npm run test:game` y `npm run test:pg-p2` tras compilar.
En Mundo, descansar, abrir Chat y regresar sin red. Probar teclado y toque,
esperar el final y reconectar: la posición debe ser idéntica y debe
desaparecer el panel al confirmar.

## Cámara (NC-105)

<!-- /coderabbit-ai-generated:v1 -->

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

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:7498c5db11da51b58b76da53ec9ec8e3bc4d6dacaf5c945d4228827e46187ad7 -->

## Cliente Phaser y ciclo de vida

1. `PhoneShell` conserva una instancia de `WorldApp` desde la primera entrada
   a Mundo. `GameView` se importa en diferido bajo Suspense y el límite de
   errores compartido. El HUD es DOM; el zoom solo transforma la cámara.
   Al ocultarse Mundo se omiten las actualizaciones de escena y las entradas.
   Al desmontar se destruyen juego y cliente. El reloj del servidor no depende
   del bucle de Phaser.
2. `territory/playableScenes.ts` verifica formato, hash y escenas del paquete
   generado. `pilotScene.ts` coteja límites, obstáculos y lugares con el dominio.
   El paquete incluye únicamente `barrio-primer-encuentro`, de 24 000 × 16 000
   miliunidades a 0,04 px por unidad. Se carga el paquete completo; no hay
   streaming entre municipios ni contrato de transferencia de jugador entre zonas.
3. `drawTerritoryScene.ts` pinta las superficies (0–3). La guía de ruta y
   los indicadores de suelo van encima. Fachadas, objetos y actores comparten
   una banda de profundidad por apoyo vertical desde 4 hasta antes de 9. Los
   marcadores de lugar quedan por encima. La decoración no altera colisiones.
4. `actor.ts` genera atlas de prueba de 20 × 32 px por celda. Cada camiseta
   reutiliza una textura con cuatro filas de orientación y tres poses por fila.
   El pivote es el centro inferior. `presentation.ts` usa reposo y paso
   alterno sin alterar la posición; con movimiento reducido salta a la
   confirmación sin alternar pasos. Los NPC reciben posiciones discretas y
   muestran nombre/actividad al seleccionarlos. Falta arte aprobado para poses
   de interacción, asiento y sueño, vehículos móviles e interiores.
5. El servidor devuelve la ruta completa. El cliente dibuja solo el resto,
   diferencia petición de aceptación e interpola distancia sobre esa misma
   ruta con `positionAlongRoute`. Un cambio de ruta o corrección sin tramo
   compartido adopta el snapshot confirmado. El HUD y la proximidad no usan
   la interpolación. La cámara libre usa los límites nativos de Phaser,
   relativos al centro con zoom.
6. `worldClock.ts` proyecta la lectura de la API en el reloj monotónico local
   para mostrar la hora de La Habana. Al volver a Mundo, recuperar visibilidad
   o conexión se solicitan lecturas nuevas. El cliente limita la espera HTTP
   con el tiempo de espera compartido y no persiste posiciones locales.

### Diagnóstico

Ejecutar `npm run test -w @nemesis/web`, `npm run build` y `npm run test:e2e`
con los requisitos de la guía local. En Mundo, inspeccionar
`document.querySelector('.game-canvas canvas').dataset`: `sceneFps` mide
actualizaciones de escena por segundo y `actors` cuenta jugador y vecinos.
No son fotogramas presentados por la GPU ni consumo de batería.
En Chromium 158 de escritorio virtual (1280 × 720, canvas 960 × 640), una
prueba sintética de dibujo en el barrio, tras 1,5 s de calentamiento, midió
300 intervalos en 5009,3 ms con 50 actores y 299 en 4992,3 ms con 100.
El p95 de intervalo fue de 17,3 y 17,2 ms respectivamente. No incluye IA,
red ni simulación de esos actores y no acredita dispositivos físicos.

## Pruebas


<!-- /coderabbit-ai-generated:v1 -->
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

## Assets visuales del piloto (2026-12-23)

`NeighborhoodScene` precarga los atlas PNG reales (`sceneAssets.ts`) y
`drawTerritoryScene` dibuja terreno, calles, parques, fachadas, props y
vehículos usando los frames declarados en los JSON (`textureAtlas.ts`). Si un
archivo o frame falta, cada capa conserva el dibujo geométrico anterior; el
diagnóstico queda en `canvas.dataset.assetsLoaded` y `assetsFailed`.

El terreno se construye con autotiling real (`terrainAutotile.ts`): cuadrícula
de celdas, prioridad de materiales y máscaras de borde 0–15 estampadas en una
`RenderTexture`; las calles se ajustan a celdas reales con acera a ambos lados.
La farola del piloto usa el frame PNG `street-lamp`. El alcance exacto por
familia (integrado, parcial, preparado) está en
`docs/art/ASSET_INTEGRATION_STATUS.md` y en `integrationNotes` del manifiesto.

`actor.ts` usa el atlas PNG de ciudadanos para los NPC y compone en tiempo de
ejecución la apariencia confirmada por el servidor (`composeAvatar`) para el
jugador. La cuadrícula es 16×24 con pivote en los pies y escala entera 2×. Los
NPC conservan la columna fija de reposo según su orientación y caminan con 4
frames por dirección; los estados preparados de interactuar, sentarse y usar el
teléfono no se activan mientras no exista la acción real de juego. El
movimiento reducido desactiva la animación.
Los marcadores, el HUD, la autoridad del servidor y la cámara no cambian.
El paso `escena-phaser` de `tools/e2e/run.mjs` exige que el canvas tenga
`assetsLoaded=7`, `assetsFailed=none` y `doors=5` además de una escena real
pintada.

## Interiores explorables (fase 3)

El barrio incluye puertas reales en los cinco edificios con interior (bodega,
mercado, consultorio, escuela y casa). Al acercarse a una puerta (≤ 30 px) se
debe ofrecer `door-action` o pulsar E. Dentro, `InteriorScene` carga de forma
perezosa `interiors-furniture-v001` y publica el estado inicial en `create()`
para que el HUD (`interior-hud`) aparezca de inmediato, incluso lejos de los
muebles. Se camina con WASD/flechas o tocando el suelo (BFS), se colisiona con
paredes y muebles, y se interactúa en el mostrador (bodega y mercado →
Economía), el consultorio (Perfil), el pupitre de la escuela (Misiones) y la
cama de la casa (descanso). La recepción del mercado no tiene acción. Se sale con el
botón `interior-exit`, Escape o el vano; el barrio se reanuda con la misma
posición confirmada y el mismo contexto. El reloj global sigue avanzando
durante el interior.

El paso `interior-bodega` de `tools/e2e/run.mjs` recorre ese flujo completo en
los cinco viewports y guarda `interior-bodega.png` e
`interior-bodega-trace.json`. En CI (run `51956244301`, HEAD `c619dfd5`) el
recorrido real terminó en `success` en 360×640, 390×844, 768×1024, 1280×720 y
1366×768. El run `52132050599` (HEAD `ea6f3a99`) repite el `success` en los
cinco viewports, con `app-oculta` sin movimiento ni acción y la posición
exterior conservada; detalle técnico en `docs/art/INTERIORS_SYSTEM.md`.
