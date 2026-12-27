# Generador de mapas y carreteras

`tools/assets/src/city.mjs`

## 1. Modelo

El plan es un grafo:

- `nodes`: cruces y esquinas con posición entera y `mask` de conexiones.
- `segments`: tramos entre nodos, con orientación, ancho y `bridge`.
- `blocks`: manzanas con zona y parcelas.
- `water`: río opcional; los tramos verticales que lo cruzan se marcan como
  puente.

Cada nodo **deriva** su pieza de sus conexiones reales:

```js
pieceForMask(mask) // isolated | dead_end | straight | corner | t_junction | cross
```

`autotile` es la propia máscara (0–15): el renderizador elige el tile por
vecinos, no por una tabla escrita a mano que pueda desincronizarse.

## 2. Generación

```js
planCity({
  seed: 'habana-centro',
  columns: 5, rows: 4,
  spacing: 48, streetWidth: 12, sidewalkWidth: 3,
  roundabouts: 1, river: true, prune: 3,
})
```

- Rejilla completa y conectada.
- Poda determinista de hojas: produce fondos de saco y curvas sin aislar nodos.
- Rotondas solo en cruces interiores de grado 4.
- Zonas por distancia al centro: comercial, residencial, industrial, verde.
- Parcelas con separación, nunca fuera de su manzana.

## 3. Validación

`validateCityPlan(plan)` devuelve hallazgos con severidad. Códigos de error:

| Código | Qué detecta |
| --- | --- |
| `DUPLICATE_NODE_ID` / `DUPLICATE_BLOCK_ID` | Ids repetidos |
| `SEGMENT_ENDPOINT_MISSING` | Tramo hacia un nodo inexistente |
| `SELF_LOOP_SEGMENT` | Tramo de un nodo a sí mismo |
| `DUPLICATE_SEGMENT` | Dos tramos entre el mismo par |
| `DIAGONAL_SEGMENT` | Geometría no ortogonal |
| `NODE_MASK_MISMATCH` | Máscara que no refleja las conexiones |
| `ROAD_PIECE_MISMATCH` | Pieza declarada incorrecta |
| `INVALID_ROUNDABOUT` | Rotonda sin cuatro brazos |
| `ISOLATED_NODE` | Nodo sin ninguna calle |
| `DISCONNECTED_NETWORK` | Más de una componente conexa |
| `BRIDGE_OUTSIDE_WATER` | Puente que no cruza agua |
| `OVERLAPPING_BLOCKS` | Manzanas solapadas |
| `PARCEL_OUTSIDE_BLOCK` | Parcela fuera de su manzana |
| `ROAD_THROUGH_BLOCK` | Calzada atravesando una manzana |

Avisos: `PARCEL_ZONE_MISMATCH`, `INDUSTRIAL_NEAR_RESIDENTIAL`,
`DEAD_END_PRESENT`.

## 4. Vista previa

`renderCityPreview(plan, { cellPx: 4 })` colorea zonas, calzadas, puentes y
rotondas. No es un render del juego: sirve para revisar conectividad y solapes
en una captura.

```bash
npm run assets:generate
open artifacts/assets/city/habana-centro.preview.png
```

## 5. Límites

- El plan no decide qué distrito existe en el mundo real: `GEO-001` sigue
  pendiente.
- La calzada es dato visual. Las colisiones y la navegación válida seguirán en
  el servidor.
- El generador no crea edificios: entrega parcelas y zonas; el constructor
  modular decide qué se apoya en cada una.
