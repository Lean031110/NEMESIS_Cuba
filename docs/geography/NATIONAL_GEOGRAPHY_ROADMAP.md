# Hoja de ruta de la geografía nacional

Estado de cada fase: **diseñada**, **implementada**, **validada**, **publicada**
o **jugable**. No se declara una fase completa si solo está diseñada. Los datos
sintéticos de prueba son `TEST_ONLY`; cualquier geometría real queda
`PENDING_SOURCE_VALIDATION`.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:024b6a580067ade31e93909e22ffb37205a2fc597f94deeedfe95572a86e3b57 -->

| Fase | Objetivo | Estado |
|---|---|---|
| 1. Auditoría y diseño nacional | arquitectura, fuentes, modelo, cobertura, estrategia | **diseñada** y documentada |
| 2. Núcleo geoespacial | geometría, CRS, validación, procedencia, versionado | **implementada** y **validada** con pruebas sintéticas |
| 3. Geografía real piloto | primera zona real de Camagüey | **`PENDING_SOURCE_VALIDATION`**; geometrías no incluidas |
| 4. Red de navegación | grafo, accesibilidad, rutas, alternativas | **implementada** y **validada** con pruebas sintéticas |
| 5. Escenas y streaming | teselas, LOD, portales, caché, precarga | **implementada** y **validada** con pruebas sintéticas |
| 6. Integración del juego | servidor, movimiento, Phaser, interiores | P2 TEST_ONLY implementado; red GIS pendiente |
| 7. Expansión nacional | resto de municipios | **no iniciada** |

<!-- /coderabbit-ai-generated:v1 -->

## Fase 1 — Auditoría y diseño nacional

Entregables: estos documentos, matriz de cobertura de los 168 municipios,
registro de fuentes y licencias, decisión de CRS y modelo geométrico, estrategia
de escenas y streaming, y contrato de integración. **Cumplido.**

## Fase 2 — Núcleo geoespacial

Implementado en `tools/world-content/src/geo/`:

- `crs.mjs`: WGS84 ↔ UTM ↔ ENU ↔ Web Mercator.
- `geometry.mjs`: validación, bbox, área, longitud, intersección, recorte,
  solapamiento.
- `osm-import.mjs`: parser OSM XML endurecido con límites de tamaño, memoria y
  proceso; clasificación, accesibilidad, multipolígonos con asignación de huecos
  por contención real.
- `bundle.mjs`: normalización, cuantización, `contentHash`, estadísticas.
- `validate.mjs`: hallazgos, cuarentena, solapamientos, extensión.
- `provenance.mjs`: fuentes, licencias, atribución, estados de evidencia.
- `road-graph.mjs`: grafo, rutas, alternativas, proximidad, modos peatonal y
  vehicular.
- `partition.mjs`: teselas, LOD, portales, hashes.
- `scene-store.mjs`: caché LRU, precarga, reintentos, verificación de hash.
- `coverage.mjs`: matriz nacional y documento generado.
- `pipeline.mjs`: servicio de lectura y marca de paquete validado.

Criterios de aceptación:

- pruebas geográficas sintéticas en verde,
- artefactos deterministas con `contentHash`,
- procedencia y licencia en cada elemento de un paquete sintético,
- modo producción rechaza fuentes `synthetic` (`TEST_ONLY`).

**Cumplido con datos sintéticos.**

## Fase 3 — Geografía real piloto

**No incluida en esta entrega.** El piloto de Camagüey (extracto OSM, `geo.json`,
escenas y `report.json`) se retiró del repositorio y queda
`PENDING_SOURCE_VALIDATION`.

Pendiente antes de recuperarlo:

- expediente de procedencia con titular, fuente original, licencia, permiso de
  redistribución, atribución y hash por conjunto de datos,
- contraste con fuente oficial y revisión de límites,
- decisión del propietario sobre ODbL/share-alike,
- entradas de edificios desde la fuente (no derivadas por heurística),
- revisión visual en Phaser.

**No validada ni publicable.**

## Fase 4 — Red de navegación

Contrato implementado y cubierto por `geo-road-graph.test.mjs` con datos
sintéticos: conectividad por `sourceNodeIds`, cruces sin nodo, sentido único,
`foot=no`, rutas alternativas y nodos o aristas prohibidos.

Pendiente:

- métricas y conectividad de una red real validada,
- red de larga distancia y nodos de transporte,
- restricciones por pendiente y silla de ruedas.

## Fase 5 — Escenas y streaming

Contrato implementado y cubierto por `geo-partition.test.mjs` con datos
sintéticos: teselas, LOD, vistas administrativas `country`, `province` y
`municipality`, escenas por edificio, portales recíprocos, `contentHash`, caché
LRU, precarga, reintentos y presupuesto de bytes.

Pendiente:

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:72ab63b9a095330036a2c8f2a3af9001dd8527e1d3d49f45116d1b4a13074edd -->

- escenas reales (no incluidas),
- límites administrativos oficiales en las vistas generales,
- interiores (`interior` solo TEST_ONLY),
- recorte de polígonos grandes,
- compresión de transporte.

<!-- /coderabbit-ai-generated:v1 -->

## Fase 6 — Integración del juego

Diseño en [GAME_GEOGRAPHY_INTEGRATION.md](GAME_GEOGRAPHY_INTEGRATION.md).

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:1dadf7a3cbe14b7d1a6c4998e1ad22631d3690428d294618a9e23e5709a716b8 -->

P2 ya persiste y confirma transiciones rectangulares TEST_ONLY. Siguen pendientes GeoMovementSurface, grafo publicado, transferencia entre localidades y streaming sobre vías reales. El detalle visual local de #135 no autoriza viajes.

<!-- /coderabbit-ai-generated:v1 -->

## Fase 7 — Expansión nacional

Orden propuesto:

1. **Camagüey completo** (13 municipios), solo con fuentes validadas.
2. **Provincias orientales** con buena cobertura OSM.
3. **La Habana** (15 municipios) por densidad y valor.
4. **Resto del país** según la matriz de cobertura.

Por cada municipio: localizar fuente y licencia, registrar procedencia, importar
geometría, validar topología, construir grafo, generar escenas, revisar en el
juego y marcar `verified` solo con evidencia. **No iniciada.**

## Decisiones pendientes del propietario

1. Licencia ODbL y share-alike para producción.
2. Autorización de cartografía oficial cubana.
3. Qué datos se versionan en el repositorio y cuáles se sirven externamente.
4. Si se acepta que el piloto use OSM como fuente principal.
5. Umbral de verificación visual y de navegación para marcar `verified`.

## Riesgos

| Riesgo | Impacto | Mitigación |
|---|---|---|
| Cobertura OSM desigual | municipios sin calles | matriz de cobertura y fuentes alternativas |
| Licencia share-alike | bloqueo legal | decisión del propietario antes de publicar |
| Datos reales sin validar | uso o distribución indebida | `PENDING_SOURCE_VALIDATION` y registro vacío |
| Paquetes grandes | móvil lento | teselas, LOD, caché y presupuesto |
| Componentes desconectados | rutas incompletas | informe de componentes y revisión |
| Falta de interiores | no se puede entrar | plantillas y accesos desde la fuente |
