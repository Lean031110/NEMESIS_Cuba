# Geografía de NÉMESIS CUBA

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:f7ce6a2f1a5d93b1c7a97f82ebdf74ab3c9d99ec67a1eaaaea162eecc0e7d2b7 -->

El registro de paquetes jugables está vacío. El catálogo cubre 168 municipios. Los puntos de [GeoNames](SETTLEMENTS.md) (CC BY 4.0) y la línea de [Natural Earth](CORRIDOR.md) (dominio público) son referencias, no mapas urbanos ni rutas jugables. No hay polígonos administrativos certificados ni escenas reales de Camagüey habilitadas. GEO-001 sigue en `PENDING_SOURCE_VALIDATION`.

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:fdfa05deda01c54dc2bc982ae5f0b98501fb29c45a0ff6bd7d39a55ad3f2607b -->

## Composición sobre main 387e84a

El árbol de prueba f4b5b3b conserva la cola P2 común y el mobiliario opcional. Sobre él se sincronizaron #121 (3c601ba, cinco archivos), #124 (f305e4e), #125 (7bc5ef1), #126 (386488c) y #128 (ef49391) con #117 (1e412a2); #129 (332ebbb) incorpora #124. #130 (10758af) incorpora #127 (2578246) sobre main. Los padres del merge permiten recuperar cada árbol sin repetir cherry-picks. El generador de planos no autoriza puertas: P2 usa únicamente su registro y las migraciones 0033 y 0034 originales.

- [Atlas](SETTLEMENTS.md): 168 municipios con referencias; 116 PPLA2 en 110 municipios. [Corredores](CORRIDOR.md): referencia regional, sin viajes.
- [Piloto en cuarentena](PILOT_AUDIT.md) y [licencias](DATA_SOURCES_AND_LICENSES.md). GEO-001=PENDING_SOURCE_VALIDATION.
- [Interiores](PLAYER_ZONES.md): identificador de sala con sufijo enter/exit, estado open y permiso authenticated; el servidor verifica además proximidad, actividad, versión y secuencia. La etiqueta accesible identifica la sala tras recargar.
- [Localidades](LOCALITY.md) y [mediciones](GEO_BENCHMARKS.md). Chromium no certifica Android físico.

## Estados de evidencia

<!-- /coderabbit-ai-generated:v1 -->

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
