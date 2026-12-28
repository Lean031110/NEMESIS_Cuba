# Estado de integración de assets

Actualizado: 2026-12-24. La presencia de un recurso en la galería no equivale
por sí sola a integración; esta tabla refleja el código real de la rama y los
estados honestos de `tools/assets-gallery/manifest.json`.

Estados: `produced`, `validated`, `partially-integrated`, `integrated`,
`prepared`, `approved`. Ningún recurso está en `approved`: todos siguen en
`draft`, `licenseStatus=owner-review-required`, `embeddedDistribution=true`,
`standaloneRedistribution=false` y `distributionReady=false`.

## Parcialmente integrado

### Terreno (`terrain-caribbean-v002`)

`buildTerrainGrid` + `terrainAutotile.ts` construyen la cuadrícula (30×20 celdas
de 16 px a escala 2), eligen centro o máscara 0–15 y estampan en una
`RenderTexture`. Cada máscara recortada lleva una capa inferior opaca del
material vecino para que el PNG real no deje huecos. Hay fallback `Graphics` si
falta el atlas.

De las 15 familias del atlas, 6 están integradas en las escenas actuales:

| Estado | Familias |
|---|---|
| `integrated` | `grass`, `dirt`, `sidewalk`, `asphalt` (barrio urbano); `water`, `sand` (plantilla costera `costa-sintetica`) |
| `prepared` | `shore`, `curb`, `cobblestone`, `path`, `patio`, `hydraulic`, `commercial-tile`, `interior-wood`, `garden` |

El estado por familia está en los metadatos del atlas (`families[].integrationStatus`)
y en `TERRAIN_FAMILY_STATUS`; `terrainAutotile.test.ts` comprueba que ninguna
familia sin consumidor figure como integrada. Pruebas: `terrainAutotile.test.ts`,
`assetConsumers.test.ts`.

| Recurso | Consumidor | Alcance real | Pendiente |
|---|---|---|---|
| `props-urban-v002` | `drawTerritoryScene.ts`, `decorationSprites.ts` | 7 de 32 frames en el piloto: `palm-large`, `palm-small`, `street-lamp`, `laundry-line`, `crate`, `market-stall`, `domino-table`. La decisión real la toma `decorationSpritePlan` | 25 props producidos y validados sin consumidor en la escena actual |
| `buildings-community-v002` | `drawTerritoryScene.ts` | 7 de 23 prefabs en el piloto: bodega, consultorio, escuela, mercado, casa, delegación y parque; el resto son 15 arquetipos y 8 diseños de vivienda con huella, ancla y pivote | 16 prefabs preparados; sin piezas modulares separadas ni variantes provinciales |
| `characters-citizens-v002` | `actor.ts`, `actorState.ts`, `NeighborhoodScene.ts` | `idle` direccional con 2 poses propias por orientación (S: 0–1, N: 23–24, E: 25–26, W: 27–28) y `walk` con 4 frames por dirección; el jugador compone su apariencia con `composeAvatar` | `interact`, `sit` y `phone` preparados sin estado de juego que los active |
| `vehicles-cuban-v001` | `drawTerritoryScene.ts` | 3 almendrones decorativos estáticos en orientaciones este/oeste (columnas 1 y 3); `decorationSpritePlan` decide el frame | Sin colisión, sin mecánica de conducción y sin el resto de 7 modelos ni orientaciones norte/sur |

Cada recurso parcial tiene `integrationNotes` en el manifiesto y pruebas que
mencionan el recurso. `assetConsumers.test.ts` ejecuta los consumidores reales
sobre los JSON y PNG del catálogo: registra frames en la textura Phaser,
verifica píxeles visibles, cobertura sin huecos, posiciones, profundidad y
fallbacks cuando falta el recurso. El validador rechaza un estado integrado o
parcial sin consumidor o sin prueba real.

## Preparado, no integrado todavía

| Recurso | Motivo | Qué falta para integrarlo |
|---|---|---|
| `interiors-furniture-v001` | No existe escena interior jugable en el barrio piloto | Sistema de interiores/plantas y mobiliario interactivo |
| `effects-ambient-v001` | No hay capas de clima o partículas activas | Un consumidor de ambiente que las active y las pruebe |
| `ui-icons-v001` | La UI usa `packages/design-system/Icon.tsx` | Sustituir los iconos SVG por la familia PNG sin romper E2E ni accesibilidad |

## Históricos sin integrar

Los cuatro SVG de legado (`generated-ground-tileset-v001`,
`generated-urban-props-v001`, `generated-cuban-buildings-v001`,
`generated-citizens-v001`) están en `draft` y `not-integrated`; se conservan
como referencia, no son autotiles, prefabs ni animaciones aprobadas.

## Carga, fallback y diagnóstico

`apps/web/src/game/sceneAssets.ts` precarga cada imagen y su JSON una sola vez,
registra fallos en `scene.load` y publica `canvas.dataset.assetsLoaded` /
`assetsFailed`. `textureAtlas.ts` añade frames con nombre estable a partir de
los metadatos reales. Si un PNG, su JSON o un frame no está disponible, la capa
correspondiente usa el dibujo geométrico anterior y la escena no se rompe; el
motor no registra como aprobados los recursos ausentes.

## Evidencia visual

- `docs/art/evidence/gallery-360x640.png`, `gallery-390x844.png`,
  `gallery-768x1024.png`, `gallery-1280x720.png`, `gallery-1366x768.png`:
  catálogo completo sin desbordamiento ni imágenes rotas en los cinco
  viewports.
- `docs/art/evidence/gallery-detail-tileset-3x3.png`,
  `gallery-detail-masks.png`, `gallery-detail-frames.png` y
  `gallery-detail-animation.png`: repetición de centros, máscara de transición
  con leyenda, frames individuales a 1×/2×/3× y animación en marcha.
- `docs/art/evidence/review-terrain.png`, `review-buildings.png`,
  `review-citizens.png`, `review-props.png`, `review-vehicles.png` y
  `review-interiors-effects-ui.png`: hojas de revisión por familia con tamaño
  nativo 1×, ampliaciones 2× y 3×, transparencia visible, frames/máscaras y
  captura de la escena Phaser real.
- `docs/art/evidence/game-phaser-360x640.png`,
  `game-barrio-dentro-360x640.png`, `game-phaser-1366x768.png` y
  `game-barrio-dentro-1366x768.png`: escena Phaser real del E2E.

La comprobación automática de la galería es `node
tools/assets-gallery/visual-check.mjs`; la del juego es el paso
`escena-phaser` de `tools/e2e/run.mjs`, que exige 5 recursos cargados y ninguno
fallido.

## Licencias y distribución

- `validate.mjs` comprueba la licencia canónica con `embeddedDistribution=true`
  y `standaloneRedistribution=false`, procedencia, `distributionReady`,
  estados, consumidores, máscaras PNG 0–15 (bordes y esquinas), pivotes,
  huellas, hashes, huérfanos y paridad con el registro.
- `distribution-gate.mjs` bloquea el deploy oficial (`deploy-cloudflare.yml`) y
  `npm run deploy:edge` (vía `predeploy:edge`) mientras algún recurso de
  ejecución no esté `approved` con `licenseStatus=rights-cleared`, revisor,
  fecha, evidencia, licencia y archivos reales coincidentes.
- La CI normal y las previews de QA no pasan por el gate. Staging es un entorno
  público y por eso el gate se ejecuta antes de publicar.
- La validación técnica no es aprobación legal ni artística.

## Pendiente de revisión

- Aprobación expresa del titular (`status=approved`) para cada recurso; hasta
  entonces el gate bloquea la distribución oficial.
- Pruebas visuales, memoria y FPS en teléfono Android físico.
- Revisión artística humana de los recursos preparados antes de integrarlos.
- Piezas modulares de edificios, variantes por tipología y props adicionales
  con consumidor real.
