# Geografía de NÉMESIS CUBA

El registro público empieza vacío: 168 referencias municipales y ninguna geometría
habilitada. Esta entrega rescata el motor y los contratos geográficos, pero **no
incluye geometrías reales**: ni extracciones OSM, ni `geo.json`, ni escenas
generadas del piloto de Camagüey.

## Estados de evidencia

| Estado | Uso |
|---|---|
| `TEST_ONLY` | Datos sintéticos de prueba (`geo-helpers.mjs`). No simulan geografía cubana y no se cargan en producción. El modo producción rechaza fuentes `synthetic`. |
| `PENDING_SOURCE_VALIDATION` | Cualquier geometría real futura, incluido el piloto de Camagüey. Falta contraste con fuente oficial, revisión de licencia y atribución, y decisión del propietario. |
| `VALIDATED` | Solo con evidencia reproducible registrada; ninguna geometría real alcanza este estado todavía. |

Un resultado reproducible no acredita derechos ni precisión cartográfica, y las
pruebas sintéticas no autorizan publicar datos reales.

## Documentos

| Documento | Contenido |
|---|---|
| [Plan maestro](NATIONAL_GEOGRAPHY_MASTER_PLAN.md) | jerarquía, capas, flujo, fuente de verdad, alcance |
| [Fuentes y licencias](DATA_SOURCES_AND_LICENSES.md) | qué se investigó, licencias, límites y decisiones pendientes |
| [Modelo geoespacial](GEOSPATIAL_DATA_MODEL.md) | entidades, geometrías, CRS, ids, validación, versionado |
| [Cobertura nacional](CUBA_GEOGRAPHIC_COVERAGE.md) | matriz generada de los 16 territorios y 168 municipios |
| [Red vial y rutas](ROAD_NETWORK_AND_ROUTING.md) | grafo, accesibilidad peatonal, rutas y red de larga distancia |
| [Escenas y streaming](SCENE_PARTITIONING_AND_STREAMING.md) | teselas, LOD, portales, caché y precarga |
| [Integración con el juego](GAME_GEOGRAPHY_INTEGRATION.md) | servidor, movimiento, Phaser e interiores |
| [Hoja de ruta](NATIONAL_GEOGRAPHY_ROADMAP.md) | fases, dependencias y criterios de aceptación |
| [Trazabilidad](TRACEABILITY_MATRIX.md) | requisito → documento → código → prueba → estado |

## Validación del motor

Las pruebas geográficas usan exclusivamente geometrías sintéticas `TEST_ONLY`.
El cliente importa `@nemesis/world-content/geo/client`, sin dependencias de Node.
El registro `tools/world-content/data/geo-registry.json` contiene `packages: []`.

```bash
node --test tools/world-content/tests/geo-*.test.mjs
npm --prefix tools/world-content run test:geo
```

Existe el módulo importador `src/geo/osm-import.mjs` con límites de tamaño,
memoria y proceso, pero no hay datos del piloto ni geometrías reales incluidas
en esta rama. Las pruebas de importación usan extractos sintéticos `TEST_ONLY`.
