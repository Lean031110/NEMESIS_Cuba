# Sistema de interiores

Actualizado: 2026-12-29. Documenta el sistema reutilizable de interiores
explorables de NÉMESIS CUBA (fase 2 del barrio), integrado en `main` mediante
#155 (squash `d1a0ccd5`). El alcance es el barrio, no los 168 municipios.

## Visión general

- `apps/web/src/game/interiors/interiorTemplates.ts` es un módulo puro (sin
  Phaser) con las plantillas, el mobiliario, las colisiones, las rutas y las
  puertas del barrio.
- `apps/web/src/game/interiors/InteriorScene.ts` es la escena Phaser que se
  lanza encima del barrio. El barrio se pausa, no se destruye: se conservan
  posición confirmada, cámara, NPC y selección del lugar.
- `NeighborhoodScene.ts` calcula las puertas desde la geometría real de los
  edificios (`enterableDoors`), las marca con el frame `door` de
  `ui-icons-v001` (o un rectángulo si falta el atlas) y expone `nearDoor`.
- `GameView.tsx` muestra el botón `door-action` cuando el jugador está a menos
  de 30 px de una puerta y la tecla E también entra. Dentro muestra
  `interior-hud`, `interior-label`, `interior-action` (si hay un objeto al
  alcance) e `interior-exit`.
- `WorldApp.tsx` conecta las acciones del interior con contratos existentes:
  `economy` abre la app de Economía y `rest` llama a la acción de descanso.

No hay cambios en el contrato del servidor: el interior es una capa local de
exploración; la posición del jugador en el barrio no cambia al entrar ni al
salir.

## Plantillas

| Plantilla | Dimensiones | Suelo | Interactuable |
|---|---|---|---|
| `bodega` | 20×14 celdas (640×448 px) | `commercial-tile` | Mostrador → app `economy` |
| `mercado` | 20×14 celdas | `commercial-tile` | Mostrador → app `economy` |
| `consultorio` | 16×12 celdas | `commercial-tile` | Consultorio («Consultar el expediente») → app `profile` |
| `escuela` | 18×12 celdas | `interior-wood` | Pupitre del aula («Revisar las tareas») → app `missions` |
| `casa` | 16×12 celdas | `interior-wood` | Cama («Descansar en la cama») → `rest` (llama a `api.rest()`) |

La recepción del mercado es mobiliario sin acción: no es un interactuable.
Cada plantilla tiene exactamente un interactuable real.

Cada plantilla define muro de 32 px, vano de salida de 64 px centrado abajo,
punto de entrada, lista de muebles del atlas `interiors-furniture-v001`
(posición, huella y colisión), interactuables con radio y etiqueta, y color de
pared. Los 24 muebles del atlas se usan al menos una vez.

El suelo se estampa con los frames reales del tileset de terreno
(`interior-wood` / `commercial-tile`) en una `RenderTexture`; si falta el
atlas, se pinta un suelo plano con cuadrícula. Los muebles se dibujan con su
frame real, pivote en los pies (`28/32` de la celda de 32×32) y profundidad por
el borde inferior (`footDepth(y)`); si falta el frame, se dibuja un bloque
geométrico con la huella real. Los muros se dibujan por encima del borde
superior.

## Ciclo de vida y HUD

- `InteriorScene.create()` construye la sala y publica **de inmediato** el
  estado inicial `{ templateId, label, nearby: null }` mediante `onState`.
  React monta así `interior-hud`, el nombre del interior y el botón de salida
  aunque el jugador todavía no esté cerca de ningún mueble. Antes de este
  arreglo, `nearby` seguía en `null` sin ninguna emisión y el HUD no aparecía
  (fallo real del E2E en 360×640, run 51829846955).
- `#publishState` deduplica por `nearby`: no hay emisiones repetidas mientras
  el objeto cercano no cambie. Tras `shutdown`, las emisiones y las acciones
  se ignoran y no actualizan React sobre una escena destruida.
- `shutdown` libera el atlas interior (`releaseInteriorAssets`) y olvida los
  frames preparados (`forgetAtlas`) para que una reentrada registre los frames
  sobre la textura nueva. Elimina además el listener `pointerdown`, las teclas
  y el diagnóstico del canvas (`interior`, `interiorAssetsLoaded`,
  `interiorAssetsFailed`, `interiorX`, `interiorY`), y emite `onState(null)`.
- La entrada y la salida se orquestan con `interiorSession.ts`
  (`openInteriorScene` / `closeInteriorScene`): `pause('Neighborhood')` +
  `run('Interior', datos)` al entrar, `stop('Interior')` +
  `resume('Neighborhood')` al salir. El barrio nunca se reinicia ni se
  destruye, así que se conservan posición confirmada, cámara, NPC y selección
  del lugar.
- El reloj global (`worldClock.ts`, `useWorldClock`) vive fuera de Phaser y
  no depende del estado de la escena exterior: la pausa de `Neighborhood` al
  entrar en un interior no lo detiene ni lo reinicia. Tampoco hay
  compensación temporal por personaje.
- Al abrir una app desde un interior (por ejemplo Economía en el mostrador) y
  volver al mundo, el interior sigue abierto y la posición confirmada no
  cambia; salir después devuelve al barrio con el mismo lugar seleccionado y
  la misma posición. Mientras Mundo no está activo (`active=false`),
  `InteriorScene.setSuspended(true)` suspende teclas, puntero, interacciones,
  salida y movimiento, limpia las teclas pulsadas y conserva escena, posición
  y estado; al volver a Mundo se reanuda sin reiniciar la escena.
- La siesta es autoritativa: `InteriorScene.setResting(true)` bloquea el
  movimiento manual, descarta la ruta BFS pendiente y el botón de acción, sin
  tocar el reloj global. La salida por botón o Escape sigue disponible. El
  movimiento solo vuelve cuando el estado del servidor confirma el fin de la
  siesta (`siesta` deja de estar activa).
- Antes de abrir el interior, si hay una ruta exterior activa, se cancela en el
  servidor con `cancelTravel` y se espera su confirmación
  (`openInteriorAfterRouteCancel`). Si la cancelación no se confirma, el
  interior no se abre. El servidor avanza las rutas con tiempo real: pausar
  Phaser no cancela una ruta y el cliente nunca inventa una posición.

## Movimiento y colisiones

- Radio del jugador: 7 px. Se colisiona contra paredes y contra la huella de
  los muebles con `collision=true`; los muebles sin colisión se pueden rodear.
- Teclado: WASD o flechas. Táctil/ratón: clic o toque en una celda transitable;
  se calcula una ruta BFS (`findInteriorPath`) y se sigue con resolución de
  colisiones real. Al chocar contra un eje, el otro sigue deslizando
  (`moveInInterior`).
- `findInteriorPath` no redondea a ciegas: exige que origen y destino sean
  caminables, resuelve cada uno a la celda transitable más cercana con un
  segmento recto transitable (`isWalkableSegment`), comprueba cada arista de la
  rejilla y comprueba conectividad real. Una posición caminable junto al borde
  de un mueble (por ejemplo `(430, 307)` en la bodega) produce una ruta válida
  que nunca cruza muebles ni paredes; un destino bloqueado o desconectado
  devuelve `null`.
- La cámara sigue al jugador con zoom 1.4 y límites en el tamaño de la sala.
- Salir: botón `interior-exit`, tecla Escape o cruzar el vano de salida
  (`exitTriggered`). Al salir se detiene `Interior` y se reanuda `Neighborhood`
  con el jugador en la misma posición y el mismo lugar seleccionado.

## Acciones reales

- `interact()` (tecla E o botón `interior-action`) ejecuta la acción del
  interactuable más cercano dentro de su radio: `{kind:'app', app}` abre una
  app existente del teléfono; `{kind:'rest'}` llama al descanso existente.
- No hay botones ni animaciones ficticias: si el jugador no está cerca de un
  objeto con contrato, no hay acción disponible.
- El estado del actor dentro del interior usa `walk`/`idle` reales y respeta
  `prefers-reduced-motion` (sin animación de caminata).

## Carga, rendimiento y fallback

- `preloadInteriorAssets` solicita `game:interiors` y su JSON solo al entrar.
- `releaseInteriorAssets` (en `shutdown` de la escena) elimina textura y
  metadatos del mobiliario; el terreno y el resto del mundo siguen cargados.
- Diagnóstico en el canvas: `interior`, `interiorAssetsLoaded`,
  `interiorAssetsFailed`; en el mundo: `doors`.
- Si el atlas de mobiliario falta, el interior sigue siendo jugable con el
  fallback geométrico y las colisiones reales.

## Pruebas

- `interiorTemplates.test.ts`: correspondencia de los 24 muebles con el atlas,
  entrada/salida/interacciones alcanzables, paredes y colisiones, deslizamiento,
  contratos de acción, puertas del piloto (5, sin delegación ni parque), radio
  y desempate determinista, frames de suelo con píxeles opacos y orden de
  profundidad.
- `InteriorScene.test.ts`: ciclo de vida real de la escena con dobles de
  Phaser: estado inicial en las cinco plantillas, HUD inmediato sin muebles
  cerca, botón de salida disponible al entrar, movimiento con teclado y toque
  (BFS), paredes y mostrador con colisión, interacción de cada plantilla con
  su acción, salida por botón/Escape/vano, liberación del atlas al salir,
  recarga con frames al reentrar, tres ciclos de entrada/salida sin listeners
  ni emisiones duplicadas y ningún callback después de apagar.
- `interiorTemplates.test.ts` (ampliado): BFS con `(430, 307)`, posiciones
  fraccionarias, límites de habitación, destinos bloqueados, fuera de límites y
  zona desconectada; cada ruta se valida punto a punto y por segmentos.
- `InteriorScene.test.ts` (ampliado): suspensión al abrir otra app (E, WASD,
  puntero e interacción ocultos no ejecutan nada; al volver, la misma posición
  y las acciones funcionan) y siesta autoritativa (sin movimiento manual, sin
  ruta BFS residual, salida disponible, reanudación al confirmar el fin).
- `interiorSession.test.ts`: pausa de `Neighborhood`, arranque de `Interior`,
  reanudación al salir, recuperación si falla el arranque y cancelación
  confirmada de la ruta exterior antes de abrir, sin reiniciar la escena
  exterior ni tocar su estado.
- `worldClock.test.ts` (ampliado): el reloj global sigue avanzando durante la
  estancia en un interior y tras volver al barrio, sin reiniciarse.
- `assetInteriors.test.ts`: frames registrados en Phaser, píxeles opacos,
  fallback sin atlas, carga perezosa y liberación que conserva el terreno.
- `tools/e2e/run.mjs` (paso `interior-bodega`, Chromium real en cinco
  viewports): entra en la bodega, comprueba HUD inmediato, atlas cargado y
  posición de entrada, captura `interior-bodega.png`, sale conservando
  posición/contexto, reentra, camina con teclado hasta el mostrador, abre
  Economía, vuelve al mundo con el interior abierto y la posición intacta, y
  sale al barrio; guarda `interior-bodega-trace.json` con las transiciones.
  En CI (run `51956244301`, HEAD `c619dfd5`) el E2E real terminó en `success`
  en los cinco viewports y cada uno dejó `interior-bodega.png` y su traza
  completa (misma posición antes de entrar, al salir, tras Economía y al
  volver al barrio). El run `51980536472` (HEAD `386609fb`) repite el
  `success` en los cinco viewports y añade el paso `app-oculta`: con Chat
  abierto y el interior detrás, E, WASD y un clic no ejecutan acción ni mueven
  al jugador; al volver a Mundo siguen la misma posición, la escena y la
  acción del mostrador. El run `52132050599` (HEAD `ea6f3a99`), con la
  corrección del bombeo de movimiento (`a66cd6cf`) y pasos E2E confirmados
  (`ea6f3a99`), termina igualmente en `success` en los cinco viewports y su
  artefacto confirma `app-oculta` con `before = after`, posición exterior
  conservada y acción del lugar activa tras salir; CI, PostgreSQL 17/18, P1,
  P2 y Economía quedaron en `success` en ese mismo HEAD.

## Relación con UX-001 (#138)

La especificación UX-001 es una PR independiente y no se afirma implementada
por este trabajo. El sistema de interiores ya es compatible con ella: el mundo
ocupa la superficie principal, el HUD de interior es una barra compacta dentro
de la misma escena sin carcasa de teléfono alrededor del mundo, y el centro de
aplicaciones sigue siendo una superficie independiente cuyo estado
(`active`) no destruye el mundo ni el interior abierto. No se duplican
navegación ni estado: el interior vive dentro de `GameView` y reutiliza
`onNavigate`/`onRest` de `WorldApp`.

## Límites conocidos y siguientes pasos

- El mobiliario no es interactivo salvo los objetos con contrato declarado.
- No hay interiores para delegación ni parque.
- No hay capa de sonido, clima interior ni multijugador dentro del interior.
- Las mediciones en teléfono Android físico siguen pendientes; ver la guía de
  hardware modesto en `docs/art/ASSET_SYSTEM_FINALIZATION_PLAN.md`.
