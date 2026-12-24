# Registro de producción — atlas v002/v001

Actualizado: 2026-12-24. Este documento refleja los PNG y JSON que están en el
manifiesto y el registro canónicos del SHA revisado. Sustituye las cifras
preliminares de la primera ejecución del 2026-12-23.

## Herramientas y procedencia

- **Node.js + `pngjs`**: generación procedural de PNG con alfa, composición
  de frames y metadatos. El productor es
  `tools/asset-production/produce.mjs`.
- **Catálogo del proyecto**: los sprites de ciudadanos reutilizan
  `packages/domain/src/avatarSprite.ts` mediante `composeAvatar`; las
  apariencias derivan del catálogo de personajes existente.
- **Sin proveedor de IA ni descargas externas en esta tanda**: los atlas se
  construyen con código determinista, geometrías y paletas del repositorio.
  Esta declaración de procedencia no sustituye la revisión visual ni la
  comprobación de titularidad de los recursos heredados.

## Recursos producidos

Las dimensiones y cantidades siguientes corresponden a los PNG actuales y a
sus metadatos de atlas:

| ID | Categoría | PNG | Celdas / contenido | Peso PNG + JSON |
|---|---|---:|---|---:|
| `terrain-caribbean-v002` | tilesets | 320×240 | 20×15 celdas de 16×16; 15 materiales, 4 centros + 16 máscaras por familia | 91 452 + 9 399 B |
| `props-urban-v002` | props | 256×192 | 8×4 celdas de 32×48; 32 props con ancla, huella y categoría | 7 172 + 8 377 B |
| `buildings-community-v002` | buildings | 256×384 | 4×6 celdas de 64×64; 23 prefabs | 16 529 + 7 218 B |
| `characters-citizens-v002` | characters | 464×192 | 29×8 celdas de 16×24; 8 ciudadanos con idle, walk y estados preparados | 42 316 + 4 665 B |
| `vehicles-cuban-v001` | vehicles | 128×256 | 4×8 celdas de 32×32; 8 vehículos × 4 orientaciones | 9 122 + 5 399 B |
| `interiors-furniture-v001` | interiors | 192×128 | 6×4 celdas de 32×32; 24 muebles con zona y colisión | 2 484 + 6 858 B |
| `effects-ambient-v001` | effects | 128×32 | 8×2 celdas de 16×16; 16 efectos ligeros | 1 563 + 1 606 B |
| `ui-icons-v001` | ui | 128×64 | 8×4 celdas de 16×16; 32 iconos | 3 129 + 2 487 B |

Los cuatro SVG históricos (`generated-ground-tileset-v001`,
`generated-urban-props-v001`, `generated-cuban-buildings-v001` y
`generated-citizens-v001`) se conservan como recursos de referencia y siguen
en `draft/not-integrated`; no se contabilizan como atlas PNG actuales.

## Pipeline reproducible

```bash
npm run build -w @nemesis/domain
node tools/asset-production/produce.mjs
node tools/assets-gallery/validate.mjs
node --test tools/assets-gallery/validate.test.mjs tools/assets-gallery/distribution-gate.test.mjs
node tools/asset-production/verify-determinism.mjs
```

El productor reescribe `tools/assets-gallery/manifest.json` y
`tools/world-content/content/assets/registry.json`. La verificación de
determinismo compara 22 archivos (PNG, JSON y catálogos) y no debe producir
cambios entre ejecuciones consecutivas.

## Consumo e integración

- **Terreno**: 6 de 15 familias tienen consumidor en el autotiling actual
  (`grass`, `dirt`, `sidewalk`, `asphalt`, `water`, `sand`). Las otras
  9 familias están producidas y validadas, pero quedan `prepared`.
- **Props**: 7 de 32 frames se usan en el piloto; los otros 25 están preparados
  y no se presentan como integrados.
- **Edificios**: 7 de 23 prefabs se usan en el piloto; los otros 16 quedan
  preparados. No se declaran módulos arquitectónicos ni variantes provinciales
  verificadas.
- **Ciudadanos**: el consumidor usa reposo direccional y caminata en cuatro
  direcciones. `interact`, `sit` y `phone` están producidos, pero aún no
  tienen estados de juego que los activen.
- **Vehículos**: el piloto usa almendrones como decoración estática; todavía no
  hay conducción ni colisiones de vehículos.
- **Interiores, efectos e iconos**: están producidos y validados, pero no tienen
  consumidores activos en escenas/pantallas del piloto.

## Revisión y límites de evidencia

La galería, los validadores, las hojas de revisión y las pruebas de consumo
verifican estructura, dimensiones, hashes, metadatos, alpha, atlas y carga en
Phaser. Sus resultados no constituyen aprobación artística o legal. Todos los
recursos permanecen en `draft`, `owner-review-required` y
`distributionReady=false` hasta que exista revisión expresa y evidencia de
derechos por recurso.

Las mediciones de rendimiento disponibles son locales en Chromium headless.
No sustituyen una prueba en Android físico ni una medición de FPS/GPU en un
dispositivo modesto. No se afirma haber realizado esas pruebas.
