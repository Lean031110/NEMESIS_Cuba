# Estado de integración de assets

Actualizado: 2026-12-23. La presencia de un recurso en la galería no equivale
por sí sola a integración; esta tabla refleja el código real de la rama.

## Integrado en Phaser

| Recurso | Consumidor | Comprobación |
|---|---|---|
| `terrain-caribbean-v002` | `apps/web/src/game/territory/drawTerritoryScene.ts` | Textura `game:terrain` y frames desde JSON; fallback a `Graphics` si falta el PNG |
| `props-urban-v002` | `drawTerritoryScene.ts` | Palmas, farola, tendedera, cajas, carrito y dominó usan frames por `id`; fallback geométrico |
| `buildings-community-v002` | `drawTerritoryScene.ts` | Fachada por arquetipo y parque desde atlas; profundidad por pies; fallback geométrico |
| `characters-citizens-v002` | `actor.ts`, `NeighborhoodScene.ts` | NPC desde atlas PNG con idle y caminata por dirección; el jugador compone la apariencia confirmada por el servidor |
| `vehicles-cuban-v001` | `drawTerritoryScene.ts` | Almendrón en orientación este/oeste para decoración de vehículos |

Carga y diagnóstico: `apps/web/src/game/sceneAssets.ts` precarga cada imagen y su
JSON una sola vez, registra fallos en `scene.load` y publica
`canvas.dataset.assetsLoaded` / `assetsFailed`. `textureAtlas.ts` añade los
frames con nombre estable a partir de los metadatos reales.

Fallback: si un PNG, su JSON o un frame no está disponible, la función
correspondiente usa el dibujo geométrico anterior. La escena no se rompe.

## Preparado, no integrado todavía

| Recurso | Motivo |
|---|---|
| `interiors-furniture-v001` | No existe aún escena interior jugable en el barrio piloto |
| `effects-ambient-v001` | No se activaron capas de clima/partículas en el piloto |
| `ui-icons-v001` | La interfaz usa el sistema compartido `packages/design-system/Icon.tsx`; falta sustituir los iconos SVG por la familia PNG sin romper E2E |

## Evidencia visual

- `docs/art/evidence/gallery-360x640.png`, `gallery-390x844.png`,
  `gallery-768x1024.png`, `gallery-1280x720.png`, `gallery-1366x768.png`:
  catálogo completo sin desbordamiento ni imágenes rotas en los cinco
  viewports.
- `docs/art/evidence/gallery-detail-tileset-3x3.png` y
  `gallery-detail-animation.png`: ficha técnica con repetición 3×3 y
  reproducción de animación.
- `docs/art/evidence/game-phaser-360x640.png`,
  `game-barrio-dentro-360x640.png`, `game-phaser-1366x768.png` y
  `game-barrio-dentro-1366x768.png`: escena Phaser real del E2E con los activos
  generados pintados en el barrio piloto.
- La comprobación automática de la galería es `node
  tools/assets-gallery/visual-check.mjs`; la del juego es el paso
  `escena-phaser` de `tools/e2e/run.mjs`, que exige 5 recursos cargados y
  ninguno fallido.

## Pendiente de revisión

- Todos los recursos nuevos están en `draft`, con `redistribution=false` y
  `licenseStatus=owner-review-required`. La validación técnica no es aprobación
  legal ni artística.
- Pruebas visuales en dispositivo táctil modesto real.
- Perfiles de rendimiento en teléfono físico.
