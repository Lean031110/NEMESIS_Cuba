# Matriz de trazabilidad

Leyenda: **DONE** implementado y probado; **PARTIAL** implementado en una capa,
pendiente otra; **PENDING** no ejecutado; **BLOCKED** impedimento externo.

| # | Requisito | Documentación | Módulo | Implementación | Prueba | Evidencia | Estado |
| ---: | --- | --- | --- | --- | --- | --- | --- |
| 1 | 16 territorios de primer nivel | ADMINISTRATIVE_CATALOG | `administrative.ts` | Catálogo + hash | `administrative.test.ts` | 16/16 | DONE |
| 2 | 168 municipios registrados y conectados | ADMINISTRATIVE_CATALOG, COVERAGE_168 | `administrative.ts`, `navigation/nationalNetwork.ts` | Catálogo + 168 nodos | `coverage.test.ts`, `navigation.test.ts` | 168/168 | DONE |
| 3 | Representación geográfica de juego por municipio | PROCEDURAL_GENERATION | `settlement/generator.ts` | `generateSettlement` | `settlement.test.ts` | 168 paquetes | DONE |
| 4 | Localidad o zona representativa | COVERAGE_168 | `settlement/naming.ts` | Localidad + spawn | `settlement.test.ts` | 168 localidades | DONE |
| 5 | Generación determinista y modular | PROCEDURAL_GENERATION, PACKAGES_VERSIONING | `rng.ts`, `canonical.ts` | Semilla + SHA-256 | `canonical.test.ts`, `settlement.test.ts` | Hashes estables | DONE |
| 6 | Calles, barrios, manzanas y edificios coherentes | PROCEDURAL_GENERATION | `settlement/generator.ts`, `settlement/buildings.ts` | Layout + validación | `settlement.test.ts`, `geometry.test.ts` | 11 307 calles, 4 257 edificios | DONE |
| 7 | Sectores conectados y recorribles | SCENE_PARTITION_STREAMING | `streaming/partition.ts`, `streaming/stream.ts` | Partición + grafo local | `streaming.test.ts`, `navigation.test.ts` | Grafo conexo | DONE |
| 8 | Red nacional de transporte | STREETS_NAVIGATION_TRANSPORT | `navigation/nationalNetwork.ts` | Carretera, tren, ferri, avión | `navigation.test.ts` | 168 nodos | DONE |
| 9 | Rutas verificables entre territorios | STREETS_NAVIGATION_TRANSPORT | `navigation/graph.ts`, `nationalValidation.ts` | A*, Dijkstra, auditoría | `navigation.test.ts`, `coverage.test.ts` | Rutas de referencia | DONE |
| 10 | Accesos válidos en edificios interactivos | BUILDINGS_INTERIORS | `settlement/access.ts` | Validación tipada | `interiors.test.ts` | 3 451 interiores | DONE |
| 11 | Interiores que se abren y cierran | BUILDINGS_INTERIORS | `settlement/access.ts`, `streaming/sceneExport` | Puertas + salida | `interiors.test.ts` | API y módulo | PARTIAL: falta montaje en `GameView` |
| 12 | Navegación integrada con el servidor | SERVER_PHASER | `services/api/src/geography.ts` | API de solo lectura | `services/api/src/geography.test.ts` | 9 pruebas | PARTIAL: no mueve personajes |
| 13 | Phaser carga y descarga escenas | SCENE_PARTITION_STREAMING, SERVER_PHASER | `apps/web/src/game/geography/*` | Cargador + puente | `phaserGeography.test.ts`, `httpSectorLoader.test.ts` | 8 pruebas | PARTIAL: no montado en la escena jugable |
| 14 | Cámara y movimiento existentes intactos | SERVER_PHASER | — | Sin cambios en `GameView`/movimiento | Suites existentes | `main` intacto | DONE |
| 15 | Paquetes regenerables y versionados | PACKAGES_VERSIONING | `tools/geography/generate.mjs`, `coverage.ts` | `--write`/`--check` | `npm run test:geography` | 16 + 1 + 1 artefactos | DONE |
| 16 | Procedencia y clasificación correctas | PROVENANCE_LICENSES | `types.ts`, `coverage.ts` | `GAME_GENERATED`, `ADMINISTRATIVE_REFERENCE` | `canonical.test.ts`, `coverage.test.ts` | Aviso en UI | DONE |
| 17 | Pruebas unitarias, integración y E2E completas | TESTING | `tests/`, web, API, E2E | 101 pruebas + paso E2E | Suites locales | E2E no ejecutado aquí | PARTIAL |
| 18 | Workflows verdes sobre el SHA final | TESTING | `.github/workflows/ci.yml` | Paso `test:geography` | CI del PR | Pendiente de ejecutar | PENDING |
| 19 | Documentación coincide con el código | Todos los documentos | — | Revisión de esta entrega | Revisión manual | Sin afirmaciones de certificación | DONE |
| 20 | Sin bloqueadores críticos ocultos | AUDIT, SERVER_PHASER | — | Limitaciones declaradas | — | 2 pendientes explícitos | DONE |

## Pendientes explícitos

1. **Montaje del paquete geográfico en la escena Phaser jugable** (#11 y #13).
   Requiere una tarea de integración con cámara, portal y persistencia; no se
   declara hecha.
2. **Movimiento autoritativo entre municipios** (#12). Requiere almacén de zona
   municipal, migración y pruebas concurrentes; no se declara hecho.
3. **CI verde y E2E ejecutado sobre el HEAD final** (#17 y #18). Depende de abrir
   la PR y ejecutar los workflows.
4. **Certificación física de rendimiento.** Solo hay mediciones en Node; no se
   afirma rendimiento en móviles reales.

## Conclusión

La geografía nacional, la cobertura de los 168 municipios, la generación, las
rutas, los accesos, el atlas, la API y el streaming existen y están probados. La
integración jugable completa y el CI del PR siguen abiertos; por eso el veredicto
global es **IN_PROGRESS**, no `COMPLETE`.
