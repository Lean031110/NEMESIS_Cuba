# Modelo geoespacial

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:c2f6530db8f3929d7ad758128a7d7cd4c31703828d43973cc9601f318e83554d -->

El núcleo se valida con datos sintéticos TEST_ONLY. Los puntos de [GeoNames](SETTLEMENTS.md) (CC BY 4.0) y la línea de [Natural Earth](CORRIDOR.md) (dominio público) son referencias, no mapas urbanos ni rutas jugables. No hay polígonos administrativos certificados ni escenas reales de Camagüey habilitadas. GEO-001 sigue en `PENDING_SOURCE_VALIDATION`.

<!-- /coderabbit-ai-generated:v1 -->

## 1. Entidades

| Entidad | Formato | Dónde vive | Notas |
|---|---|---|---|
| Territorio administrativo | `nemesis.territory-client/1` | `apps/web/src/territory/data/cuba-territories.json` | nombres, códigos y jerarquía; sin geometría |
| Paquete geográfico (`geo-bundle`) | `nemesis.geo-bundle/1` | `tools/world-content/data/<área>/geo.json` | geometría de fuente y normalizada, procedencia, hash |
| Conjunto de escenas | `nemesis.geo-scene-set/1` | `scenes-<lod>.json` | teselas, capas, portales y LOD |
| Registro de paquetes | `nemesis.geo-registry/1` | `data/geo-registry.json` | qué paquete cubre qué municipio y con qué estados |
| Informe de importación | `nemesis.geo-import-report/1` | `report.json` | validación, grafo, rutas de muestra y métricas |
| Grafo de navegación | objeto en memoria | `road-graph.mjs` | derivado; nunca se edita a mano |

## 2. Elemento geográfico (`feature`)

Campos de cada elemento del paquete:

| Campo | Tipo | Obligatorio | Descripción |
|---|---|---|---|
| `id` | string | sí | identificador estable e independiente del nombre |
| `kind` | enum | sí | `road`, `building`, `water`, `waterway`, `coastline`, `park`, `landuse`, `barrier`, `railway`, `place`, `settlement`, `poi`, `transport-stop`, `address` |
| `class` | string | no | subtipo de la fuente (`residential`, `footway`, `primary`, …) |
| `name` | string | no | nombre legible |
| `geometry` | GeoJSON | sí | geometría de fuente en EPSG:4326 |
| `normalized` | GeoJSON | sí | misma geometría en metros locales |
| `bbox` | `[minX,minY,maxX,maxY]` | sí | caja en metros locales |
| `areaM2` / `lengthM` | number | sí | métricas calculadas sobre `normalized` |
| `sourceId` | string | sí | fuente declarada en `sources` |
| `dataProvenance` | enum | sí | `imported`, `synthetic`, `official` |
| `sourceFeatureId` | string | no | `way/123`, `node/456`, `relation/789` |
| `sourceVersion` | number | no | versión del objeto OSM |
| `sourceNodeIds` | string[] | no | nodos OSM en orden, para reconstruir la topología |
| `tags` | objeto | no | etiquetas seleccionadas de la fuente |
| `address` | objeto | no | `houseNumber`, `street`, `city`, `postcode` |
| `accessibility` | objeto | no | `pedestrian`, `vehicle`, `wheelchair`, `oneway`, `surface`, `steps`, `bridge`, `tunnel` |
| `renderable` | boolean | no | `false` si la geometría normalizada es inválida (cuarentena) |
| `geometryIssues` | string[] | no | códigos de los defectos que causaron la cuarentena |
| `territoryId` | string | no | municipio del catálogo ONEI |
| `areaId` | string | no | área de trabajo dentro del municipio |
| `contentVersion` | string | sí | versión del paquete en el momento de normalizar |

`renderable` se omite cuando es `true`; los consumidores usan
`feature.renderable !== false`.

## 3. Geometrías

Se admiten las seis geometrías GeoJSON:

- `Point` y `MultiPoint`: puntos de interés, paradas, direcciones.
- `LineString` y `MultiLineString`: vías, cursos de agua, costa.
- `Polygon` y `MultiPolygon`: edificios, parques, masas de agua, límites.

Se distinguen cuatro representaciones:

1. **Geometría de fuente** (`geometry`): EPSG:4326, sin recortar ni reparar.
2. **Geometría normalizada** (`normalized`): metros locales, cuantizada a 1 mm,
   orientación de anillos normalizada.
3. **Geometría de navegación**: nodos y aristas del grafo, derivados de
   `normalized` y `sourceNodeIds`.
4. **Geometría de render**: por escena, trasladada al origen de la tesela,
   recortada si es lineal y simplificada según el LOD.

Ninguna transformación destruye la anterior. La geometría de fuente y el
extracto original se conservan siempre.

## 4. Sistema de coordenadas

| Etapa | CRS / espacio | Unidades | Uso |
|---|---|---|---|
| Entrada | EPSG:4326 (WGS84) | grados | fuentes OSM y GeoJSON |
| Almacenamiento | EPSG:4326 + metros locales | grados y metros | `geometry` y `normalized` en el paquete |
| Procesamiento métrico | EPSG:32616/32617/32618 (UTM) | metros | distancias, áreas, validación |
| Mundo virtual | marco local ENU | metros | coordenadas de juego y grafo |
| Teselas | Web Mercator (EPSG:3857) | metros | índices y vista nacional |
| Pantalla | píxeles | px | Phaser, con `pixelsPerUnit` por LOD |

Decisiones:

- **No se usa una sola proyección para todo el país.** Cuba abarca las zonas UTM
  16, 17 y 18. Cada punto se proyecta a la zona que le corresponde; el marco
  local se construye desde UTM y se guarda con el origen y la zona.
- **El marco local es ENU** con origen declarado (en el ejemplo histórico del
  piloto, -77.917, 21.381). Las coordenadas locales son metros y pueden ser
  negativas. La conversión es reversible al milímetro en el rango de una ciudad.
- **La extensión declarada puede ser la huella real de los datos.** Una consulta
  por bbox devuelve vías completas que sobresalen del bbox. El paquete guarda
  `extent.requested` (lo pedido) y `extent.local` (lo cubierto por las escenas).
  El modo `extentMode: 'features'` evita dejar fuera de escena una vía importada
  completa.
- **Web Mercator se reserva para índices y vista nacional**, no para medir
  distancias.
- **Phaser nunca usa grados.** Recibe coordenadas locales o de tesela. La
  conversión a pantalla se hace con `pixelsPerUnit` y la cámara.
- **Precisión numérica:** 3 decimales en metros (milímetros) para la geometría
  normalizada; 6 decimales en grados (≈ 0,1 m) para la fuente. Los cálculos
  internos usan doble precisión.
- **Errores de proyección:** el error de ida y vuelta UTM se mide en las pruebas
  y debe ser menor a 2 mm. El error de escala dentro de una zona se mantiene por
  debajo de 0,1 %.

## 5. Identificadores

- `bundleId`: `cuba-<municipio>-<área>`, por ejemplo `cuba-camaguey-centro`.
- `sceneId`: `<bundleId>--<columna>-<fila>`.
- `feature.id`: `osm-way-<id>`, `osm-node-<id>`, `osm-relation-<id>` para OSM;
  `synthetic-<n>` para datos de prueba.
- Nodo de grafo: `osm:<sourceNodeId>` si la fuente lo aporta; si no,
  `xy:<x>,<y>` con tres decimales.
- Arista: `e:<featureId>:<índice>`.
- Portal: `<sceneId>:<edgeId>`.

Los identificadores no dependen del nombre ni del código administrativo. Cambiar
un nombre no cambia un id. Cambiar la geometría de una vía conserva el id de la
vía, pero puede cambiar los ids de sus aristas.

## 6. Procedencia y licencias

Cada paquete declara `sources[]` y cada elemento declara `sourceId`. El validador
comprueba:

- que la fuente exista,
- que la licencia esté registrada,
- que la atribución esté presente cuando la licencia la exige,
- que la redistribución esté permitida,
- que una licencia share-alike se marque como decisión pendiente,
- que una fuente comunitaria declare si se contrastó con una oficial.

## 7. Validación

`validate.mjs` produce hallazgos con severidad `error`, `warning` o `pending`.
Códigos principales:

| Código | Severidad | Significado |
|---|---|---|
| `GEO_FORMAT_UNSUPPORTED` | error | formato de paquete no admitido |
| `GEO_GEOMETRY_INVALID` | error | geometría normalizada inválida y no cuarentenada |
| `GEO_SOURCE_GEOMETRY_DEFECT` | warning | defecto en la geometría de fuente, conservada |
| `GEO_FEATURE_QUARANTINED` | warning | elemento fuera de dibujo y navegación |
| `GEO_GEOMETRY_OUTSIDE_EXTENT` | error/warning | elemento fuera del área declarada |
| `GEO_BUILDING_OVERLAP` | warning | edificios solapados en la fuente |
| `GEO_NAVIGATION_NOT_READY` | warning/pending | red desconectada o sin aristas |
| `GEO_CONTENT_HASH_MISMATCH` | error | el hash no corresponde al contenido |
| `SOURCE_*` | error/warning | problemas de procedencia o licencia |
| `GRAPH_*` | error/warning | problemas del grafo derivado |

Se validan, como mínimo: geometrías inválidas, autointersecciones, polígonos
abiertos, anillos incorrectos, posiciones duplicadas, huecos fuera de la concha,
huecos solapados, elementos fuera del territorio, bbox incoherente, extensión
incoherente, hash, fuentes, licencias y conectividad.

## 7 bis. Importador OSM endurecido

`osm-import.mjs` aplica límites antes y durante la lectura y el parseo:

- lectura de archivo acotada por `stat` y por una lectura máxima de
  `límite + 1` bytes; el límite comprimido se comprueba antes de descomprimir y
  `gunzipSync` usa `maxOutputLength` para el tamaño descomprimido;
- límites por defecto (`DEFAULT_OSM_LIMITS`): 64 MiB comprimido, 256 MiB
  descomprimido, 256 M caracteres XML, 1 000 000 nodos, 500 000 vías, 100 000
  relaciones, 1 000 etiquetas por elemento, 100 000 nodos por vía y 10 000
  miembros por relación; todos son configurables por opción;
- rechazo de coordenadas no finitas, ausentes o fuera de rango, `bounds`
  inválido, XML mal formado, estructuras incompletas o anidadas, ids duplicados
  por tipo, referencias a nodos, vías o relaciones inexistentes y etiquetas o
  miembros incompletos;
- los huecos de multipolígono se asignan por contención geométrica real del
  anillo completo (sin cruces de borde y con todos los vértices dentro de la
  concha) y se elige la concha de menor área que lo contiene, no por caja
  delimitadora ni longitud del anillo. Un hueco sin concha válida invalida la
  relación y no se emite;
- los anillos se ensamblan uniendo extremos en cualquier orientación, también
  con vías invertidas o divididas.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:88ce3c5004291dcc8be38eb16cf4bcda63c1ff6339df68f5120898c2ec6c3537 -->

Las pruebas de importación usan extractos sintéticos TEST_ONLY. Véase [auditoría](PILOT_AUDIT.md) para el ensayo OSM local fuera del paquete distribuido.

<!-- /coderabbit-ai-generated:v1 -->

## 8. Cuarentena

Un elemento cuya geometría normalizada no es válida se conserva con
`renderable: false` y `geometryIssues`. No se dibuja, no entra en el grafo y no
se borra. El paquete puede publicarse con avisos; el informe indica cuántos
elementos quedaron en cuarentena. Reparar la fuente es una decisión humana, no
un efecto secundario del importador.

## 9. Versionado y publicación

- `contentVersion` (SemVer) identifica la versión editorial del paquete.
- `contentHash` es SHA-256 del paquete canónico sin el propio hash. Se calcula
  con `canonicalize` (claves ordenadas, sin `undefined`, números estables).
- Cada escena lleva su `contentHash`; el almacén del cliente lo verifica antes
  de dibujar.
- Los artefactos generados son deterministas: el mismo extracto y la misma
  versión producen los mismos bytes. Las pruebas sintéticas comparan el hash
  `contentHash` y rechazan cualquier deriva.
- Una actualización de contenido no reescribe el extracto original. Se añade un
  paquete nuevo o se incrementa la versión, y el registro conserva el hash.

## 10. Artefactos del piloto (no incluidos)

El piloto de Camagüey **no está incluido** en esta rama: no hay
`tools/world-content/data/camaguey-centro/`, ni `raw/*.osm.gz`, ni `geo.json`,
ni `scenes-*.json`, ni `report.json`. Cualquier incorporación futura queda
`PENDING_SOURCE_VALIDATION` y requiere revisión de procedencia, licencia,
privacidad y precisión antes de distribuirse.

El registro `tools/world-content/data/geo-registry.json` se entrega con
`packages: []`. Los JSON de `tools/world-content` están excluidos de Prettier.
