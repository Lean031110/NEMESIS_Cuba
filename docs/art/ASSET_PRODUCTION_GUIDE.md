# Guía de producción de assets 2D

Actualizada: 2026-12-24. Esta guía explica cómo generar, ampliar, validar e
integrar recursos sin romper los contratos existentes. La fuente única de
verdad de cada recurso es su ficha en `tools/assets-gallery/manifest.json` y en
`tools/world-content/content/assets/registry.json`, siempre producidas por el
generador.

## 1. Requisitos y regeneración

```bash
npm ci
npm run build -w @nemesis/domain   # avatarSprite.ts lo consume el productor
node tools/asset-production/produce.mjs
```

El productor:

- Lee el catálogo y el registro existentes y los reescribe mediante Prettier
  con la configuración del repositorio (`.prettierrc.json`), por lo que la
  salida pasa `format:check` sin formatear a mano.
- Asigna a cada recurso `licenseId=LicenseRef-Nemesis-Cuba-Assets-1.0`,
  `licenseFile`, `embeddedDistribution=true`, `standaloneRedistribution=false`,
  `commercialUse=true`, `modification=true`, `thirdPartyReuse=false`,
  `aiTraining=false`, `status=draft`, `licenseStatus=owner-review-required` y
  `distributionReady=false`. No escribe el campo obsoleto `redistribution`.
- Conserva las fichas históricas del registro y detecta archivos huérfanos.
- No usa red ni servicios externos.

Para regenerar solo un archivo no hay atajos: se edita el productor, se
regenera el catálogo completo y se revisa el diff. Nunca se editan a mano los
atlas, el manifiesto ni el registro.

## 2. Determinismo

```bash
node tools/asset-production/verify-determinism.mjs
```

El script ejecuta el productor dos veces y compara el SHA-256 de todos los PNG,
SVG, JSON de atlas, manifiesto y registro. Cualquier diferencia es un fallo.
La CI ejecuta este paso. Reglas para mantenerlo:

- No usar `Date.now()`, `Math.random()` ni orden dependiente del sistema de
  archivos en la generación. Las fechas de registro salen de constantes.
- Ordenar claves y arrays antes de serializar.
- Usar `savePng`/`saveJson` de `tools/asset-production/lib/pixel.mjs` para
  escribir.
- Los hashes de cada archivo quedan en el manifiesto y se regeneran solos.

## 3. Añadir una familia o un sprite

1. Localizar la función de la familia en `tools/asset-production/produce.mjs`
   (p. ej. `buildTerrain`, `buildProps`, `buildCitizens`).
2. Dibujar con la cuadrícula de 16×16, escala nearest-neighbor, paleta cálida y
   contorno coherente de la dirección artística VIS-001.
3. Declarar metadatos: `grid`, `cell`, `frames` con `id` y etiqueta,
   `anchor`/`pivot`/`footprint` para superficies caminables y `row`/`from`/`to`
   para animaciones.
4. Mantener el estado honesto: un recurso nuevo nace como `produced`/
   `validated`; no se declara `integrated` ni `partially-integrated` sin
   consumidor y prueba reales.
5. Regenerar, validar y ejecutar `verify-determinism.mjs`.

Para una familia nueva:

- Añadir la categoría a la lista de categorías admitidas por el validador.
- Crear su carpeta en `assets/generated/<familia>/` y su README si aporta
  contexto.
- Registrar el estado, notas de alcance (`integrationNotes`) y, cuando exista
  consumidor, `sceneUsage` y `consumerChecks`.

## 4. Animaciones y máquina de estados

- Cada animación es una fila del atlas con `row`, `from`, `to`, `frames` y `fps`.
- En ciudadanos, `idle` usa dos poses propias de reposo por orientación
  (`south: [0,1]`, `north: [23,24]`, `east: [25,26]`, `west: [27,28]`),
  separadas de `walk` (`south: 2–5`, `north: 6–9`, `east: 10–13`,
  `west: 14–17`). El atlas tiene 29 columnas: 18 de animaciones base y 11 de
  reposo/estados preparados. `actorIdleColumn` y `actorIdleFrame` en
  `actorState.ts` aplican la pose sin confundirla con un frame de caminata.
- `actorState.ts` decide el estado visual a partir del estado real del actor.
  Los estados sin acción real (`interact`, `sit`, `phone`) solo existen como
  frames preparados y no se activan artificialmente.
- Los pivotes se declaran en los metadatos y se respetan al dibujar; el pivote
  está en los pies.

## 5. Terreno y autotiling

- Cada familia de `caribbean-terrain-v002` tiene 4 centros y 16 máscaras
  (columnas 4–19). La máscara indica qué lados **conservan** el borde:
  `N=1, E=2, S=4, W=8`; el resto se recorta para mostrar la capa inferior.
- `terrainAutotile.ts` construye una cuadrícula de celdas a partir de la
  configuración de la escena. Los materiales se pintan por prioridad
  (`TERRAIN_DRAW_ORDER`): cada material solo recorta el borde hacia materiales
  ya pintados debajo; fuera del mapa se conserva el borde.
- Las calles se ajustan a celdas reales (`alignedBandCells`) con una fila o
  columna de acera a cada lado.
- `drawTerritoryScene.ts` estampa los frames en una `RenderTexture` con
  `scale=2`; cada máscara recortada lleva antes una capa inferior
  (`underlayFrame`) del material vecino para no dejar huecos transparentes.
  Solo 6 familias (`grass`, `dirt`, `sidewalk`, `asphalt`, `water`, `sand`)
  tienen consumidor; `TERRAIN_FAMILY_STATUS` y los metadatos marcan las otras
  9 como `prepared` y el atlas como `partially-integrated`. Si la textura
  falta, dibuja el fallback geométrico.
- Cualquier cambio en máscaras o prioridades exige actualizar
  `terrainAutotile.test.ts` (incluye simulación de cobertura píxel a píxel).

## 6. Integración con Phaser

- `apps/web/src/game/assets.ts` declara cada atlas con su PNG y su JSON.
- `sceneAssets.ts` precarga cada imagen y su JSON una sola vez, registra fallos
  en `scene.load` y publica `canvas.dataset.assetsLoaded` y
  `canvas.dataset.assetsFailed`. Un recurso ausente no rompe la escena.
- `textureAtlas.ts` añade frames con nombre estable a partir de los metadatos
  reales del atlas (`frame` o `center`/`mask`).
- `decorationSprites.ts` mapea props y vehículos del juego a frames del atlas.
  Los fallbacks geométricos se conservan, pero no deben ocultar un error de
  mapeo: un prop con frame en el catálogo debe intentar usar el PNG.
- Al integrar un recurso nuevo: añadirlo al consumidor real, escribir o ampliar
  una prueba que lo referencie, actualizar `sceneUsage`, `consumerChecks`,
  `integrationStatus` e   `integrationNotes` en el productor y regenerar.
- Fase 2 del barrio (2026-12-25): terreno (15/15), props (32/32) e interiores
  (24/24 muebles en 5 plantillas) están integrados; el alcance exacto por
  recurso está en `ASSET_INTEGRATION_STATUS.md`, el sistema de interiores en
  `INTERIORS_SYSTEM.md` y el registro de la tanda en
  `ASSET_PRODUCTION_LOG_2026-12-25.md`. El mobiliario interior se carga al
  entrar y se libera al salir (`preloadInteriorAssets` /
  `releaseInteriorAssets`).

## 7. Galería y QA visual

```bash
python3 -m http.server 8765   # abrir /tools/assets-gallery/
```

- `node tools/assets-gallery/validate.mjs`: integridad de archivos, atlas,
  metadatos, licencia, procedencia, estados, consumidores y huérfanos. Sus
  pruebas negativas están en `validate.test.mjs`.
- `node tools/assets-gallery/visual-check.mjs`: recorre la galería en 360×640,
  390×844, 768×1024, 1280×720 y 1366×768, comprueba carga, desbordamiento,
  diagnóstico, ficha, máscaras, frames a 1×/2×/3×, filtro parcial, animación y
  guarda capturas en `docs/art/evidence/`. Requiere Chromium de Playwright.
- `node tools/assets-gallery/review-sheets.mjs`: genera hojas de revisión por
  familia (`review-terrain.png`, `review-buildings.png`, `review-citizens.png`,
  `review-props.png`, `review-vehicles.png`, `review-interiors-effects-ui.png`),
  con 1×/2×/3×, transparencia y captura de la escena Phaser real.
- `node tools/assets-gallery/distribution-gate.mjs`: falla en rojo mientras
  algún recurso de ejecución no esté `approved` con evidencia. Lo ejecuta el
  workflow de deploy; no lo ejecutan la CI normal ni los previews.
- `npm run assets:test` agrupa las pruebas del validador y del gate.

## 8. Licencias y derechos

- Todos los recursos originales usan `LicenseRef-Nemesis-Cuba-Assets-1.0`
  (`LICENSES/NEMESIS-CUBA-ASSET-LICENSE-1.0.md`, `ASSET_LICENSE.md`). No se
  aplica MIT, CC0 ni CC BY a los recursos gráficos.
- Campos obligatorios y coherentes: `embeddedDistribution=true` (distribución
  integrada en el juego oficial), `standaloneRedistribution=false`
  (redistribución independiente prohibida), `commercialUse=true` (solo dentro
  del producto oficial), `modification=true` (colaboradores autorizados),
  `thirdPartyReuse=false`, `aiTraining=false`, `distributionReady=false` y
  `licenseStatus=owner-review-required`. El campo antiguo `redistribution` está
  prohibido. Una aprobación futura exige además `status=approved`,
  `licenseStatus=rights-cleared`, `distributionReady=true`, `reviewedBy`,
  `reviewedAt`, `licenseEvidence`, `validationStatus=validated` e
  `integrationStatus=integrated`. `approved` representa elegibilidad completa
  para distribución, no una simple revisión estética: un recurso `prepared` o
  `partially-integrated` no puede aprobarse con este contrato.
- No se atribuye autoría humana a recursos generados por código.
- La aprobación (`status=approved`) solo la concede el titular con evidencia;
  el agente no puede autoconcederla. Hasta entonces el gate de distribución
  bloquea el deploy oficial.
- Un recurso de terceros debe conservar su licencia original y no etiquetarse
  como propio.

## 9. Rendimiento

- Antes de añadir un atlas, comprobar el peso del PNG y su JSON (secciones 6
  del plan). Los recursos sin consumidor no deben entrar en el bundle.
- Evitar duplicar PNG: reutilizar el atlas y registrar frames nuevos.
- No cargar en cada escena recursos ya cargados; `sceneAssets.ts` cachea.
- Mantener texturas pequeñas y nearest-neighbor; no usar filtros ni escalas
  no enteras.
- Tras cambios, ejecutar `npm run build -w @nemesis/web` y
  `npm run assets:performance` (requiere Chromium de Playwright): mide bytes y
  gzip de los PNG/JSON de ejecución y del build, carga normal y 3G simulada,
  memoria JS, composición de 600 celdas en canvas y fallo controlado al
  bloquear el PNG de props. Guarda `docs/art/evidence/performance-local.json`.
- La CI ejecuta `npm run audit:deps` (`npm audit --audit-level=high`) sin
  actualizaciones forzadas. El procedimiento completo y los límites están en
  `ASSET_SYSTEM_FINALIZATION_PLAN.md`.

## 10. Errores frecuentes

| Síntoma | Causa probable | Solución |
|---|---|---|
| `format:check` falla en JSON de atlas o manifiesto | Se editó a mano o el productor no serializó con Prettier | Regenerar con `produce.mjs`; no formatear a mano |
| `validate.mjs` se queja de consumidor | El estado es integrado/parcial sin `sceneUsage` o prueba que mencione el recurso | Añadir el consumidor real o bajar el estado a `validated`/`prepared` |
| `distribution-gate.mjs` falla | Algún recurso de ejecución no está aprobado | Es lo esperado hasta la aprobación del titular; no saltar el gate |
| `verify-determinism.mjs` falla | Fecha, aleatoriedad u orden inestable | Fijar constantes y ordenar antes de serializar |
| Farola u otro prop no aparece | El mapeo devuelve `false` o el id no coincide con el frame | Revisar `decorationSprites.ts` y `decorationSprites.test.ts` |
| Hueco o borde raro en el terreno | Máscara o prioridad mal definida | Revisar `terrainAutotile.ts` y ejecutar la simulación de cobertura |
| `ERR_MODULE_NOT_FOUND: vitest` al probar un workspace | Falta `vitest` en la raíz para `vitest.config.ts` | Mantener `vitest` en `devDependencies` de la raíz y en los workspaces |
