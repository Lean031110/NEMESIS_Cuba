# Recursos en Phaser

## 1. Arquitectura real (no supuesta)

| Pieza | Valor comprobado |
| --- | --- |
| Motor | Phaser 3 (`apps/web/package.json`) |
| Escena jugable | `NeighborhoodScene` (`apps/web/src/game/NeighborhoodScene.ts`) |
| Montaje | `GameView.tsx` crea un único `Phaser.Game` (`scene`, `pixelArt: true`, 960×640, FIT) |
| Proyección | 2D top-down oblicua 3/4, rejilla ortogonal, no isométrica |
| Coordenadas | Mundo en píxeles; dominio en unidades con `SCALE`; cámara con límites |
| Profundidad | `footDepth(y)` (banda 4–9) para todo lo que se apoya |
| Cámara | `startFollow` suave, zoom discreto 1×/1,5×/2×/3×, sin extrapolar |
| Carga de arte | `scene.textures.createCanvas` para el actor; prefabs dibujados con `Graphics` |
| Carga de datos | JSON de escena (`playable-scenes.json`) y, desde esta rama, JSON de arte |
| Movimiento | Autoritativo en servidor; cliente interpola `/api` |
| Pruebas | Vitest para web; Playwright/E2E para escena y accesibilidad |

No hay `preload()` con atlas: el arte actual es de código. La capa nueva añade
datos tipados, no un cargador de imágenes que todavía no tiene imágenes.

## 2. Lo que ya está conectado

### Biblioteca de recursos

`apps/web/src/game/assets/data/asset-library.json` (generado) →

`apps/web/src/game/assets/library.ts`:

- `ASSET_LIBRARY`, `assetEntry(id)`, `entriesByCategory(category)`.
- Solo `approved`/`integrated`.
- `parseAssetLibrary` rechaza ids duplicados y texturas mal formadas antes de
  que Phaser vea nada.
- `prefabFootprint` devuelve `null` si el manifiesto no declara huella: la
  colocación sigue en `@nemesis/domain`.

### Iluminación

`environment.ts` → `NeighborhoodScene.setWorldTimeMs(ms)`:

- Rectángulo de tinte del tamaño del mundo, profundidad 90.
- Resplandor aditivo por farola, profundidad 91.
- Se recalcula solo cuando cambia el instante confirmado, no por fotograma.

`GameView` pasa `clockMs` al crear la escena y en cada actualización.

## 3. Lo que **no** está conectado y por qué

| Pendiente | Motivo |
| --- | --- |
| `preload()` de atlas de Krea | No hay imágenes aprobadas; cargar rutas vacías rompería el arranque |
| Carga de texturas por región y descarga fuera de pantalla | La visibilidad por celdas ya está conectada (sección 4.1), pero no hay atlas aprobados que cargar ni un mapa mayor que una vista (960×640 px) |
| Niveles de detalle (LOD) | Sin arte final no se puede fijar el umbral de píxeles |
| Clima visual | `PENDING_SIMULATION` (ver `WEATHER_SYSTEM.md`) |
| Sustituir prefabs de `Graphics` por sprites | Requiere atlas aprobados y anclas verificadas |

Estas ausencias son deliberadas: el motor no finge cargar lo que no existe.

## 4. Carga por regiones

### 4.1 Visibilidad por celdas ya conectada

`apps/web/src/game/assets/regionVisibility.ts` traduce `camera.worldView` a
claves de celda de 512 px y aplica visibilidad a los `Graphics` estáticos que
devuelve `drawTerritoryScene` (`statics`). `NeighborhoodScene.update()` recalcula
el plan solo cuando cambia el conjunto de celdas visibles.

- Se ocultan edificios y decoración fuera de la vista más un anillo de una celda.
- No se ocultan entidades, etiquetas, rutas ni el jugador: siguen siendo
  independientes y con `footDepth`.
- No se mueve ninguna coordenada ni se toca colisión, movimiento o reloj.
- Con el barrio piloto (960×640 px) casi todas las celdas caben en pantalla; el
  mecanismo se activa de verdad al alejar la cámara y en mapas mayores.

Lo que sigue pendiente es descargar texturas de Phaser, porque no existen atlas
aprobados. El planificador `tools/assets/src/regions.mjs` sigue siendo la
autoridad de qué celdas cargar y descargar cuando existan.

`tools/assets/src/regions.mjs` implementa la política de memoria como lógica
pura, sin Phaser. La escena solo aplicará el plan.

```js
planRegions({ camera: { x, y }, viewport: { width, height }, zoom, cellPx, ring, loaded, maxLoadsPerTick })
// → { format, cellPx, zoom, ring, bounds, visible, keep, load, deferred, unload }
```

- `visible`: celdas que toca el rectángulo de cámara (`worldView`).
- `keep`: visibles + anillo de margen (por defecto 1 celda).
- `load`: lo que falta, ordenado por cercanía a la cámara y limitado por
  `maxLoadsPerTick`.
- `deferred`: lo que queda para el siguiente fotograma.
- `unload`: residentes que salieron del anillo.
- `textureBytes`, `planBytes`, `withinBudget`: presupuesto sin comprimir.

```bash
npm run assets:generate
open artifacts/assets/regions/sample-plan.json
```

## 5. Diseño previsto para escalar

Cuando lleguen los atlas:

1. **Texturas**: un atlas por categoría y región (`terrain`, `building`,
   `character`, `prop`), cargado en `preload` solo al entrar en la región.
2. **Mosaicos**: la ciudad se divide en celdas; cada celda declara sus atlas y
   entidades. `planRegions` fija el tamaño y el anillo.
3. **Streaming**: la escena pide `load`, descarga `unload` y destruye
   contenedores de las celdas que salen. El fondo nunca es una imagen única.
4. **Entidades**: edificios, vehículos, animales y NPC siguen siendo
   contenedores independientes con `footDepth`.
5. **Memoria**: `textures.remove(key)` al descargar una región, con lista de
   referencias por celda para no borrar una textura en uso.

## 6. Reglas que no se rompen

- El cliente no calcula posición, saldo, permisos ni publicación.
- Las cookies de sesión son `HttpOnly`; el arte no toca autenticación.
- Profundidad por `footDepth`, nunca por orden de creación.
- `pixelArt: true` y escalado entero; sin filtros.
- La capa gráfica no escribe en el dominio ni en la base de datos.
