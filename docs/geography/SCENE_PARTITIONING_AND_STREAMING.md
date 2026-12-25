# Partición de escenas y streaming

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:8e32aafcfe0f1cbd6b284a83108fddb47db5e45a2fd4dcfc60e3cc78e5108404 -->

El núcleo se valida con datos sintéticos TEST_ONLY. Los puntos de [GeoNames](SETTLEMENTS.md) (CC BY 4.0) y la línea de [Natural Earth](CORRIDOR.md) (dominio público) son referencias, no mapas urbanos ni rutas jugables. No hay polígonos administrativos certificados ni escenas reales de Camagüey habilitadas. GEO-001 sigue en `PENDING_SOURCE_VALIDATION`.

<!-- /coderabbit-ai-generated:v1 -->

## 1. Por qué teselas y no una escena por ciudad

Una escena gigante por ciudad obliga a descargar todos los edificios y calles
antes de dibujar el primer fotograma. Una escena por edificio multiplica las
conexiones y rompe la continuidad del movimiento. La unidad de carga es una
**tesela espacial de tamaño fijo** con un nivel de detalle declarado.

Ventajas:

- el cliente descarga solo lo que está cerca,
- la caché y la precarga tienen una unidad clara,
- el LOD se aplica por tesela,
- el país puede crecer agregando teselas sin cambiar el motor,
- una tesela se puede versionar y verificar por separado.

## 2. Niveles de detalle

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:f715b9fe77d33e464867c5b6dbc6582c635919b424dc9dbe62a9a9a713a85550 -->

| LOD | Modo | Tesela | `pixelsPerUnit` | Simplificación | Contenido |
|---|---|---:|---:|---:|---|
| `country` | administrativo | — | 0,05 | 20 m | asentamientos, lugares, agua, costa, usos del suelo |
| `province` | administrativo | — | 0,125 | 8 m | lo anterior + parques y vías |
| `municipality` | administrativo | — | 0,25 | 4 m | lo anterior + ferrocarril, transporte y direcciones |
| `city` | teselado | 2 048 m | 0,5 | 1,5 m | vías, agua, parques, usos; sin edificios ni POI |
| `neighborhood` | teselado | 512 m | 2 | 0,4 m | edificios, POI, vías, parques, agua |
| `street` | teselado | 256 m | 4 | 0,15 m | detalle de calle y acera |
| `building` | por elemento | — | 8 | 0,05 m | una escena por huella de edificio, sin rejilla |
| `interior` | plano explícito TEST_ONLY | — | 16 | 0 | solo mediante acceso; no lo devuelve `selectLod` |

<!-- /coderabbit-ai-generated:v1 -->

`selectLod(zoom)` traduce el zoom de cámara a un LOD y solo devuelve niveles con
generador. `LOD_PROFILES` declara el modo de cada nivel:

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:6c3eaf7e8826aebbf59926480a81a645af4008cb0fb213d44e907693e83e0933 -->

- **administrativo**: `buildSceneSet` genera una escena de vista general con la
extensión del paquete, sin rejilla de teselas, sin portales y sin navegación.
- **teselado**: rejilla de teselas con recorte lineal, portales recíprocos y
aristas del grafo.
- **por elemento** (`building`): una escena por edificio, centrada en su huella,
sin teselas ni portales.
- **plano interior**: `buildSceneSet(bundle, graph, {lod: "interior", plans})` exige 1–256 planos con id único, buildingId, sourceId sintético, entryNodeId peatonal a 15 m o menos de la caja del edificio, width, height, spawn, service y obstacles en miliunidades P2. Ver ejemplo sala/almacén en geo-partition.test.mjs. La zona usa máximos inclusivos (dimensión menos uno); el render está en metros. resolveInteriorDoor requiere autorización y disponibilidad explícitas y estado del servidor. Entrada desde el nodo exacto, salida a 700 miliunidades o menos del spawn. Devuelve solo la transición propuesta: falta la transacción API y el render Phaser. Nunca aceptar planos, permisos ni posiciones del navegador.

<!-- /coderabbit-ai-generated:v1 -->

`planTiles(bundle, { lod })` solo acepta LOD teselados; para cualquier otro
modo lanza `RangeError`. Así un nivel seleccionado nunca queda sin
descriptor de representación.

Las vistas administrativas usan únicamente las capas y tipos de `LOD_PROFILES`;
no sustituyen la cartografía oficial de límites administrativos, que sigue
`PENDING_SOURCE_VALIDATION`.

## 3. Identidad y extensión de una escena

```json
{
  "format": "nemesis.geo-scene/1",
  "schemaVersion": 1,
  "sceneId": "cuba-camaguey-centro--3-4",
  "bundleId": "cuba-camaguey-centro",
  "contentVersion": "1.0.0",
  "lod": "neighborhood",
  "status": "review",
  "geoBounds": { "west": -77.940153, "south": 21.360653, "east": -77.935313, "north": 21.365359 },
  "worldBounds": { "x": -2444.613, "y": -2209.377, "width": 512, "height": 512 },
  "pixelsPerUnit": 2,
  "grid": { "column": 0, "row": 0 },
  "layers": [{ "kind": "roads", "features": [] }],
  "navigation": { "graphBundleId": "cuba-camaguey-centro", "nodeIds": [], "edgeIds": [] },
  "portals": [],
  "neighbors": [],
  "attribution": "© OpenStreetMap contributors",
  "sources": ["src-osm-camaguey-centro-2026-12-12"],
  "contentHash": "…"
}
```

- `geoBounds` permite depurar y mostrar coordenadas reales.
- `worldBounds` es la verdad para el motor: metros locales, no grados.
- `grid` permite reconstruir la tesela sin depender del nombre.
- `navigation` lista solo nodos y aristas que tocan la tesela. El grafo global
  sigue siendo la fuente de verdad de la conectividad.
- `contentHash` cubre la escena sin el propio hash.

## 4. Portales y continuidad

Un portal no es una coordenada arbitraria. Es el cruce real de una vía por el
borde de la tesela. Ambas escenas comparten el mismo punto en coordenadas de
mundo y el mismo `edgeId`.

```json
{
  "id": "cuba-camaguey-centro--3-4:e:osm-way-123:5",
  "edgeId": "e:osm-way-123:5",
  "toSceneId": "cuba-camaguey-centro--4-4",
  "world": { "x": 12.5, "y": 511.9 },
  "mode": "pedestrian"
}
```

`verifyPortalContinuity(sceneSet)` comprueba que:

- la escena destino existe,
- el portal de vuelta existe,
- el punto de mundo coincide en ambas escenas.

El jugador que cruza un portal conserva su posición y su nodo. No hay
teletransporte ni salto arbitrario.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:c7604e30f67b99300d85af83d33e1c1232ba1093cb7baa04cc1253f4f1caf138 -->

## 5. Streaming en el cliente

### Piloto web y reproducción

El perfil genérico de abajo no es el presupuesto del barrio. En Phaser se mantiene la base de colisiones y calles, y solo se transmiten decoraciones de la celda confirmada y sus vecinos cardinales. Aplican los límites de [zonas](PLAYER_ZONES.md). Antes de iniciar cada intento, incluso el primero diferido, se comprueba que la carga siga vigente. La vista comprueba el controlador antes de pintar. Invalidar impide que una generación anterior se asocie a una petición nueva.

Desde la raíz con Node 22 actualizado: ejecutar npm ci, npm run build y node --experimental-strip-types apps/web/streamEvidence.mjs. Dentro de artifacts/stream-evidence ejecutar sha256sum -c SHA256SUMS. En CI descargar sectores-<SHA> del job Node. El SHA identificado es el checkout efectivo (en pull_request puede ser el merge de prueba). Revisar dirty antes de atribuir resultados a un commit.

El manifiesto tiene una suma fijada en el script. Ante un cambio intencional de contenido, revisar la versión, la procedencia, las diferencias y los portales antes de cambiarla. El informe separa el hash canónico sin contentHash de la suma del archivo emitido. La simulación lee bytes del build, sustituye la primera respuesta por un objeto inválido y recorre los doce sectores. Sus lecturas no miden tráfico HTTP, latencia ni memoria física.

Para planificación se agrupan los perfiles existentes en 0 país/provincia, 1 municipio/localidad (asentamiento del catálogo), 2 barrio y red vial, 3 sector/manzana y detalle de calle, 4 edificio/interior/habitación. Son escalas de presentación: solo las puertas registradas y validadas por P2 transfieren jugadores. Ni el zoom ni un portal geométrico habilitan viajes. El streaming nacional y los viajes intermunicipales siguen pendientes.

### Almacén genérico

<!-- /coderabbit-ai-generated:v1 -->

`createSceneStore(options)` implementa:

| Función | Comportamiento |
|---|---|
| `get(sceneId)` | devuelve la escena de caché o la carga; deduplica cargas simultáneas |
| `prefetch(ids)` | carga vecinos sin bloquear |
| `release(sceneId)` | libera una escena |
| `state(sceneId)` | `idle`, `loading`, `ready`, `error`, `evicted` |
| `stats()` | aciertos, fallos, cargas, errores, desalojos, bytes, precargas |
| `failures()` | último error por escena |

Política:

- LRU por número de entradas y por presupuesto de bytes (12 escenas y 24 MB por
  defecto).
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:ea55f0865a24b2d3269349dec7b1b3b54afcb45a9bc7d1dde1d66dbeeb4f6efc -->

- Verificación de `contentHash` antes de aceptar una escena. La composición exige identidad coincidente y hash presente por defecto. Para vincular la respuesta a una versión de confianza, pasar `expectedHash(sceneId)` desde el manifiesto validado; el servicio lo configura con su índice. Un hash ausente, distinto o de otra escena no ocupa caché.

<!-- /coderabbit-ai-generated:v1 -->
- Reintento con espera exponencial (250 ms, 500 ms, …) y estado `error` sin
  bloquear el resto del mundo.
- Una escena en error no se reintenta indefinidamente: el jugador puede seguir
  en la escena actual o el servidor lo reubica.

## 6. Precarga y transiciones

1. El cliente sabe en qué tesela está y cuáles son sus vecinas (`neighbors`).
2. Al acercarse a un borde (por ejemplo, a 64 m), precarga las vecinas.
3. Al cruzar, la escena destino ya está `ready`; el portal fija la posición.
4. Si la escena no está lista, el movimiento se limita al borde y el servidor
   mantiene la última posición confirmada.
5. Si la carga falla, se reintenta; tras agotar reintentos, el servidor puede
   devolver al jugador al último nodo seguro.

## 7. Versión y actualización

- Cada escena y cada conjunto llevan `contentVersion` y `contentHash`.
- El registro (`data/geo-registry.json`) publica el hash del paquete y de cada
  conjunto.
- Una actualización se publica como una versión nueva. El cliente puede seguir
  usando la versión anterior hasta que la nueva esté completa.
- Las posiciones persistidas se guardan por nodo (`osm:<id>`) o por coordenada
  local, no por índice de escena. Un cambio de partición no borra al jugador.

## 8. Rendimiento

El presupuesto del almacén del cliente es de 12 escenas y 24 MB por defecto, con
LRU y precarga de vecinas. No se incluyen métricas de redes reales en esta
entrega porque los artefactos del piloto están excluidos y pendientes de
validación de fuente (`PENDING_SOURCE_VALIDATION`). Las pruebas sintéticas miden
conteo de teselas, portales y `estimateSceneBytes`, no tiempos de carga reales.

## 9. Límites conocidos

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:39483aa02164c2b071852df0e2198effe2779bcf832cc46bd0a8aa9d228516af -->

- Las áreas (polígonos) no se recortan a la tesela; se incluyen completas si la
tocan. Para edificios pequeños no importa. Para masas de agua grandes habrá
que añadir recorte de polígonos o teselas de agua propias.
- Las vistas administrativas son una representación general del contenido del
paquete; no dibujan límites oficiales de provincia o municipio porque no
existen polígonos validados.
- `building` genera una escena por huella; no incluye interiores ni accesos
revisados. `interior` exige un plano.
- No hay compresión de transporte (gzip/brotli) en el contrato; la decide el
servidor HTTP.
- No hay streaming binario. El formato es JSON legible y determinista; si el
  tamaño se vuelve un problema, se evaluará un formato binario con el mismo
  modelo.

<!-- /coderabbit-ai-generated:v1 -->

## 10. Pruebas

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:08576c77e7e0c18abd8ca0faf429974bb3718672fd4dc5f4c576e5f5e7935642 -->

`geo-partition.test.mjs` cubre, con datos sintéticos `TEST_ONLY`: cobertura
exacta de la rejilla, recorte de líneas, portales recíprocos y
`verifyPortalContinuity`, LOD de ciudad sin edificios, hash estable, selección de
LOD, **transiciones de zoom hasta la escena generada para los siete niveles**,
**vistas administrativas sin teselas ni navegación**, **escena por edificio**,
**rechazo explícito de niveles no teselados en `planTiles` y de `interior` sin plano en
`buildSceneSet`**, LRU, precarga, rechazo de escena manipulada, reintento
transitorio y estimación de bytes.

<!-- /coderabbit-ai-generated:v1 -->

El control de las 121 escenas reales del piloto (`geo-pilot.test.mjs`) no está
incluido: los artefactos reales están excluidos y `PENDING_SOURCE_VALIDATION`.
