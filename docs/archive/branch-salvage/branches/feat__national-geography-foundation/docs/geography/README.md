<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:998543de21d6034f6ce7241a72523fba25073623c7d5cc24bc37df7389dbc5e4 -->

# Geografía de NÉMESIS CUBA

El registro público empieza vacío: 168 referencias municipales y ninguna geometría habilitada. Camagüey es investigación aislada, con dos geometrías en cuarentena, solapamientos, contraste oficial y derechos pendientes. El extracto histórico y los JSON anteriores no son recursos de distribución. No servirlos ni incluirlos en una entrega.

## Documentos

| Documento | Contenido |
|---|---|
| [Plan maestro](NATIONAL_GEOGRAPHY_MASTER_PLAN.md) | jerarquía, capas, flujo, fuente de verdad, alcance |
| [Fuentes y licencias](DATA_SOURCES_AND_LICENSES.md) | qué se usó, qué se investigó, licencias y límites |
| [Modelo geoespacial](GEOSPATIAL_DATA_MODEL.md) | entidades, geometrías, CRS, ids, validación, versionado |
| [Cobertura nacional](CUBA_GEOGRAPHIC_COVERAGE.md) | matriz generada de los 16 territorios y 168 municipios |
| [Red vial y rutas](ROAD_NETWORK_AND_ROUTING.md) | grafo, accesibilidad, rutas y red de larga distancia |
| [Escenas y streaming](SCENE_PARTITIONING_AND_STREAMING.md) | teselas, LOD, portales, caché y precarga |
| [Integración con el juego](GAME_GEOGRAPHY_INTEGRATION.md) | servidor, movimiento, Phaser e interiores |
| [Hoja de ruta](NATIONAL_GEOGRAPHY_ROADMAP.md) | fases, dependencias y criterios de aceptación |
| [Trazabilidad](TRACEABILITY_MATRIX.md) | requisito → documento → código → prueba → estado |

## Validación aislada

`geo:build` genera en memoria y emite únicamente huellas SHA-256. `geo:check` compara esas huellas con `scripts/pilot-hashes.json`. Las pruebas de carga y navegación leen los artefactos reconstruidos en memoria. Un resultado reproducible no acredita derechos ni precisión cartográfica. El cliente importa `@nemesis/world-content/geo/client`, sin dependencias de Node.

## Comandos

```bash
npm run test:geography
npm run geo:build
npm run geo:check
```


<!-- /coderabbit-ai-generated:v1 -->
