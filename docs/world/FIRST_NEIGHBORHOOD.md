# Primer barrio jugable — Barrio Primer Encuentro

**Estado:** IMPLEMENTED en `main`; selección e interacción de lugares verificadas en
la rama `feature/first-playable-place-interactions` (PR Draft).
**Naturaleza:** barrio ficticio de La Habana para el vertical slice. No es un
mapa real, no usa geometrías oficiales y no representa producción.

## Qué incluye

- Geometría autoritativa en `packages/domain/src/neighborhood.ts`:
  dimensiones, aparición, obstáculos y velocidad.
- Siete lugares con identidad, descripción y destino dentro del teléfono:
  bodega, consultorio, escuela, parque, mercado, casa de barrio y delegación.
- Colisiones y movimiento siguen calculándose en el servidor con
  `moveWithinZone`; el cliente solo dibuja y envía intenciones.
- Escena Phaser `apps/web/src/game/NeighborhoodScene.ts` con calles, edificios,
  marcadores, etiquetas y seis NPC `TEST_ONLY` con nombre y actividad visible.
- HUD con barrio, hora local, energía/hambre y posición autoritativa.
- La app Mundo lista los lugares y abre la app correspondiente sin crear tablas
  de instituciones ni canales artificiales.
- Los siete marcadores de la escena son interactivos y llevan a la app de su
  lugar solo cuando la posición confirmada está dentro del radio.

## API

`GET /worlds/:worldId/neighborhood`

- Exige sesión válida y mundo autorizado.
- Devuelve `id`, `name`, `municipality`, `testOnly`, dimensiones, aparición,
  obstáculos y lugares.
- `Cache-Control: private, max-age=60`.
- No acepta coordenadas del cliente.

`GET /worlds/:worldId/npcs` devuelve solo la proyección pública de los NPC
activos y visibles: nombre, lugar, posición, actividad y rutina. No expone
estado interno, memoria, objetivos ni percepciones.

## Destinos de los lugares

| Lugar | App | Motivo |
|---|---|---|
| Bodega La Esquina | Economía | Compras y canasta |
| Consultorio 28 | Perfil | Estado del personaje |
| Escuela República | Misiones | Tareas de la comunidad |
| Parque Central | Gente | Encuentro social |
| Mercado Agropecuario | Economía | Mercado estatal |
| Casa de Barrio | Chat | Conversaciones |
| Delegación Municipal | Perfil | Avisos y trámites (sin publicación oficial todavía) |

## Selección e interacción con lugares

El jugador puede seleccionar cualquiera de los siete lugares desde la escena
Phaser o desde la lista del teléfono. La selección no cambia la posición ni
abre nada por sí sola.

- **Marcadores interactivos.** `NeighborhoodScene` crea una zona sensible por
  lugar con `FIRST_NEIGHBORHOOD.places`: mismo id, mismas coordenadas y mismo
  radio que valida el servidor. `pilotNeighborhoodScene()` falla si el contenido
  de la escena deja de coincidir con el dominio, así que no existe un segundo
  catálogo de coordenadas. El marcador seleccionado se resalta y, cuando el
  jugador está dentro del radio, cambia al color de disponible.
- **Proximidad autoritativa.** `apps/web/src/game/placeInteraction.ts` calcula
  la distancia al lugar y el lugar actual con la última posición **confirmada**
  por el servidor. El borde exacto del radio cuenta como dentro. Si dos lugares
  se solapan gana el más cercano y un empate se resuelve por id.
- **Una sola fuente de posición.** `GameView` entrega a `WorldApp` cada estado
  confirmado, incluidas las reconciliaciones por conflicto de versión o de
  secuencia. `acceptConfirmedPosition` descarta respuestas con versión o
  secuencia anterior, y `AuthoritativeMovementClient` aplica la misma regla antes
  de notificar. La lectura inicial de `/players/me/position` también pasa por
  esa regla, así que el lugar mostrado no se queda obsoleto.
- **Navegación contextual.** Fuera del radio se muestra el lugar seleccionado,
  el aviso de que hay que acercarse y la acción deshabilitada. Dentro del radio
  se muestra la etiqueta real del lugar y la acción se habilita. La acción llama
  a `WorldApp.onNavigate` con el `app` canónico del lugar; no hay aplicaciones
  duplicadas.
- **Nada de teletransporte.** El cliente solo envía intenciones de movimiento.
  Ni la selección ni la interfaz modifican la posición.

| Lugar | `app` de destino |
|---|---|
| Bodega La Esquina | `economy` |
| Consultorio 28 | `profile` |
| Escuela República | `missions` |
| Parque Central | `social` |
| Mercado Agropecuario | `economy` |
| Casa de Barrio | `chat` |
| Delegación Municipal | `profile` |

## Movimiento por destino

El contrato del movimiento (docs 16 §1 y 71) no cambia: el servidor mueve, el
cliente pide. Tocar la calle solo elige un destino.

- **Destino, no posición.** `apps/web/src/game/routePlan.ts` planifica una ruta
  ortogonal con `findPath` del dominio, la misma que usa la simulación de NPC. No
  hay un segundo motor ni una segunda geometría.
- **Una intención cardinal por paso.** Cada tramo se envía como
  `{direction, sequence}` con `If-Match`; el servidor valida ruta completa,
  obstáculos, límites y tiempo antes de confirmar. La siguiente dirección se
  calcula con la posición **confirmada**, una intención a la vez.
- **Sin teletransporte.** Un destino dentro de un edificio o fuera del mapa se
  rechaza en el cliente (`blocked`, `out_of_bounds`) y no se envía nada. Un
  destino inalcanzable en el servidor devuelve 422 y no mueve al personaje.
- **Llegada.** Se da por alcanzado el destino dentro de 300 miliunidades o
  cuando el segmento del paso confirmado cruza el punto; así un paso largo no
  produce oscilación y una ruta que rodea un edificio no se confunde con la
  llegada.
- **Progreso real durante los rodeos.** El avance se mide con
  `trackRouteProgress` sobre la **ruta planificada** (`routeRemaining`), no con
  la distancia en línea recta al destino. Un recorrido que se aleja para rodear
  un edificio sigue contando como avance. Solo un plan nuevo o menos distancia
  restante reinician el contador; repetir la misma distancia restante
  (posición inmóvil o paso rechazado) suma un estancamiento y a los
  `ROUTE_STALL_LIMIT` (3) intentos el destino se corta como inalcanzable.
- **Cancelación.** Un control direccional (teclado o táctil) cancela el destino
  automático. El botón «Cancelar destino» y el de la lista de lugares hacen lo
  mismo. La decisión vive en `destinationTick()`, una función pura que la escena
  solo aplica.
- **Feedback.** La escena dibuja el aro del destino y la ruta pendiente; el HUD
  muestra «Caminando al destino», «Llegaste al destino», «Destino cancelado» o
  «No se puede caminar hasta ahí».

**Ampliación pendiente del contrato:** validar una ruta completa de forma
atómica (varios tramos en una sola operación) necesitaría una ampliación
independiente del contrato de `POST /movement`. No se simula: hoy cada paso se
valida por separado.

## Cámara

- **Seguimiento suave** con `startFollow` y amortiguación 0,14. A 1× el barrio
  completo (960 × 640 px) cabe en la escena, así que el encuadre es fijo; con
  zoom, la cámara acompaña al personaje.
- **Movimiento reducido.** Con `prefers-reduced-motion: reduce` el seguimiento
  usa amortiguación 1 (encuadre inmediato) y el zoom se aplica sin transición
  (`zoomTweenMs` = 0). La cámara sigue al personaje: no se desactiva.
- **Límites de escena.** `setBounds(0, 0, 960, 640)` impide mostrar terreno
  fuera del mapa con cualquier zoom.
- **Zoom por pasos discretos** (1×, 1,5×, 2×, 3×) con los botones − y + del HUD.
  No hay zoom continuo ni valores arbitrarios.
- **Contexto conservado.** El nivel se guarda en `cameraView.ts` y se restaura
  al volver de una app del teléfono, que desmonta y vuelve a montar la escena.
- **Selección sin saltos.** Elegir un lugar o un vecino no mueve la cámara.

## Objetivos táctiles y alternativa sin canvas

- Los controles de movimiento miden 60 × 60 CSS px en móvil (< 640 px) y 52 px
  en el resto; el mínimo general es 44 px.
- El acierto de un marcador de lugar se calcula en **píxeles CSS** (44 px de
  diámetro) y se convierte a unidades de mundo con `touchRadiusInWorld`: píxel
  CSS → píxel de escena → miliunidad, **dividido por el zoom efectivo**. Al
  ampliar, un píxel de pantalla cubre menos mundo; sin esa división el acierto
  mediría el doble o el triple y elegiría marcadores vecinos por error. El
  mismo objetivo mide 44 px CSS a 1×, 1,5×, 2× y 3×.
- En un móvil de 360 px el canvas mide unos 328 px de ancho, así que a 1× el
  radio de acierto cubre más de la mitad de la distancia entre los dos
  marcadores más próximos (Consultorio 28 y Parque Central, 2,3 km). Los dos
  objetivos de 44 px se solapan en pantalla; gana siempre el marcador más
  cercano y un empate se resuelve por id, así que el toque sigue siendo
  determinista y nunca elige un lugar lejano.
- **Alternativa DOM.** La lista de lugares del teléfono ofrece, por cada uno,
  «Elegir» (equivale a tocar el marcador, con `aria-pressed`) y «Caminar hasta
  aquí» (equivale a tocar la calle), además del acceso directo a la app. Es la
  vía accesible por teclado y lector de pantalla; el canvas es `role="img"` con
  etiqueta descriptiva.
- **Movimiento reducido.** Con `prefers-reduced-motion: reduce` no se anima el
  balanceo de los personajes, la cámara encuadra sin suavizado y el zoom cambia
  sin transición. El movimiento, el destino y los controles siguen igual.

## Qué es autoritativo y qué no

- **Autoritativo (servidor):** posición, colisiones, energía, tiempo del mundo,
  catálogo de lugares (id, nombre, coordenadas, radio, `app` y etiqueta de
  acción).
- **Derivado en el cliente:** qué lugar está seleccionado, cuál es el lugar
  actual según la última posición confirmada y si la acción está habilitada.
  Son proyecciones de estado del servidor, no decisiones de dominio.

## Límites explícitos

- No hay interiores, compra desde el mapa ni mapa nacional.
- Los NPC son simulados por el servidor; no hay economía, combate ni diálogo
  libre con ellos todavía.
- La delegación no publica avisos oficiales: falta el publicador administrativo
  y el modelo de membresías/instituciones.
- Los lugares son contenido ficticio y `testOnly`; los parámetros geográficos
  productivos siguen pendientes (`GEO-001`).
- El último paso de un destino lo decide el servidor (hasta 3 000 miliunidades):
  el cliente no puede pedir un paso más corto, así que el residuo de llegada es
  como máximo un paso del servidor. La llegada se mide por el segmento
  recorrido para que ese paso no se confunda con un fallo.
- No se crean canales de chat por cada lugar. La Casa de Barrio abre el chat
  existente; los demás lugares usan la app ya implementada.

## Pruebas

- `packages/domain/src/neighborhood.test.ts`: aparición libre, lugares fuera de
  edificios y rutas peatonales.
- `services/api/src/app.test.ts`: sesión obligatoria y contrato del barrio.
- `tools/npc-lab/run.mjs`: seis NPC, rutinas, idempotencia, dos workers,
  reinicio, aislamiento de mundos y dead-letter.
- `apps/web/src/game/placeInteraction.test.ts`: resolución del lugar por
  posición confirmada, fuera del radio, borde exacto, dos lugares próximos,
  toque con radio en píxeles CSS, selección determinista, posición nula,
  respuestas antiguas descartadas y selección/limpieza del lugar.
- `apps/web/src/game/routePlan.test.ts`: destino dentro de un edificio, fuera
  del mapa y sin posición confirmada; ruta transitable; dirección cardinal por
  tramo; sin retroceso al punto de partida; llegada por margen, por paso largo
  y sin paso real; rodeo de más de tres pasos que se aleja del destino sin
  cortarse; ruta que rodea un edificio y llega; pared que rechaza el paso;
  posición que no cambia; cancelación manual; replanificación tras un cambio de
  posición autoritativa; espera con intención pendiente.
- `apps/web/src/game/cameraView.test.ts`: niveles discretos, límites, etiqueta
  del nivel, conservación del zoom al abrir y cerrar el teléfono y ausencia de
  transición con movimiento reducido.
- `apps/web/src/game/placeInteraction.test.ts` (objetivo táctil): 44 px CSS en
  1×, 1,5×, 2× y 3× sobre 360, 390 y 1 280 px de ancho, y Consultorio 28 frente
  a Parque Central sin selección equivocada.
- `apps/web/src/game/movementClient.test.ts`: una respuesta de movimiento
  anterior no reemplaza la posición confirmada más nueva; un conflicto con una
  posición antigua tampoco reemplaza la confirmada y `onConflict` recibe la
  vigente.
- `tools/e2e/run.mjs` con navegador real, sin simular coordenadas:
  - en los cinco tamaños (360×640, 390×844, 768×1024, 1280×720 y 1366×768) se
    pulsa el marcador de los **siete** lugares en la escena Phaser y se
    comprueban su nombre, la app de destino y que fuera del radio la acción
    está deshabilitada;
  - con la bodega seleccionada se camina por la calle con las teclas, se
    comprueba «Puedes interactuar», el lugar actual y el HUD, se aleja y se
    comprueba que vuelve a deshabilitarse, y se abre Economía con la acción;
  - en los tamaños de móvil hay toque real sobre el marcador; seleccionar un
    vecino no borra el lugar elegido y el control táctil sigue confirmando el
    movimiento con el servidor;
  - se toca la calle, se comprueba que la posición no cambia al tocar, que el
    recorrido se confirma en varias intenciones de 200 y que el personaje
    termina junto al destino; un control direccional cancela el destino;
  - los botones de zoom cambian el nivel, se abre y se cierra el teléfono y el
    nivel se conserva;
  - «Elegir» y «Caminar hasta aquí» de la lista se usan con el teclado, sin
    tocar el canvas;
  - se miden los controles de movimiento (60 px en móvil, al menos 44 px en el
    resto) y los botones de la lista de lugares;
  - la auditoría axe (WCAG 2.1/2.2 AA) corre también con el jugador dentro del
    radio del lugar.
  - además corren el flujo de dos jugadores y la recarga conserva la posición
    confirmada.

**Estado:** IMPLEMENTED y verificado con pruebas locales reproducibles en la
rama `feature/first-playable-place-interactions`. Un CI en verde no sustituye la
validación funcional en cada candidato; consulta la PR para la evidencia de la
última ejecución.
