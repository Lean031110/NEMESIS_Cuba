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
| 11 | Interiores que se abren y cierran | BUILDINGS_INTERIORS | `settlement/access.ts`, `geography-zone.ts`, `player-store.ts`, `zoneClient.ts`, `NeighborhoodScene.ts`, `GameView.tsx` | Puertas, muros, endpoints enter/exit y plano navegable | `interiors.test.ts`, `geography-zone.test.ts`, `movementClient.test.ts`, P2, E2E `interior-municipal` | 3 451 interiores + entrada/salida en navegador | DONE |
| 12 | Navegación integrada con el servidor | SERVER_PHASER | `services/api/src/geography-zone.ts`, `player-store.ts` | Zona autoritativa + viaje nacional + interiores + directorio de 168 municipios | `geography.test.ts`, `geography-zone.test.ts`, P2 PostgreSQL | 44 pruebas P2 | DONE |
| 13 | Phaser carga y descarga escenas | SCENE_PARTITION_STREAMING, SERVER_PHASER | `zoneClient.ts`, `municipalityDirectory.ts`, `NeighborhoodScene.ts`, `phaserGeography.ts` | Sectores municipales e interior completo bajo demanda | `zoneClient.test.ts`, `phaserGeography.test.ts`, E2E `viaje-municipal`, `interior-municipal` | 3 pruebas de zona + sectores y plano 200 en navegador | DONE |
| 14 | Cámara y movimiento existentes intactos | SERVER_PHASER | — | Escena piloto, cámara y zoom conservados | Suites existentes | 590 pruebas web + E2E 5 tamaños | DONE |
| 15 | Paquetes regenerables y versionados | PACKAGES_VERSIONING | `tools/geography/generate.mjs`, `coverage.ts` | `--write`/`--check` | `npm run test:geography` | 16 + 1 + 1 artefactos | DONE |
| 16 | Procedencia y clasificación correctas | PROVENANCE_LICENSES | `types.ts`, `coverage.ts` | `GAME_GENERATED`, `ADMINISTRATIVE_REFERENCE` | `canonical.test.ts`, `coverage.test.ts` | Aviso en UI | DONE |
| 17 | Pruebas unitarias, integración y E2E completas | TESTING | `tests/`, web, API, P2, E2E | 73 geografía, 590 web, 168 API, 44 P2 y E2E de 5 tamaños | Suites locales y CI | E2E OK en 360×640, 390×844, 768×1024, 1280×720 y 1366×768 | DONE |
| 18 | Workflows verdes sobre el SHA final | TESTING | `.github/workflows/ci.yml`, `e2e-browser.yml` | `test:geography`, migraciones, P2 y E2E | CI del PR #143 | 18/18 checks verdes sobre el HEAD final de la rama: Node 22, Chromium 5 tamaños, P1/P2, economía, migraciones, CodeQL, secretos, contenedor y SonarCloud | DONE |
| 19 | Documentación coincide con el código | Todos los documentos | — | Revisión de esta entrega | Revisión manual | Sin afirmaciones de certificación | DONE |
| 20 | Sin bloqueadores críticos ocultos | AUDIT, SERVER_PHASER | — | Limitaciones declaradas | — | 2 limitaciones no críticas | DONE |

## Limitaciones explícitas

1. **Autorización residencial.** El endpoint autoritativo abre edificios
   públicos. Entrar en una vivienda exige una relación de propiedad que aún no
   existe en el modelo de juego; el servidor rechaza la entrada y la UI muestra
   el motivo. Los interiores públicos sí se abren, recorren y cierran.
2. **Certificación física de rendimiento.** Solo hay mediciones en Node y
   Chromium headless; no se afirma rendimiento en móviles reales.

## Conclusión

La geografía nacional, la cobertura de los 168 municipios, la generación, las
rutas, el atlas, el streaming y los interiores navegables existen y están
probados. El servidor mantiene la zona municipal, valida el viaje y la entrada o
salida de interiores, y sirve la escena que Phaser monta. El E2E
`viaje-municipal` recorre `2301 → 3008`, carga sectores y verifica la
persistencia tras recargar; `interior-municipal` entra en una gasolinera abierta 24 h, dibuja
el plano, sale al acceso exterior y comprueba la posición autorizada. La UI
camina a un punto exterior próximo cuando el acceso está en los bordes norte u
oeste, que la colisión considera parte de la huella. Queda abierta la
certificación física de rendimiento y la autorización residencial; el veredicto
global es **COMPLETE_WITH_LIMITATIONS**.
