# Estado de integración de assets

Actualizado: 2026-12-25. La presencia de un recurso en la galería no equivale
por sí sola a integración; esta tabla refleja el código real de la rama
`feat/neighborhood-interiors-phase2` y los estados honestos de
`tools/assets-gallery/manifest.json`.

Estados: `produced`, `validated`, `partially-integrated`, `integrated`,
`prepared`, `approved`. Ningún recurso está en `approved`: todos siguen en
`draft`, `licenseStatus=owner-review-required`, `embeddedDistribution=true`,
`standaloneRedistribution=false` y `distributionReady=false`.

## Integrado con consumidor y pruebas

### Terreno (`terrain-caribbean-v002`) — `integrated`

`buildTerrainGrid` + `terrainAutotile.ts` construyen la cuadrícula, eligen
centro o máscara 0–15 y estampan en una `RenderTexture`. Cada máscara recortada
lleva una capa inferior opaca del material vecino para que el PNG real no deje
huecos. El autotiling es determinista y las 16 máscaras se verifican contra los
píxeles reales del PNG: 15 configuraciones reales de vecinos llaman a
`terrainFrameAt` (máscaras 0–14 con su borde y 15 con variante de centro) y la
lectura de alfa rechaza celdas fuera de los límites reales del PNG. Los
senderos de acceso usan ambos bordes de la banda de calle (calles de varias
celdas) y el malecón se coloca en el lado terrestre deducido de la geometría
del mar (arriba, abajo, izquierda o derecha). Hay fallback `Graphics` si falta
el atlas.

Las 15 familias tienen consumidor real derivado de la geometría autoritativa
del barrio:

| Familias | Consumidor real |
|---|---|
| `grass`, `dirt`, `sidewalk`, `curb`, `asphalt` | Calles, aceras, bordillos y tierra del borde en el piloto |
| `patio`, `commercial-tile`, `cobblestone` | Zócalos por arquetipo de edificio (`BUILDING_APRON_MATERIAL`): casa, bodega/mercado, escuela/consultorio/delegación |
| `path` | Senderos desde cada punto de interacción a la calle más cercana |
| `garden`, `cobblestone` | Parque: marco verde de jardín y cruce de adoquines |
| `water`, `sand`, `shore`, `hydraulic` | Costa: mar, arena, anillo de orilla y franja de malecón en el lado terrestre |
| `interior-wood`, `commercial-tile` | Suelo de las plantillas de interior (casa/escuela: madera; bodega/mercado/consultorio: losa) |

El estado por familia está en los metadatos del atlas (`families[].integrationStatus`)
y en `TERRAIN_FAMILY_STATUS`; `terrainAutotile.test.ts` comprueba que todas
figuren como `integrated` y que las escenas actuales produzcan las 15.

### Props (`props-urban-v002`) — `integrated`

`decorationSprites.ts` + `drawTerritoryScene.ts`: los 32 frames del atlas
tienen correspondencia (`PROP_BY_DECORATION`, `propIdForDecoration`), pivote
en los pies visible (`PROP_ALPHA_BOTTOM_ROW` y `propPivotY`: última fila con
alfa de cada frame auditada contra el PNG real, no un 46/48 común), categoría,
política de colisión y profundidad por pies (`planDecorationPlacements`). El
piloto consume los 32
props y los datos de escena declaran solo `kind`/posición/variante; el
renderizador decide el frame. Variantes deterministas: `palm` → `palm-small` /
`palm-large`, `pottedplant` → `potted-plant` / `potted-tree`, `table` →
`outdoor-table` / `chair`. Si falta el atlas, el frame o la decoración es
desconocida, se dibuja el fallback geométrico.

Las huellas `DECORATION_FOOTPRINTS_PX` se calcularon de nuevo desde los límites
opacos reales de los PNG (`props-urban-v002` y `vehicles-v001`) a la escala de
dibujo (`TILE_SCALE = 2`), con el pivote en los pies: la unión de variantes de
cada `kind` y de los 32 frames de vehículos queda dentro de la huella y su borde
inferior coincide con el ancla. La profundidad de respaldo es `footDepth(y)`,
igual que la del sprite. El validador rechaza cualquier decoración cuyo sprite
escalado salga de la escena. En `costa-sintetica` se recolocaron cinco
decoraciones que ya dibujaban fuera (palmeras en x=24 y x=394, arbusto en x=30,
árbol en x=26, valla en x=32); son posiciones de contenido solo de cliente y no
cambian la geometría del servidor ni las colisiones. Los vehículos conservan su
origen `(0.5, 28/32)` y pueden dibujar hasta 8 px por debajo del ancla. Regresión
en `assetConsumers.test.ts`: recalcula la tabla desde los PNG reales y falla si
hay deriva; en `scene-content.test.mjs`, una decoración fuera de escena se
rechaza con `DECORATION_OUTSIDE_SCENE`. Evidencia visual generada desde los PNG
reales: `docs/art/evidence/decoration-footprints.svg`.

### Edificios (`buildings-community-v002`) — `partially-integrated`

`buildings.ts` elige el prefab de forma determinista: las casas con
`housingCategory` usan la fachada compartida de su categoría VIS-001
(`ECONOMY` → `vivienda-economy`, `STANDARD` → `vivienda-standard`, `FAMILY` →
`vivienda-family`, `UPPER` → `vivienda-upper`, `LUXURY` → `vivienda-luxury`);
las casas sin categoría reparten su id entre las 8 fachadas `vivienda-*`
(FNV-1a); el resto de arquetipos usan su prefab. La categoría es solo
presentación: no cambia `x`, `y`, `width`, `height`, colisión ni profundidad,
y el validador rechaza una categoría desconocida o usada con un arquetipo que
no es `casa` (`UNKNOWN_HOUSING_CATEGORY`,
`HOUSING_CATEGORY_WRONG_ARCHETYPE`). El renderizador usa
`placement.prefabId` con fallback al arquetipo y si falta el atlas, al dibujo
geométrico. El piloto consume 7 de 23 prefabs (bodega, consultorio, escuela,
mercado, casa, delegación y parque): la casa del piloto declara `STANDARD` y
las 8 fachadas modulares siguen disponibles para casas sin categoría o para
las categorías existentes; los prefabs de otros arquetipos (p. ej. cadeca,
banco, farmacia, restaurante, cafetería, postal, hospital) siguen sin
consumidor en el piloto. La base es modular por selección de prefab, no hay
piezas separadas de fachada/puerta/ventana/balcón/tejado ni variantes
provinciales verificadas.

#### Cómo añadir una categoría de vivienda sin tocar el motor

1. Declara la categoría en `HOUSING_VISUAL_TIERS` y añade su perfil en
   `HOUSING_VISUAL_PROFILES` (`packages/domain/src/housing-visual.ts`) con
   `visualPrefabId: 'prefab-vivienda-<sufijo>'`, `footprintId`,
   `interiorTemplateId` y reglas de colocación. Sigue en `draft` hasta que el
   titular apruebe el arte.
2. Registra el prefab `prefab-vivienda-<sufijo>` en
   `tools/world-content/content/assets/registry.json` (estado `draft`) y el
   frame `vivienda-<sufijo>` en el atlas `buildings-community-v002` si aún no
   existe. La convención `prefab-vivienda-<sufijo>` → `vivienda-<sufijo>` la
   resuelve `housingFacadeForCategory()`; no se edita `drawTerritoryScene` ni
   `buildings.ts`.
3. Usa la categoría en el contenido con
   `"housingCategory": "<CATEGORÍA>"` en un edificio `archetype: "casa"` y
   regenera con `node tools/world-content/src/scene-export.mjs`. El validador y
   las pruebas de contenido rechazan cualquier categoría no declarada.

### Interiores (`interiors-furniture-v001`) — `integrated`

Sistema reutilizable de plantillas puras (`interiorTemplates.ts`) + escena
Phaser (`InteriorScene.ts`). Los 24 muebles del atlas se usan en 5 plantillas
(bodega, mercado, consultorio, escuela, casa). Detalle en
[`INTERIORS_SYSTEM.md`](INTERIORS_SYSTEM.md). Pruebas:
`interiorTemplates.test.ts` (atlas, colisiones, rutas BFS, salida,
interactuables, puertas del barrio, profundidad y frames de suelo/muebles) y
`assetInteriors.test.ts` (frames registrados, píxeles opacos, fallback, carga
perezosa y liberación). El piloto marca 5 puertas con el icono `door`; la
delegación y el parque no tienen interior.

### Ciudadanos (`characters-citizens-v002`) — `partially-integrated`

`actorState.ts` + `actor.ts` consumen poses reales: `idle` direccional,
`walk` de 4 frames, `interact` (columnas 18–19), `sit` (20) y `phone` (21–22).
Los estados responden a acciones reales: caminar, usar una puerta, descansar
(`siesta`), abrir el teléfono o entrar en un interior; los NPC se sientan solo
si su actividad confirmada es `Descansando…` o `Comiendo…`. Quedan 0 estados
del atlas sin consumidor, pero el recurso sigue `partially-integrated` porque
solo hay 8 ciudadanos y las animaciones de `interact`/`phone` son de 2 poses
sin variantes por dirección; no hubo ampliación de contrato de servidor.

### Vehículos (`vehicles-cuban-v001`) — `partially-integrated`

Los 8 modelos (`VEHICLE_MODELS`) y las 4 orientaciones se usan de forma
determinista: `variant`/color elige modelo; `vehicleOrientationForPoint`
devuelve la orientación de la primera carretera en orden cuyos límites
(incluida la acera) contienen el punto, y horizontal si ninguna coincide. En
una calle horizontal la orientación es este/oeste y en una vertical sur/norte.
El piloto incluye coches en calles horizontales y uno vertical.
Cada coche lleva sombra suave con el frame `soft-shadow` de
`effects-ambient-v001`. Sin colisión ni conducción: el servidor no modela
vehículos, así que no se simula una mecánica inexistente. Sigue
`partially-integrated` porque la decoración no tiene capa de obstáculos local.

### Efectos (`effects-ambient-v001`) — `partially-integrated`

`ambientEffects.ts` + `NeighborhoodScene.ts`: hojas que caen, ondas de agua,
polvo al caminar y destello al llegar a un lugar, con frames reales del atlas y
respeto a `prefers-reduced-motion` (desactiva bucles y partículas). Los IDs del
JSON (`leaf-a`, `ripple-a`, `dust`, `sparkle`, `soft-shadow`…) se resuelven
con `frameIndexFor` al nombre numérico que Phaser registra en la textura; si un
ID o su frame no existe, el efecto no se dibuja. La sombra suave de vehículos
es otro consumidor real. Sigue `partially-integrated` por
los frames del atlas sin uso (clima/lluvia u otros efectos no justificados por
mecánicas actuales).

### Iconos (`ui-icons-v001`) — `partially-integrated`

La escena Phaser consume el frame `door` (1 de 32) para marcar las puertas
interactuables, con fallback geométrico si falta el atlas. La UI React sigue
usando `packages/design-system/Icon.tsx` (SVG); no se sustituyó para no romper
E2E ni accesibilidad. Por eso el recurso sigue `partially-integrated`.

## Históricos sin integrar

Los cuatro SVG de legado (`generated-ground-tileset-v001`,
`generated-urban-props-v001`, `generated-cuban-buildings-v001`,
`generated-citizens-v001`) están en `draft` y `not-integrated`; se conservan
como referencia, no son autotiles, prefabs ni animaciones aprobadas.

## Carga perezosa, liberación, fallback y diagnóstico

`apps/web/src/game/assets.ts` separa grupos: mundo (`GAME_ASSET_LIST`, 7
atlas: terrain, props, buildings, citizens, vehicles, effects, icons) e
interiores (`INTERIOR_ASSET_LIST`, 1 atlas: interiors). `sceneAssets.ts`
precarga cada imagen y su JSON una sola vez, registra fallos en `scene.load` y
publica `canvas.dataset.assetsLoaded` / `assetsFailed` / `doors`.
`preloadInteriorAssets` carga el mobiliario solo al entrar en un interior;
`releaseInteriorAssets` elimina textura y metadatos al salir, conservando el
mundo. `InteriorScene` publica `interior`, `interiorAssetsLoaded` e
`interiorAssetsFailed` en el canvas. `textureAtlas.ts` añade frames con nombre
estable desde los metadatos reales. Si un PNG, su JSON o un frame no está
disponible, la capa correspondiente usa el dibujo geométrico anterior y la
escena no se rompe.

## Pruebas y evidencia

- Web: 61 archivos / 511 pruebas, incluidas las de terreno, props, edificios,
  interiores (plantillas, consumidor del atlas, ciclo de vida de la escena y
  sesión barrio↔interior), reloj global, efectos, iconos, actores, carga y
  liberación.
- `validate.mjs`: 12 assets válidos; `assets:test`: 36/36;
  determinismo: 22 archivos idénticos; contenido/escenas y territorio: OK.
- Evidencia visual local: `docs/art/evidence/review-*.png` (hojas por
  familia), `gallery-*.png` (5 viewports) y `performance-local.json`
  regenerados con `assets:review-sheets`, `assets:visual-check` y
  `assets:performance` (Chromium headless local, no dispositivo).
- Evidencia E2E: el run real `51829846955` falló en 360×640 porque
  `InteriorScene.create()` no emitía estado y el HUD no se montaba; corregido
  en `afbe23b3`. El paso `interior-bodega` guarda en cada viewport
  `interior-bodega.png` e `interior-bodega-trace.json` como artefacto de CI.
  El run `51956244301` (HEAD `c619dfd5`) y el run `51980536472` (HEAD
  `386609fb`) terminaron en `success` en los cinco viewports con esos archivos
  y sin fallos; CI, PostgreSQL 17/18, P1, P2 y Economía también quedaron en
  `success`. El run `52132050599` (HEAD `ea6f3a99`) repite el `success` en los
  cinco viewports con 60 archivos por viewport y 0 `failure.json`, y en ese
  mismo HEAD CI `52132050499`, PostgreSQL 17/18 `52132050521`, P1
  `52132050510`, P2 `52132050522` y Economía `52132050487` quedan en
  `success`. Los estados del manifiesto no cambian (`draft`,
  `owner-review-required`, `distributionReady=false`). Las capturas
  `game-*.png` de
  `docs/art/evidence/` siguen siendo del último E2E local con backend; no se
  mezclan con las de CI.

## Licencias y distribución

- `validate.mjs` comprueba la licencia canónica con `embeddedDistribution=true`
  y `standaloneRedistribution=false`, procedencia, `distributionReady`,
  estados, consumidores, máscaras PNG 0–15 (bordes y esquinas), pivotes,
  huellas, hashes, huérfanos y paridad con el registro.
- `distribution-gate.mjs` bloquea el deploy oficial (`deploy-cloudflare.yml`) y
  `npm run deploy:edge` mientras algún recurso de ejecución no esté `approved`
  con `licenseStatus=rights-cleared`, revisor, fecha, evidencia, licencia y
  archivos reales coincidentes. Ahora hay 8 recursos de ejecución.
- La CI normal y las previews de QA no pasan por el gate.
- La validación técnica no es aprobación legal ni artística.

## Pendiente de revisión

- Aprobación expresa del titular (`status=approved`) para cada recurso; hasta
  entonces el gate bloquea la distribución oficial.
- Pruebas visuales, memoria y FPS en teléfono Android físico (guía en
  `docs/art/ASSET_SYSTEM_FINALIZATION_PLAN.md`).
- Piezas modulares separadas de edificios y variantes provinciales con fuentes
  fiables.
- Frames de efectos e iconos sin consumidor; iconos en UI React.
- Revisión artística humana de todos los recursos antes de integrarlos.
