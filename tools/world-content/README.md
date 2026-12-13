# World Content Registry — `tools/world-content`

Versioned, deterministic and engine-independent catalog of the world of NÉMESIS CUBA:
territorial hierarchy, 2D scenes, route graph and asset references. It also ships the
**Cuban administrative reference pack** (15 provinces, the special municipality and the
168 municipalities).

- **Schema version:** 2
- **Bundle format:** `nemesis.world-bundle/2`
- **Public contract version:** `2.0.0`
- **Runtime:** Node.js ≥ 22, zero dependencies
- **Status:** IMPLEMENTED and VERIFIED. The web client consumes it through a static,
  build-time validated bundle (`apps/web/src/territory/`); the backend and database are not
  wired yet. See `docs/world-content/CLIENT_INTEGRATION.md`.

Nothing in this package is real geography or approved art. The playable demo is synthetic;
the administrative pack is a territorial reference with no geometry.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:216244cd29a8b5076aa1b6f8dab6aaef13c52ba6bdaf32fa1d20a7c33b149df6 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:4912cb7a1c8074d4992f2af89664b8b6a196509c3102229845a1a3c4f911a8d8 -->

## Motor geográfico experimental

`parseOsmXml` solo se utiliza en el área interna de importación. No distribuir el XML, su resultado bruto ni los registros de edición. `osmToFeatures` conserva el identificador y la versión del objeto, sin exportar identificadores de colaboradores, teléfonos, correos, sitios web, operadores ni descripciones libres como etiquetas. Revisar también nombres, direcciones, textos libres y manifiestos de fuentes antes de entregar un paquete; la selección de etiquetas por sí sola no certifica la ausencia de datos personales.

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:21331737a1f5bdb71ae9586444ac110ef68f41b9c4d1ff70d33e0ec5f47a716f -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:08c517fe809b4dc73a82a3855976a8ba2cf35148befc3bf12bc74a3022c9071a -->

`@nemesis/world-content/geo` es la entrada de Node para el motor. Exporta contratos, proyección, geometría, grafo vial, partición, procedencia y validación. El cliente `@nemesis/world-content/geo/client` recibe `loadScene` y comprueba los hashes; no necesita el importador ni el catálogo completo en el navegador. Ejecutar `npm run verify` desde este directorio. Las pruebas usan datos sintéticos. El registro `data/geo-registry.json` empieza vacío: ninguno de los 168 municipios adquiere cobertura jugable por estar registrado. No cambia la escena activa del juego.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:210bd65e5fd4e56c7fae466c4b474d13510cb2bd9eb85783cdc2de66ccec8830 -->

`planTiles` calcula la envolvente geográfica de las cuatro esquinas con la zona UTM declarada. Regenerar escenas y hashes desde el origen validado si se usó el cálculo anterior de dos esquinas. El tamaño debe ser positivo y el margen no negativo, ambos finitos. Para acotar memoria, dividir paquetes de más de 100 000 teselas antes de planificarlos; no se devuelve cobertura parcial.

El lector de extractos OSM admite etiquetas con atributos entre comillas y omite comentarios e instrucciones XML. Rechaza etiquetas truncadas, atributos repetidos y declaraciones fuera de ese subconjunto. No es un validador XML general; un error detiene la importación antes de generar escenas.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:4ffb0bd0c603460d85c42134b83c66978e7e4138ed238e0393aac1c373af1b86 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:18dfd476225d65df382c1169c2823f27933b6755707e55639643983fa7bbd26d -->

El piloto de Camagüey se conserva por separado, sin empaquetar geometrías externas, contactos ni metadatos de contribuyentes. Antes de distribuir datos derivados se requiere revisión independiente de CRS, reproyección, vías, sentidos, cruces, edificios, huecos, polígonos cóncavos, entradas, distancias, áreas, portales, conectividad, hashes y reconstrucción determinista. Pendientes: contrastar límites con fuentes oficiales, revisar solapamientos y documentar licencia y atribución por conjunto de datos, con el mecanismo de acceso o reconstrucción que corresponda. Para datos OSM consultar [atribución](https://osmfoundation.org/wiki/Attribution_Guidelines) y [licencia](https://osmfoundation.org/wiki/Licence_and_Legal_FAQ). Evaluar los datos por separado del software y el arte. Ninguna prueba sintética autoriza publicar el piloto. El control de edificios señala posibles contactos o solapamientos incluso pequeños. Las cajas solo filtran candidatos; no miden el porcentaje de intersección. Si se agotan 500 000 comparaciones de pares o un presupuesto de 10 millones de productos de vértices, el lote falla y debe particionarse conservando los cruces entre teselas. En multipolígonos, rechazar aristas comunes, cruces e interiores compartidos entre componentes; permitir contactos puntuales e islas dentro de huecos. No reparar ni publicar automáticamente una geometría rechazada.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

## Quick start

<!-- /coderabbit-ai-generated:v1 -->

```sh
# from the repository root
npm --prefix tools/world-content test          # 173 tests
npm --prefix tools/world-content run verify    # fixtures + reference + client export + strict validation + tests

node tools/world-content/src/cli.mjs validate            # demo catalog
node tools/world-content/src/cli.mjs validate --strict   # warnings become blocking
node tools/world-content/src/cli.mjs list --type building
node tools/world-content/src/cli.mjs inspect demo-casa-familia
node tools/world-content/src/cli.mjs graph --path demo-casa-familia demo-plaza
node tools/world-content/src/cli.mjs hash
node tools/world-content/src/cli.mjs export-summary
node tools/world-content/src/cli.mjs export --out /tmp/camaguey.bundle.json

# Cuban administrative reference pack
node tools/world-content/src/cli.mjs validate tools/world-content/reference/cuba-administrative/cuba-administrative.json
```

Exit codes: `0` success, `1` blocking validation errors, `2` usage error / unknown id,
`3` the catalog cannot be loaded or written.

## Using the module from code

```js
import { loadValidatedCatalog, createWorldService } from './tools/world-content/src/index.mjs';

// Throws CatalogValidationError if anything is invalid. Never returns unvalidated content.
const validated = await loadValidatedCatalog('tools/world-content/data/camaguey-demo');
const world = createWorldService(validated);

world.getHierarchy('demo-casa-familia');   // country > province > ... > building
world.getNeighbours('demo-reparto-almendros'); // traversable departures only
world.findPath('demo-casa-familia', 'demo-plaza');
world.contentHash;                         // SHA-256 of the normalized catalog
```

`createWorldService` refuses a raw bundle: schema, reference, hierarchy, geometry, asset and
graph validation cannot be skipped by accident. See `docs/world-content/CONTRACTS.md`.

## Layout

```
tools/world-content/
  schemas/world-catalog.schema.json   JSON Schema 2020-12, hand-checked subset
  src/
    canonical.mjs      canonical JSON + SHA-256
    catalog.mjs        bundle model, normalization, export, summary
    loader.mjs         directory or single-file bundle loading
    json-schema.mjs    dependency-free validator for the supported subset
    validator.mjs      semantic rules (ids, hierarchy, geometry, assets)
    route-graph.mjs    directed/undirected graph, cycles, portals, paths
    pipeline.mjs       load -> validate -> hash, and the validated-catalog brand
    contracts.mjs      read-only world service for other modules
    report.mjs         deterministic human reports
    generate.mjs       deterministic synthetic catalog generator (benchmarks only)
    benchmark.mjs      repeated, percentile-based benchmark
    cli.mjs            validate | list | inspect | graph | hash | export-summary | export
    territory-export.mjs  validated client bundle for apps/web (--check detects drift)
  data/camaguey-demo/ synthetic playable demo (5 files, 23 locations, 3 scenes, 22 routes)
  reference/cuba-administrative/  official territorial reference (184 units, no geometry)
  fixtures/           one valid baseline + 30 minimal defect cases, regenerable
  tests/              173 tests
  reports/            validation report, content hashes, benchmark output
  CHANGELOG.md        schema/contract migration notes
```

## Documentation

| Document | Contents |
|---|---|
| `docs/world-content/README.md` | Index and reading order |
| `docs/world-content/ARCHITECTURE.md` | Package architecture and data flow |
| `docs/world-content/DATA_MODEL.md` | Territorial model, ids, units, publication states, assets |
| `docs/world-content/CONTRACTS.md` | Public API, immutability, graph semantics, versioning |
| `docs/world-content/VALIDATION_RULES.md` | Every finding code, severity and fix |
| `docs/world-content/AUTHORING_GUIDE.md` | How to add a province, municipality, settlement, scene or route |
| `docs/world-content/CUBAN_GEOGRAPHY_SOURCES.md` | Sources, dates and evidence limits |
| `docs/world-content/FUTURE_INTEGRATION.md` | How Phaser and the backend will consume this |
| `reference/cuba-administrative/README.md` | The national administrative reference pack |

## What this package deliberately does not do

- It does not simulate energy, hunger, rest, inventory, movement, NPCs, missions, economy or
  transport. It only describes the content those modules consume.
- It does not compute travel time, fuel, prices or capacity.
- It does not store official geometries, and it does not approve or ship art assets.
- It does not modify the monorepo, migrations, backend, Phaser client or CI.
