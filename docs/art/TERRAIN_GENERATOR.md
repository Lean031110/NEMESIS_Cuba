# Generador de terreno

`tools/assets/src/terrain.mjs`

## 1. Materiales

`grass`, `dirt`, `mud`, `sand`, `gravel`, `asphalt`, `pavement`, `tiles`.

Cada material tiene base, sombra, luz y acento tomados de la paleta provisional.
El detalle es específico: briznas en el césped, guijarros en la grava, grietas en
el asfalto, losas en el pavimento, junta y damero en las baldosas.

## 2. Tileable sin costuras

El ruido se calcula con coordenadas envueltas al tamaño del tile
(`tileHash(x, y, tilePx, seed)`). Por eso el borde derecho encaja con el
izquierdo y el inferior con el superior sin un borde visible.

El tramado es ordenado con matriz de Bayer 4×4, no ruido aleatorio por píxel:
evita bandas repetitivas y mantiene el aspect de pixel art duro.

## 3. API

```js
generateTerrainTile({ material: 'grass', variant: 2, tilePx: 16, seed: 'barrio' })
generateTerrainVariants({ material: 'dirt', variants: 4, tilePx: 16 })
maskFromNeighbors({ north: true, east: false, south: true, west: false }) // 5
generateTransition({ from: 'grass', to: 'dirt', mask: 5, tilePx: 16 })
buildTerrainSet({ materials, variants: 4, tilePx: 16, seed })
```

`maskFromNeighbors` codifica N=1, E=2, S=4, W=8. Las 16 máscaras son válidas y
se usan tanto para transiciones como para autotiles de calle.

## 4. Transiciones

Una transición es una **capa transparente** que se dibuja encima del terreno
destino. El borde es irregular por hash y tramado, con alfa binario (0 o 255)
para no introducir medios píxeles. `mask = 0` produce una imagen vacía; la
máscara 15 cubre el tile y se usa cuando el material está rodeado.

## 5. Rejilla y variantes

- `tilePx` debe ser entero entre 8 y 128. El valor de producción es 16.
- Las variantes comparten tamaño y paleta; cambian semilla y detalle.
- `buildTerrainSet` devuelve `tileset` con `columns = variants`,
  `rows = materials`, para reensamblar el atlas sin ambigüedad.

## 6. Límites

- El terreno procedural es un placeholder. Krea entregará el set final; los
  nombres de material y la rejilla 16×16 se mantendrán.
- El generador no crea mapas: eso es `city.mjs`. Aquí solo hay tiles.
- No se generan versiones nocturnas: el tinte se aplica por capas
  (`DAY_NIGHT_SYSTEM.md`).
