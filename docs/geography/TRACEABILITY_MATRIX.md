<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:b8d94c3c1d8914931e9577d4feb430601fcd8f8e6b6e77e7c419aa58d81d9ebb -->

# Matriz de trazabilidad

[Corte de composición](README.md): la matriz DPA se comprueba en CI con settlements.mjs; los puntos provinciales no prueban cobertura municipal. check-camaguey.mjs requiere el objeto externo de #75 y no sustituye validación de campo. Puertas P2: test:pg-p2, test:migrations y test:e2e sobre el barrio TEST_ONLY. Ningún viaje intermunicipal habilitado.

<!-- /coderabbit-ai-generated:v1 -->

Cada requisito se vincula con su documento, su modelo, su código, su superficie de
consumo, su prueba y su estado real. Estados posibles: `diseñado`, `implementado`,
`validado` (solo con evidencia reproducible) y `PENDING_SOURCE_VALIDATION` o
`TEST_ONLY` para los datos.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:a0056a1c940e195cb0c114ffd50554dee058562f63f2c597403b5e75a2c2e5e2 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:8f9d2c800ca186e9ed8dbc8d9a6abba8dba7b23f0e758dba96129d7a997c1858 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:b64e01bbebae34cfcb47ed9ba046989247ad5a789800d1a96d735f5f26aabecb -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:c413c2966a286537b795482fd8dd3e414719d67bfff3576ec425ce49f262d715 -->

| # | Requisito | Documento | Modelo / dato | Código | Prueba | Estado |
|---|---|---|---|---|---|---|
| 3.1 | Jerarquía país → interior | [Master plan](NATIONAL_GEOGRAPHY_MASTER_PLAN.md) §3 | `territory` + `feature` | `coverage.mjs` | `geo-coverage.test.mjs` | implementado; administrativo validado; sin polígonos administrativos certificados |
| 3.2 | Archipiélago, cayos, costas, agua | [Modelo](GEOSPATIAL_DATA_MODEL.md) §3 | `coastline`, `water`, `waterway` | `osm-import.mjs` | `geo-osm-import.test.mjs` | implementado con datos sintéticos `TEST_ONLY` |
| 4.1 | Capa física | Master plan §4 | `landuse`, `water`, `park` | `osm-import.mjs` | `geo-osm-import.test.mjs` | parcial; sin datos reales |
| 4.2 | División territorial | Master plan §3-4 | catálogo ONEI | `coverage.mjs` | `geo-coverage.test.mjs` | administrativo validado; sin polígonos |
| 4.3 | Asentamientos y urbanismo | Master plan §4 | `place`, `settlement`, `landuse` | `osm-import.mjs` | `geo-osm-import.test.mjs` | parcial |
| 4.4 | Red vial completa | [Rutas](ROAD_NETWORK_AND_ROUTING.md) | `road`, `class`, `accessibility` | `road-graph.mjs` | `geo-road-graph.test.mjs` | validado con geometría sintética |
| 4.5 | Elementos urbanos | Master plan §4 | aceras, plazas, parques | `osm-import.mjs` | `geo-osm-import.test.mjs` | parcial |
| 4.6 | Edificaciones | Master plan §4 | `building`, `address` | `osm-import.mjs` | `geo-osm-import.test.mjs` | implementado con datos sintéticos |
| 4.7 | Transporte | Master plan §4 | `transport-stop`, `railway` | `osm-import.mjs` | `geo-osm-import.test.mjs` | parcial (sin red de larga distancia) |
| 5 | Fuentes y procedencia | [Fuentes](DATA_SOURCES_AND_LICENSES.md) | `sources[]`, `sourceId` | `provenance.mjs` | `geo-provenance.test.mjs` | validado; paquetes sintéticos; GeoNames y Natural Earth solo como referencia |
| 5 | Licencias y atribución | Fuentes §4-5 | `LICENSE_REGISTRY` | `provenance.mjs` | `geo-provenance.test.mjs` | validado; ODbL pendiente de decisión |
| 6 | Geometrías Point/Line/Polygon | Modelo §3 | GeoJSON | `geometry.mjs` | `geo-geometry.test.mjs` | validado con datos sintéticos |
| 6 | CRS y conversión | Modelo §4 | EPSG:4326 → UTM → ENU → 3857 | `crs.mjs` | `geo-crs.test.mjs` | validado |
| 6 | Validación topológica | Modelo §7 | hallazgos y cuarentena | `validate.mjs` | `geo-*.test.mjs` | validado con datos sintéticos |
| 7 | Flujo de datos | Master plan §5 | pipeline en memoria | `bundle.mjs`, `validate.mjs`, `osm-import.mjs` | `geo-consolidacion.test.mjs`, `geo-osm-import.test.mjs` | implementado; importador endurecido con límites; **sin artefactos reales del piloto** |
| 7 | Fuente de verdad | Master plan §6 | tabla de autoridades | arquitectura | revisión de diseño | diseñado |
| 7 | PostgreSQL/PostGIS | Master plan §7 | — | — | — | **no evaluado en código** |
| 8 | Partición y LOD | [Escenas](SCENE_PARTITIONING_AND_STREAMING.md) | `scene`, `grid`, `lod` | `partition.mjs` | `geo-partition.test.mjs` | validado con datos sintéticos; incluye vistas administrativas, edificios y transiciones de zoom; `interior` solo TEST_ONLY |
| 8 | Streaming y caché | Escenas §5-6 | `SceneStore` | `scene-store.mjs` | `geo-partition.test.mjs` | validado; verifica `contentHash` |
| 9 | Red de navegación | Rutas §2-3 | grafo | `road-graph.mjs` | `geo-road-graph.test.mjs` | validado; separa elevación, puentes y túneles |
| 9 | Navegación peatonal | Rutas §3 | `accessibility.pedestrian` | `road-graph.mjs` | `geo-road-graph.test.mjs` | validado (`sourceNodeIds`) |
| 9 | Navegación por destino | [Integración](GAME_GEOGRAPHY_INTEGRATION.md) §4 | `TravelIntent` | — | dispositivo de prueba sintético | diseñado; no en producción |
| 10 | Conexiones y transporte | Rutas §7 | nodos de transporte | — | — | diseñado; no implementado |
| 11 | Edificios y accesos | Integración §7 | `building`, `entrance`, `interior` | interior.mjs | geo-partition.test.mjs | GIS TEST_ONLY sin plano persistido. Puertas P2 ficticias: zona persistida en PlayerStateStore, 0033/0034 y test:pg-p2 |
| 12 | Cobertura nacional | [Cobertura](CUBA_GEOGRAPHIC_COVERAGE.md) | 16 + 168 | `coverage.mjs` | `geo-coverage.test.mjs` | 168 municipios en `reference-only`; 0 con geometría |
| 13 | Piloto Camagüey | [Roadmap](NATIONAL_GEOGRAPHY_ROADMAP.md) §Fase 3 | paquete `cuba-camaguey-centro` | no incluido | no incluido | **`PENDING_SOURCE_VALIDATION`; no publicado ni jugable** |
| 14 | Documentación | `docs/geography/` | 10 documentos | — | revisión | implementado |
| 15 | Rama y PR | — | — | — | — | rama `integrate/geografia-consolidada (#134)` |
| 16 | Pruebas | Este documento | sintéticas `TEST_ONLY` | `tests/geo-*.test.mjs` | `node --test` | ejecutadas localmente |
| 17 | Rendimiento | Escenas §8 | teselas y presupuesto | `scene-store.mjs` | `geo-partition.test.mjs` | contrato de presupuesto; sin medición real |
| 18 | Seguridad e integridad | Integración §4, Master plan §8 | hash, versión, autoridad | `canonical.mjs`, `partition.mjs` | `geo-partition.test.mjs` | hash verificado; servidor real pendiente |
| 19 | Reglas de calidad | Master plan §2 | principios | revisión | revisión | cumplido con datos sintéticos |

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

## Requisitos no cubiertos todavía

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:8ca493fda75581fbb74d36422c4312f52ace074b3205c0abb4247d48f16e0ac9 -->

| Requisito | Motivo | Siguiente paso |
|---|---|---|
| Geometrías reales del piloto | no hay validación de fuente ni decisión de licencia | expediente de procedencia y contraste oficial (`PENDING_SOURCE_VALIDATION`) |
| Polígonos de provincias y municipios | no hay fuente oficial autorizada | localizar fuente compatible y registrar licencia |
| Barrios, repartos y consejos populares | OSM no los tiene completos | fuente municipal o levantamiento |
| Manzanas y parcelas | no hay datos catastrales | fuente catastral autorizada |
| Aceras y cruces peatonales | cobertura OSM desigual | importar `sidewalk`/`crossing` y revisar |
| Ferrocarril, puertos y aeropuertos | fuera del alcance actual | capa 7 y nodos de transporte |
| Interiores reales | no hay datos | plantillas y accesos revisados |
| PostGIS | no se justificó | evaluar cuando haya consultas espaciales de servidor |
| Servidor y Phaser sobre grafo GIS | fase 6 pendiente; P2 local persiste | adaptador y endpoint `/travel` |
| 168 municipios | fase 7 | importación progresiva con fuente validada |

<!-- /coderabbit-ai-generated:v1 -->

## Cómo verificar

```bash
node --test tools/world-content/tests/geo-*.test.mjs
npm --prefix tools/world-content run test:geo
```

La matriz de cobertura se genera con `renderCoverageMarkdown(buildCoverageMatrix(...))`
a partir del registro vacío `tools/world-content/data/geo-registry.json`.
