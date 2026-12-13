# Geografía de NÉMESIS CUBA

Este directorio contiene la arquitectura geográfica nacional. La geografía de
Cuba **no está completa**: el motor está implementado y validado con un
municipio real (Camagüey), y el resto del país está diseñado pero sin geometría.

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

## Estado en una línea

Diseñado para todo el país, implementado y validado en el Centro Histórico de
Camagüey, publicado como artefacto versionado, **no jugable todavía**.

## Comandos

```bash
npm run test:geography
npm run geo:build
npm run geo:check
```
