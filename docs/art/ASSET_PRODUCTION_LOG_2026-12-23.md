# Registro de producción — 2026-12-23

## Herramientas utilizadas

- **Node.js + `pngjs`** (dependencia ya presente en el monorepo): generación
  procedural de PNG con alfa, composición de frames y metadatos.
- **Catálogo real del proyecto**: los sprites de ciudadanos parten de
  `packages/domain/src/avatarSprite.ts` (`composeAvatar`), por lo que las
  apariencias corresponden a opciones existentes del catálogo.
- **Sin proveedores de IA en esta tanda**: no se consumieron créditos, no se
  contrataron servicios ni se usaron imágenes de terceros. Todo el arte es
  original y generado por código determinista.

## Recursos producidos

| ID | Categoría | Dimensiones | Celdas | Contenido |
|---|---|---|---|---|
| `terrain-caribbean-v002` | tilesets | 320×240 | 20×15 de 16×16 | 15 materiales: 4 centros toroidales + 16 máscaras de transición |
| `props-urban-v002` | props | 256×144 | 8×3 de 32×48 | 24 props con ancla, huella y categoría |
| `buildings-community-v002` | buildings | 256×320 | 4×5 de 64×64 | 15 arquetipos + 5 niveles de vivienda |
| `characters-citizens-v002` | characters | 384×192 | 24×8 de 16×24 | 8 ciudadanos × idle, caminar 4 direcciones, interactuar, sentar, teléfono |
| `vehicles-cuban-v001` | vehicles | 128×256 | 4×8 de 32×32 | 8 vehículos × 4 orientaciones |
| `interiors-furniture-v001` | interiors | 192×128 | 6×4 de 32×32 | 24 muebles con zona y colisión |
| `effects-ambient-v001` | effects | 128×32 | 8×2 de 16×16 | 16 efectos ligeros |
| `ui-icons-v001` | ui | 128×64 | 8×4 de 16×16 | 32 iconos de teléfono, HUD y economía |

## Pipeline

```bash
npm run build -w @nemesis/domain
node tools/asset-production/produce.mjs
node tools/assets-gallery/validate.mjs
node --test tools/assets-gallery/validate.test.mjs
```

El generador reescribe `tools/assets-gallery/manifest.json` y añade fichas
nuevas a `tools/world-content/content/assets/registry.json`; conserva los cuatro
SVG históricos y todas las fichas previas.

## Revisión visual

Los PNG producidos se inspeccionaron como imagen antes de integrarlos. Los
SVG `v001` se conservan sin cambios.

- `node tools/assets-gallery/visual-check.mjs` (Chromium real) recorrió los
  cinco viewports (360×640, 390×844, 768×1024, 1280×720, 1366×768): 12/12
  tarjetas, 0 desbordamiento horizontal, 0 imágenes rotas y 0 errores de
  consola. La ficha de terreno pintó la repetición 3×3 y la de ciudadanos
  cambió de frame al reproducir `walk-south`. Capturas en
  `docs/art/evidence/gallery-*.png`.
- `tools/e2e/run.mjs` comprueba en la escena Phaser que el canvas tiene escena
  real y que `canvas.dataset.assetsLoaded` es 5 con `assetsFailed=none`. Las
  capturas de las ejecuciones se guardan en `artifacts/e2e/` (ignorado por
  Git); las representativas se copian a `docs/art/evidence/game-*.png`.
- Las capturas del barrio muestran el terreno, las fachadas, los vehículos,
  los NPC con su atlas y el jugador compuesto sobre la escena.

## Límites

- Los recursos nuevos permanecen `draft`; el gate de derechos y la aprobación
  artística siguen pendientes.
- Interiores, efectos e iconos están producidos y validados, pero no conectados
  todavía a escenas o pantallas.
