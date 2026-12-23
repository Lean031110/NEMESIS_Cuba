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

## Motor geográfico experimental (geografía nacional)

`@nemesis/world-content/geo` es la entrada de Node para el motor. Exporta CRS, geometría,
validación, grafo vial peatonal/vehicular, partición en teselas, portales, escenas,
procedencia y cobertura. `@nemesis/world-content/geo/client` es la entrada de cliente
(`./src/geo/scene-store.mjs`): recibe `loadScene` y comprueba `contentHash`; no importa
módulos de Node.

- **Sin geometrías reales incluidas.** El paquete no contiene extracciones OSM, `geo.json`
  ni escenas generadas de Camagüey. El registro `data/geo-registry.json` empieza vacío:
  los 168 municipios siguen en `reference-only`.
- **Estado de evidencia:** los datos sintéticos de prueba son `TEST_ONLY` y no simulan
  geografía cubana. Cualquier futura geometría real, incluido el piloto de Camagüey,
  queda `PENDING_SOURCE_VALIDATION`: exige contraste con fuente oficial, revisión de
  licencia y atribución, y decisión del propietario antes de publicar o jugar.
- **Procedencia por elemento:** cada fuente declara titular, URL, fechas, licencia,
  atribución, CRS original, transformaciones y límites. Cada elemento declara
  `sourceId` y `dataProvenance`. Los nodos viales conservan `sourceNodeIds` para
  reconstruir el grafo sin conectividad inventada.
- **Hash determinista:** `contentHash` cubre el paquete normalizado y el de cada escena;
  el cliente rechaza una escena cuyo hash no coincide.
- La arquitectura completa está en `docs/geography/`.

```sh
npm --prefix tools/world-content run test:geo    # pruebas geográficas sintéticas
```

No se incluyen scripts de importación de OSM ni artefactos del piloto en esta entrega.
Un resultado reproducible no acredita derechos ni precisión cartográfica, y las pruebas
sintéticas no autorizan publicar datos reales.

## Quick start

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
