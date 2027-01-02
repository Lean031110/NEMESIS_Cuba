# Documentación de arte y recursos

Autoridad: `docs/24_VISUAL_ART_DIRECTION_AND_ASSET_PIPELINE.md` y VIS-001
(`docs/architecture/WORLD_ASSET_AND_HOUSING_VISUAL_RULES.md`). Esta carpeta
describe **cómo** se aplica esa dirección; no la redefine.

| Documento | Para qué |
| --- | --- |
| `ART_DIRECTION_BIBLE.md` | Reglas visuales convertidas en comprobaciones |
| `ASSET_PIPELINE.md` | Recorrido de una entrega y comandos |
| `ASSET_REGISTRY.md` | Registro canónico, manifiesto de arte y biblioteca del motor |
| `ASSET_JSON_SCHEMA.md` | Esquemas y ejemplos de contrato |
| `ASSET_VALIDATION.md` | Códigos de error y severidades |
| `VISUAL_QA.md` | Cola de revisión y composición de prueba |
| `LICENSES.md` | Procedencia, estados y altas |
| `PROCEDURAL_GENERATION.md` | Principios de generación determinista |
| `TERRAIN_GENERATOR.md` | Materiales, máscaras y transiciones |
| `BUILDING_GENERATOR.md` | Módulos y reglas de compatibilidad |
| `ROAD_GENERATOR.md` | Grafo de calles, autotiles y validación |
| `ANIMATION_SYSTEM.md` | Manifiestos, validadores y mapeo a Phaser |
| `DAY_NIGHT_SYSTEM.md` | Tabla de luz y tinte por capas |
| `SEASONAL_SYSTEM.md` | Estación climática vs calendario |
| `WEATHER_SYSTEM.md` | Perfiles regionales y compuerta de presentación |
| `PHASER_ASSET_INTEGRATION.md` | Qué está conectado hoy y qué falta |
| `ASSET_BACKLOG.md` | Decisiones abiertas y próximos lotes |

Comandos de referencia:

```bash
npm run assets:check
npm run assets:sync
npm run assets:ingest:dry
npm run assets:generate
npm run test:assets
```

Todo el arte actual es un placeholder de código etiquetado. Nada está aprobado
como arte final: la biblioteca depende de la primera entrega de Krea y de cerrar
`VIS-001` y `LIGHT-001`. Ver `ASSET_BACKLOG.md`.
