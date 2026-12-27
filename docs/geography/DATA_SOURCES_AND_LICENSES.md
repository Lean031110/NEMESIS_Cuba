# Fuentes de datos geográficos y licencias

Este documento registra qué fuentes se investigaron, cuáles se usaron, con qué
licencia y qué limitaciones tienen. No supone que una fuente cubre todo el
país. La disponibilidad real se refleja en
[CUBA_GEOGRAPHIC_COVERAGE.md](CUBA_GEOGRAPHIC_COVERAGE.md).

## 1. Regla de procedencia

Cada fuente se registra con estos campos, y el validador
(`src/geo/provenance.mjs`) rechaza el paquete si falta alguno:

| Campo | Uso |
|---|---|
| `id` | identificador estable de la fuente |
| `name` | nombre legible |
| `publisher` | organismo o comunidad responsable |
| `url` | origen consultado |
| `accessedAt` | fecha de consulta (`YYYY-MM-DD`) |
| `updatedAt` | fecha de actualización declarada por la fuente |
| `license` | identificador del registro de licencias |
| `licenseUrl` | texto de la licencia |
| `attribution` | texto exigido |
| `originalCrs` | CRS de entrada |
| `accuracy` | precisión conocida |
| `coverage` | cobertura territorial |
| `limitations` | lo que la fuente no tiene o no garantiza |
| `transformations` | pasos aplicados |
| `kind` | `official`, `community` o `synthetic` |
| `redistribution` | `allowed`, `share-alike`, `forbidden` |
| `checkedAgainstOfficialSource` | si se contrastó con una fuente oficial |

Los datos oficiales, comunitarios y sintéticos se separan por `kind`. No se
mezclan sin conservar la procedencia por elemento (`sourceId` en cada feature).

## 2. Fuentes investigadas para el piloto (no incluidas)

> Estado de esta entrega: las geometrías reales del piloto **no se incluyen** en el
> repositorio. Quedan `PENDING_SOURCE_VALIDATION`: falta contraste con fuente
> oficial, revisión de licencia y atribución, y decisión del propietario.
> Las pruebas del motor usan datos sintéticos `TEST_ONLY`.

### 2.1 OpenStreetMap — extracto Centro Histórico de Camagüey

| Campo | Valor |
|---|---|
| `id` | `src-osm-camaguey-centro-2026-12-12` |
| Nombre | OpenStreetMap — extracto Centro Histórico de Camagüey |
| Responsable | OpenStreetMap contributors |
| URL | `https://api.openstreetmap.org/api/0.6/map?bbox=-77.9230,21.3760,-77.9110,21.3860` |
| Consulta | 2026-12-12 |
| Actualización | 2026-12-12 (fecha del extracto; OSM cambia a diario) |
| Licencia | ODbL 1.0 |
| Atribución | © OpenStreetMap contributors |
| CRS original | EPSG:4326 |
| Precisión | variable según el colaborador; típicamente metros. No es cartografía oficial. |
| Cobertura | bbox solicitado de 1,24 km × 1,11 km; huella de las vías completas que lo cruzan: 5,32 km × 5,42 km |
| Limitaciones | sin validación de campo; puede haber errores y omisiones; sin límites administrativos oficiales |
| Transformaciones | EPSG:4326 → EPSG:32618 (UTM 18N) → marco local ENU → cuantización a 1 mm |
| Tipo | `community` |
| Redistribución | `share-alike` |
| Contraste oficial | **no** |

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:98cce541d9633dfd22833d476ca3161100d5cefcc4d173996329ca5b8a8adc92 -->

Resultado histórico de #75 (informe de `ed43bb9`, no usar como medición actual):

<!-- /coderabbit-ai-generated:v1 -->

- 16 150 nodos, 3 447 vías, 2 697 edificios, 112 vías con nombre.
- El paquete final conserva 3 595 elementos: 371 vías, 2 821 edificios,
  317 puntos de interés, 44 parques, 12 paradas de transporte, 3 asentamientos,
  8 lugares, 1 masa de agua, 2 cursos de agua, 12 direcciones y 4 barreras.
- 2 elementos quedaron en cuarentena por geometría normalizada inválida. Se
  conservan, no se dibujan.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:387df8bac47a2097894758f07c6c8d4a2463ba9fca2e368d0a77475430410fe5 -->

- 1 787 candidatos históricos: el validador de `ed43bb9` dividía el área común de las cajas por el máximo entre 1 y el área de la huella menor y exigía una razón superior a 0,25 además de intersección. No mide área compartida real. Véase [reproducción y diferencias](PILOT_AUDIT.md).

<!-- /coderabbit-ai-generated:v1 -->
- La validación produce 0 errores, 3 avisos y 1 pendiente. El extracto incluye
  vías completas que sobresalen del bbox; por eso la huella de datos es mayor
  que el área solicitada. Las escenas cubren la huella real, no solo el bbox.

El extracto original **no se incluye en esta entrega**. En la investigación
previa se registró comprimido en `raw/camaguey-centro.osm.gz` (SHA-256
`320ac3797c7e1958e0f012725eee455334e0c4d77d8f8991d3bdafd544d11c9c`), pero ese
archivo, `geo.json` y las escenas generadas no forman parte de esta rama. No son
recursos de distribución y requieren validación de fuente antes de añadirse.

### 2.2 Registro administrativo ONEI (referencia, sin geometría)

| Campo | Valor |
|---|---|
| `id` | `src-onei-dpa` |
| Nombre | Cuba. División Político-Administrativa (DPA) |
| Responsable | ONEI (Oficina Nacional de Estadística e Información) |
| URL | `https://redatam.onei.gob.cu/redatam/ONEI/DPA.PDF` |
| Consulta | 2026-12-08 |
| Uso | nombres, códigos y jerarquía de 1 país, 15 provincias, 167 municipios y 1 municipio especial |
| Licencia | dato oficial; **no se redistribuye geometría** |
| Cobertura | los 168 municipios |
| Limitaciones | no incluye polígonos, calles ni edificios |
| Tipo | `official` |

El catálogo `apps/web/src/territory/data/cuba-territories.json` conserva la
procedencia y el aviso de que los registros no tienen geometría. Un futuro
piloto de Camagüey usaría el identificador `cu-camaguey-camaguey` de ese
catálogo; la geometría provendría de OSM, no del registro, y seguiría
`PENDING_SOURCE_VALIDATION`.

## 3. Fuentes investigadas y no adoptadas todavía

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:ab61a724971641ec2145b5c94eb16f34017a04ac0f8ba250a2e922a5a7129b79 -->

| Fuente | Cobertura | Licencia | Decisión |
|---|---|---|---|
| Geofabrik — extracto de Cuba | país completo | ODbL 1.0 | fuente localizada; ensayo técnico pendiente de documentar; sin adopción ni autorización de redistribución de derivados |
| API de OSM (`/api/0.6/map`) | bbox pequeño | ODbL 1.0 | investigada para el piloto; no incluida ni validada; límite de tamaño por consulta |
| Overpass API (`overpass-api.de`) | consultas temáticas | ODbL 1.0 | **no disponible**: el servidor devolvió bloqueo permanente durante la investigación |
| Espejos Overpass (kumi, private.coffee) | consultas temáticas | ODbL 1.0 | devolvieron error en la prueba; no se usaron |
| Natural Earth | país, provincias, costa | dominio público | útil para vistas nacionales de baja escala; sin calles ni edificios |
| Copernicus DEM / SRTM | elevación | según proveedor | pendiente de evaluar para relieve y pendientes |
| HydroSHEDS | hidrografía | según proveedor | pendiente de evaluar para cuencas y ríos |
| GADM | límites administrativos | no comercial | **no adoptada**: licencia incompatible con un producto comercial |
| Cartografía oficial cubana | variable | requiere autorización | **no disponible** en el entorno de trabajo; se necesita convenio o autorización |

<!-- /coderabbit-ai-generated:v1 -->

Ninguna de las fuentes pendientes se declara como incorporada. La matriz de
cobertura marca `not-investigated` cuando no se ha buscado fuente para un
municipio, y `source-discovered` solo cuando existe una fuente localizada pero
todavía no importada.

## 4. Registro de licencias

`LICENSE_REGISTRY` en `src/geo/provenance.mjs` contiene las licencias
admitidas. Cada una declara si exige atribución, si permite redistribuir y si
obliga a compartir igual.

| Licencia | Atribución | Redistribución | Share-alike |
|---|---|---|---|
| `ODbL-1.0` | sí | sí | sí |
| `CC-BY-4.0` | sí | sí | no |
| `CC-BY-SA-4.0` | sí | sí | sí |
| `CC0-1.0` | no | sí | no |
| `OGL-UK-3.0` | sí | sí | no |
| `official-permission-required` | sí | solo con autorización | no |
| `synthetic` | no | sí | no |

Una licencia desconocida es un error bloqueante. Una licencia sin permiso de
redistribución es un aviso en revisión y un error en producción. Una licencia
share-alike exige una decisión explícita del propietario antes de publicar.

## 5. Atribución en el producto

La atribución se compone con `attributionText(sources)` y se guarda en cada
escena. El juego debe mostrarla en la pantalla de créditos y en el pie del mapa.
Para un futuro piloto validado: **© OpenStreetMap contributors**. La atribución
debe conservarse aunque el dato no esté incluido todavía.

## 6. Decisiones pendientes del propietario

1. **ODbL y share-alike.** Publicar un mundo derivado de OSM puede obligar a
   compartir igual la base derivada. Hay que decidir si se acepta, si se
   negocia una licencia alternativa o si se sustituye la fuente para producción.
2. **Cartografía oficial.** Sin autorización de la cartografía oficial cubana,
   la cobertura nacional dependerá de OSM y de fuentes abiertas.
3. **Presupuesto de datos.** El país completo en OSM puede pesar cientos de MB.
   Hay que decidir qué se versiona en el repositorio y qué se sirve desde
   almacenamiento externo.
