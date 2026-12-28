# Matriz de trazabilidad

Cada requisito de la misión se vincula con su documento, su modelo, su código,
su superficie de consumo, su prueba y su estado real. Estados posibles:
`diseñado`, `implementado`, `validado`, `publicado`, `jugable`.

| # | Requisito | Documento | Modelo / dato | Código | API / evento | Prueba | Estado |
|---|---|---|---|---|---|---|---|
| 3.1 | Jerarquía país → interior | [Master plan](NATIONAL_GEOGRAPHY_MASTER_PLAN.md) §3 | `territory` + `feature` | `coverage.mjs` | `GET /geo/coverage` (propuesto) | `geo-coverage.test.mjs` | diseñado; administrativo validado |
| 3.2 | Archipiélago, cayos, costas, agua | [Modelo](GEOSPATIAL_DATA_MODEL.md) §3 | `coastline`, `water`, `waterway` | `osm-import.mjs` | escena `water` | `geo-osm-import.test.mjs` | implementado en el piloto |
| 4.1 | Capa física | Master plan §4 | `landuse`, `water`, `park` | `osm-import.mjs` | capas `ground`, `water`, `parks` | piloto | parcial (sin relieve) |
| 4.2 | División territorial | Master plan §3-4 | catálogo ONEI | `coverage.mjs` | catálogo cliente | `geo-coverage.test.mjs` | administrativo validado; sin polígonos |
| 4.3 | Asentamientos y urbanismo | Master plan §4 | `place`, `settlement`, `landuse` | `osm-import.mjs` | capa `ground` | piloto | parcial |
| 4.4 | Red vial completa | [Rutas](ROAD_NETWORK_AND_ROUTING.md) | `road`, `class`, `accessibility` | `road-graph.mjs` | `route`, `alternatives` | `geo-road-graph.test.mjs`, piloto | validado en el piloto |
| 4.5 | Elementos urbanos | Master plan §4 | aceras, plazas, parques | `osm-import.mjs` | capas `roads`, `parks` | piloto | parcial |
| 4.6 | Edificaciones | Master plan §4 | `building`, `address` | `osm-import.mjs` | capa `buildings` | piloto | validado en el piloto |
| 4.7 | Transporte | Master plan §4 | `transport-stop`, `railway` | `osm-import.mjs` | capa `transport` | piloto | parcial (sin red de larga distancia) |
| 5 | Fuentes y procedencia | [Fuentes](DATA_SOURCES_AND_LICENSES.md) | `sources[]`, `sourceId` | `provenance.mjs` | metadatos del paquete | `geo-provenance.test.mjs` | validado |
| 5 | Licencias y atribución | Fuentes §4-5 | `LICENSE_REGISTRY` | `provenance.mjs` | `attribution` en escena | `geo-provenance.test.mjs` | validado; ODbL pendiente de decisión |
| 6 | Geometrías Point/Line/Polygon | Modelo §3 | GeoJSON | `geometry.mjs` | `geometry`, `normalized` | `geo-geometry.test.mjs` | validado |
| 6 | CRS y conversión | Modelo §4 | EPSG:4326 → UTM → ENU → 3857 | `crs.mjs` | `crs` del paquete | `geo-crs.test.mjs` | validado |
| 6 | Validación topológica | Modelo §7 | hallazgos y cuarentena | `validate.mjs` | informe | `geo-*.test.mjs`, piloto | validado |
| 7 | Flujo de datos | Master plan §5 | pipeline | `scripts/import-camaguey-centro.mjs` | artefactos | `--check` | implementado |
| 7 | Fuente de verdad | Master plan §6 | tabla de autoridades | arquitectura | — | revisión de diseño | diseñado |
| 7 | PostgreSQL/PostGIS | Master plan §7 | — | — | — | — | **no evaluado en código**; el piloto usa archivos versionados |
| 8 | Partición y LOD | [Escenas](SCENE_PARTITIONING_AND_STREAMING.md) | `scene`, `grid`, `lod` | `partition.mjs` | `GET /geo/scenes` (propuesto) | `geo-partition.test.mjs` | validado en el piloto |
| 8 | Streaming y caché | Escenas §5-6 | `SceneStore` | `scene-store.mjs` | cliente | `geo-partition.test.mjs` | validado |
| 9 | Red de navegación | Rutas §2-3 | grafo | `road-graph.mjs` | `route` | `geo-road-graph.test.mjs` | validado |
| 9 | Navegación peatonal | Rutas §3 | `accessibility.pedestrian` | `road-graph.mjs` | `mode=pedestrian` | `geo-road-graph.test.mjs` | validado |
| 9 | Navegación por destino | [Integración](GAME_GEOGRAPHY_INTEGRATION.md) §4 | `TravelIntent` | — | `POST /travel` (propuesto) | simulador en `geo-pilot.test.mjs` | diseñado; no en producción |
| 10 | Conexiones y transporte | Rutas §7 | nodos de transporte | — | — | — | diseñado; no implementado |
| 11 | Edificios y accesos | Integración §7 | `building`, `entrance`, `interior` | — | `enter` / `exit` (propuesto) | simulador en `geo-pilot.test.mjs` | diseñado; entrada derivada en prueba |
| 12 | Cobertura nacional | [Cobertura](CUBA_GEOGRAPHIC_COVERAGE.md) | 16 + 168 | `coverage.mjs` | `GET /geo/coverage` (propuesto) | `geo-coverage.test.mjs` | 1 municipio con geometría; 167 en referencia |
| 13 | Piloto Camagüey | [Roadmap](NATIONAL_GEOGRAPHY_ROADMAP.md) §Fase 3 | paquete `cuba-camaguey-centro` | importador | escenas | `geo-pilot.test.mjs` | validado; no publicado ni jugable |
| 14 | Documentación | `docs/geography/` | 8 documentos | — | — | revisión | implementado |
| 15 | Rama y PR | — | — | — | — | — | rama `feat/national-geography-foundation`; PR pendiente |
| 16 | Pruebas | Este documento | 58 pruebas | `tests/geo-*.test.mjs` | — | `node --test` | validado |
| 17 | Rendimiento | Escenas §8 | teselas y presupuesto | `scene-store.mjs` | `stats()` | `geo-partition.test.mjs` | medido en el piloto |
| 18 | Seguridad e integridad | Integración §4, Master plan §8 | hash, versión, autoridad | `canonical.mjs`, `partition.mjs` | `If-Match`, `Idempotency-Key` | simulador de servidor | diseñado; servidor real pendiente |
| 19 | Reglas de calidad | Master plan §2 | principios | revisión | — | revisión | cumplido en el piloto |

## Requisitos no cubiertos todavía

| Requisito | Motivo | Siguiente paso |
|---|---|---|
| Polígonos de provincias y municipios | no hay fuente oficial autorizada | localizar fuente compatible y registrar licencia |
| Barrios, repartos y consejos populares | OSM no los tiene completos | fuente municipal o levantamiento |
| Manzanas y parcelas | no hay datos catastrales | fuente catastral autorizada |
| Aceras y cruces peatonales | cobertura OSM desigual | importar `sidewalk`/`crossing` y revisar |
| Ferrocarril, puertos y aeropuertos | fuera del alcance del piloto | capa 7 y nodos de transporte |
| Interiores reales | no hay datos | plantillas y accesos revisados |
| PostGIS | no se justificó para el piloto | evaluar cuando haya consultas espaciales de servidor |
| Servidor y Phaser | fase 6 | adaptador y endpoint `/travel` |
| 167 municipios restantes | fase 7 | importación progresiva |

## Cómo verificar

```bash
node --test tools/world-content/tests/geo-*.test.mjs
node tools/world-content/scripts/import-camaguey-centro.mjs --check
npm run geo:check        # alias propuesto
npm run test:geography   # alias propuesto
```

La matriz de cobertura se regenera con:

```bash
node tools/world-content/scripts/import-camaguey-centro.mjs
```
