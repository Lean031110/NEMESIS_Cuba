# Estado de integración de assets

Actualizado: 2026-12-23. La presencia de un recurso en la galería no equivale
por sí sola a integración; esta tabla refleja el código real de la rama y los
estados honestos de `tools/assets-gallery/manifest.json`.

Estados: `produced`, `validated`, `partially-integrated`, `integrated`,
`prepared`, `approved`. Ningún recurso está en `approved`: todos siguen en
`draft`, `licenseStatus=owner-review-required`, `redistributionAllowed=false`.

## Integrado en Phaser

| Recurso | Consumidor | Evidencia |
|---|---|---|
| `terrain-caribbean-v002` | `apps/web/src/game/territory/drawTerritoryScene.ts` | `terrainAutotile.ts` construye la cuadrícula (30×20 celdas de 16 px a escala 2), pinta por prioridad y estampa centros o máscaras 0–15 en una `RenderTexture`; fallback `Graphics` si falta el PNG. Pruebas: `terrainAutotile.test.ts` (incluye simulación de cobertura sin huecos) y `assetConsumers.test.ts` |

## Parcialmente integrado

| Recurso | Consumidor | Alcance real | Pendiente |
|---|---|---|---|
| `props-urban-v002` | `drawTerritoryScene.ts`, `decorationSprites.ts` | 7 de 24 frames en el piloto: `palm-large`, `palm-small`, `street-lamp`, `laundry-line`, `crate`, `market-stall`, `domino-table`. La farola usa el PNG (`street-lamp`) tras corregir la exclusión de `lamp` | 17 props producidos y validados sin consumidor en la escena actual |
| `buildings-community-v002` | `drawTerritoryScene.ts` | 7 de 20 arquetipos en el piloto: bodega, consultorio, escuela, mercado, casa, delegación y parque, con huella, ancla y pivote en los metadatos | 13 arquetipos/viviendas preparados; sin piezas modulares separadas ni variantes regionales |
| `characters-citizens-v002` | `actor.ts`, `actorState.ts`, `NeighborhoodScene.ts` | `idle` con columna fija por orientación y `walk` con 4 frames por dirección en los NPC; el jugador compone su apariencia con `composeAvatar` | `interact`, `sit` y `phone` preparados sin estado de juego que los active |
| `vehicles-cuban-v001` | `drawTerritoryScene.ts` | 3 almendrones decorativos en orientaciones este/oeste | Sin colisión, sin mecánica de conducción y sin el resto de modelos (motocicletas, bicicletas, autos, servicio) |

Cada recurso parcial tiene `integrationNotes` en el manifiesto y pruebas que
mencionan el recurso (`decorationSprites.test.ts`, `actorState.test.ts`,
`assetConsumers.test.ts`). El validador rechaza un estado integrado o parcial
sin consumidor o sin prueba real.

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
correspondiente usa el dibujo geométrico anterior y la escena no se rompe.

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
  `review-interiors-effects-ui.png`: hojas de revisión por familia generadas
  por `tools/assets-gallery/review-sheets.mjs`.
- `docs/art/evidence/game-phaser-360x640.png`,
  `game-barrio-dentro-360x640.png`, `game-phaser-1366x768.png` y
  `game-barrio-dentro-1366x768.png`: escena Phaser real del E2E con los activos
  generados pintados en el barrio piloto.

La comprobación automática de la galería es `node
tools/assets-gallery/visual-check.mjs`; la del juego es el paso
`escena-phaser` de `tools/e2e/run.mjs`, que exige 5 recursos cargados y ninguno
fallido.

## Licencias y distribución

- `tools/assets-gallery/validate.mjs` comprueba licencia, procedencia,
  `distributionReady`, estados y consumidores; `validate.test.mjs` incluye
  pruebas negativas.
- `tools/assets-gallery/distribution-gate.mjs` bloquea el deploy oficial
  (`deploy-cloudflare.yml`) mientras algún recurso de ejecución no esté
  `approved` con evidencia. La CI normal y los previews no pasan por el gate.
- La validación técnica no es aprobación legal ni artística.

## Pendiente de revisión

- Aprobación expresa del titular (`status=approved`) para cada recurso; hasta
  entonces el gate bloquea la distribución oficial.
- Pruebas visuales y perfiles de rendimiento en teléfono físico.
- Revisión artística de los recursos preparados antes de integrarlos.
