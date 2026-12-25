# Sistema de interiores

Actualizado: 2026-12-25. Documenta el sistema reutilizable de interiores
explorables de NÉMESIS CUBA (fase 2 del barrio).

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
| `consultorio` | 16×12 celdas | `commercial-tile` | Recepción → app `economy` |
| `escuela` | 18×12 celdas | `interior-wood` | Mesa del aula → app `missions` |
| `casa` | 16×12 celdas | `interior-wood` | Cama → `rest` (llama a `api.rest()`) |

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

## Movimiento y colisiones

- Radio del jugador: 7 px. Se colisiona contra paredes y contra la huella de
  los muebles con `collision=true`; los muebles sin colisión se pueden rodear.
- Teclado: WASD o flechas. Táctil/ratón: clic o toque en una celda transitable;
  se calcula una ruta BFS (`findInteriorPath`) y se sigue con resolución de
  colisiones real. Al chocar contra un eje, el otro sigue deslizando
  (`moveInInterior`).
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
- `assetInteriors.test.ts`: frames registrados en Phaser, píxeles opacos,
  fallback sin atlas, carga perezosa y liberación que conserva el terreno.
- `tools/e2e/run.mjs` (paso `interior-bodega`, si el entorno tiene el backend y
  Chromium): entra en la bodega, comprueba diagnóstico y captura, sale
  conservando posición/contexto, reentra, camina hasta el mostrador y abre
  Economía.

## Límites conocidos y siguientes pasos

- El mobiliario no es interactivo salvo los objetos con contrato declarado.
- No hay interiores para delegación ni parque.
- No hay capa de sonido, clima interior ni multijugador dentro del interior.
- Las mediciones en teléfono Android físico siguen pendientes; ver la guía de
  hardware modesto en `docs/art/ASSET_SYSTEM_FINALIZATION_PLAN.md`.
