# Hoja de ruta de la geografía nacional

Estado de cada fase: **diseñada**, **implementada**, **validada**, **publicada**
o **jugable**. No se declara una fase completa si solo está diseñada.

| Fase | Objetivo | Estado |
|---|---|---|
| 1. Auditoría y diseño nacional | arquitectura, fuentes, modelo, cobertura, estrategia | **diseñada** y documentada |
| 2. Núcleo geoespacial | geometría, CRS, importadores, validación, procedencia, versionado | **implementada** y **validada** con pruebas |
| 3. Geografía real piloto | primera zona real de Camagüey | **implementada** y **validada**; no publicada ni jugable |
| 4. Red de navegación | grafo, accesibilidad, rutas, alternativas | **implementada** y **validada** en el piloto |
| 5. Escenas y streaming | teselas, LOD, portales, caché, precarga | **implementada** y **validada** en el piloto |
| 6. Integración del juego | servidor, movimiento, Phaser, interiores | **diseñada**; no implementada |
| 7. Expansión nacional | resto de municipios | **no iniciada** |

## Fase 1 — Auditoría y diseño nacional

Entregables:

- este conjunto de documentos,
- matriz de cobertura de los 168 municipios,
- registro de fuentes y licencias,
- decisión de CRS y modelo geométrico,
- estrategia de escenas y streaming,
- contrato de integración.

Criterio de aceptación: cualquier municipio puede describirse con los mismos
campos y estados sin crear un sistema nuevo. **Cumplido.**

## Fase 2 — Núcleo geoespacial

Implementado en `tools/world-content/src/geo/`:

- `crs.mjs`: WGS84 ↔ UTM ↔ ENU ↔ Web Mercator.
- `geometry.mjs`: validación, bbox, área, longitud, intersección, recorte,
  solapamiento.
- `osm-import.mjs`: parser OSM XML, clasificación, accesibilidad, multipolígonos.
- `bundle.mjs`: normalización, cuantización, hash, estadísticas.
- `validate.mjs`: hallazgos, cuarentena, solapamientos, extensión.
- `provenance.mjs`: fuentes, licencias, atribución.
- `road-graph.mjs`: grafo, rutas, alternativas, proximidad.
- `partition.mjs`: teselas, LOD, portales, hashes.
- `scene-store.mjs`: caché LRU, precarga, reintentos.
- `coverage.mjs`: matriz nacional y documento generado.
- `pipeline.mjs`: servicio de lectura para el cliente.
- `json-format.mjs`: serialización determinista y compacta.

Criterios de aceptación:

- 58 pruebas geográficas en verde,
- artefactos deterministas (`--check`),
- 0 errores de validación en el piloto,
- procedencia y licencia en cada elemento.

**Cumplido.**

## Fase 3 — Geografía real piloto

Zona: Centro Histórico de Camagüey y vías completas que lo cruzan.

| Dato | Valor |
|---|---|
| Elementos | 3 595 |
| Vías | 371 |
| Edificios | 2 821 |
| Puntos de interés | 317 |
| Parques | 44 |
| Paradas | 12 |
| Asentamientos | 3 |
| Agua | 1 masa + 2 cursos |
| Fuente | OSM, ODbL 1.0 |
| Errores | 0 |
| Avisos | 3 (share-alike, fuente no contrastada, 1 787 solapamientos) |
| Cuarentena | 2 |

Criterio de aceptación: la zona demuestra calles reales, intersecciones,
edificios, obstáculos, puntos de interés, navegación y transiciones.
**Cumplido en pruebas; no publicado ni jugable.**

Pendiente:

- entradas de edificios desde la fuente (hoy se derivan en la prueba),
- aceras y cruces peatonales explícitos,
- revisión visual en Phaser,
- aprobación de licencia.

## Fase 4 — Red de navegación

| Métrica | Valor |
|---|---|
| Nodos | 1 301 |
| Aristas | 1 542 |
| Aristas peatonales | 1 517 |
| Aristas vehiculares | 943 |
| Intersecciones | 390 |
| Componentes | 24 |
| Componente mayor | 1 261 (96,9 %) |
| Vías con nombre | 107 |
| Longitud total | 49 819,11 m |

Criterio de aceptación: rutas válidas, alternativas, rechazo de destinos fuera
de red y respeto de sentido único y accesibilidad. **Cumplido.**

Pendiente:

- conectar los 24 componentes o declarar cuáles son islas reales,
- red de larga distancia y nodos de transporte,
- restricciones por pendiente y silla de ruedas.

## Fase 5 — Escenas y streaming

| Métrica | Barrio | Ciudad |
|---|---:|---:|
| Teselas | 121 | 9 |
| Portales | 224 | 84 |
| Aristas | 1 654 | 1 584 |
| Peso | 2,0 MB | 316 KB |

Criterio de aceptación: portales recíprocos, hash verificable, LOD sin edificios
en ciudad, caché y precarga. **Cumplido.**

Pendiente:

- vistas `country`, `province` y `municipality`,
- recorte de polígonos grandes,
- compresión de transporte.

## Fase 6 — Integración del juego

Diseño en [GAME_GEOGRAPHY_INTEGRATION.md](GAME_GEOGRAPHY_INTEGRATION.md).

Entregables pendientes:

1. Adaptador `GeoMovementSurface` sobre el grafo.
2. Endpoint `POST /worlds/:worldId/players/me/travel`.
3. Confirmación de posición y cambio de escena en el servidor.
4. Carga de escenas en el cliente con `createSceneStore`.
5. Render de teselas en Phaser sin grados.
6. Interiores y accesos validados por el servidor.
7. Pruebas contra el servicio real, no contra el simulador.

Criterio de aceptación: recorrido completo de la sección 16 de la misión contra
el servidor real, con dos jugadores y posición confirmada por el servidor.

**No iniciada.**

## Fase 7 — Expansión nacional

Orden propuesto:

1. **Camagüey completo** (13 municipios). Extender el piloto al municipio y a la
   ciudad capital.
2. **Provincias orientales** con buena cobertura OSM (Santiago de Cuba, Holguín,
   Granma, Guantánamo, Las Tunas).
3. **La Habana** (15 municipios) por densidad y valor.
4. **Resto del país** según la matriz de cobertura.

Por cada municipio:

1. localizar fuente y licencia,
2. registrar procedencia,
3. importar geometría,
4. validar topología,
5. construir grafo,
6. generar escenas,
7. revisar en el juego,
8. marcar `verified` solo con evidencia.

Criterio de aceptación: agregar un municipio no requiere código nuevo, solo
datos y una entrada en el registro.

**No iniciada.**

## Dependencias y PR

| PR | Estado | Relación |
|---|---|---|
| #37 World Content Registry | Draft, atrasada | su núcleo ya está en la línea territorial; no se fusiona completa |
| #43 National Territory Frontend | integrada | se reutiliza su modelo de escena y contenido |
| #70 Interactive Places | integrada | se conserva la interacción y la proximidad |
| #65 Metabolismo e instituciones | abierta | el adaptador debe respetar su reloj y movimiento |
| #73 | revisar | no se sobrescribe |
| NC-101–NC-105 | norte del proyecto | la geografía sirve a esos objetivos |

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
| Paquetes grandes | móvil lento | teselas, LOD, caché y presupuesto |
| Componentes desconectados | rutas incompletas | informe de componentes y revisión |
| Cambios de PR #65 | conflicto de movimiento | adaptador sobre el reloj autoritativo |
| Falta de interiores | no se puede entrar | plantillas y accesos desde la fuente |
