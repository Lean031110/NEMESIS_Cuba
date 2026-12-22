# Benchmarks geográficos sintéticos

**Estado:** `TEST_ONLY`. Sin datos reales de Camagüey y sin cobertura geográfica
real declarada. GEO-001 sigue en `PENDING_SOURCE_VALIDATION`.

## Alcance

`tools/world-content/benchmarks/geo-benchmark.mjs` mide con fixtures sintéticas
reproducibles:

1. Transformaciones CRS (WGS84 → UTM → WGS84 → ENU local).
2. Importador OSM/XML (`parseOsmXml` y `osmToFeatures`).
3. Validación de geometrías y topología (`validateGeometry`,
   `validateArealTopology`, `validateGeoBundle`).
4. Construcción del grafo peatonal (`buildRoadGraph`, ruta, `nearestNode`,
   `snapToEdge`).
5. Particionado y portales (`buildSceneSet`, `verifyPortalContinuity`).
6. Límites de entrada y consumo de memoria (RSS máximo del proceso).

Las fixtures viven en `tools/world-content/benchmarks/geo-fixtures.mjs`. Usan un
origen de prueba (`-77.0, 21.0`), fuente `kind: 'synthetic'` y `dataProvenance:
'synthetic'`. No contienen geometrías reales.

## Límites por defecto

| Medida | Límite |
|---|---|
| Tamaño OSM/XML | 8 MiB |
| Nodos OSM | 200 000 |
| Vías OSM | 100 000 |
| Elementos geográficos | 100 000 |
| Teselas de escena | 4 096 |
| RSS máximo del proceso | 1 GiB |
| Duración de un paso | 60 s |

Si un límite se supera, el benchmark termina con `status: FAIL` y código de
salida distinto de cero. `assertInputLimits` y `inputLimitViolations` permiten
reutilizar los mismos límites en pruebas.

## Ejecución

```sh
node --test tools/world-content/tests/geo-benchmark.test.mjs
node tools/world-content/benchmarks/geo-benchmark.mjs --scale small
node tools/world-content/benchmarks/geo-benchmark.mjs --scale medium
node tools/world-content/benchmarks/geo-benchmark.mjs --scale large --out /tmp/geo-benchmark-large.json
```

Escalas: `small` (rejilla 8), `medium` (rejilla 24) y `large` (rejilla 48).
El informe JSON indica `testOnly: true`, tiempos por paso, memoria, entradas y
violaciones.

## Muestra medida

Ejecución local con Node 22 sobre `medium` (rejilla 24, 625 nodos OSM, 50 vías,
626 elementos, 182 teselas). Los tiempos varían según la máquina; sirven de
referencia reproducible, no como compromiso de rendimiento.

| Paso | Tiempo | Detalle |
|---|---:|---|
| `crs-transformations` | 27.7 ms | 11 520 iteraciones, error máximo 0.000096 m |
| `osm-xml-import` | 12.5 ms | 71 756 bytes, 625 nodos, 50 vías |
| `geometry-topology-validation` | 72.1 ms | 626 elementos, 0 hallazgos |
| `pedestrian-graph-build` | 17.8 ms | 625 nodos, 1 200 aristas, 621 cruces |
| `partition-portals` | 251.5 ms | 182 escenas, 600 portales, 0 problemas |

Memoria: RSS pico 194 347 008 bytes. Violaciones: ninguna. `status: PASS`.

## Prohibiciones

- No usar datos reales ni geometrías de Camagüey en estas fixtures.
- No afirmar cobertura geográfica real ni disponibilidad de fuentes.
- No importar binarios ni assets; este benchmark no toca contenido visual.
