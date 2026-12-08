# Reglas de validación

Cada hallazgo lleva `severity`, `code`, `path` (ruta JSON desde el archivo del
catálogo) y `message`. `validate` está en
`tools/world-content/src/validator.mjs`; las reglas del grafo, en
`src/route-graph.mjs`; el esquema, en `schemas/world-catalog.schema.json`.

## Capa 1 — Esquema (`SCHEMA`)

Código único `SCHEMA` para cualquier violación del esquema, con el `keyword` en el
mensaje. Cubre: tipo equivocado, propiedad obligatoria ausente, propiedad
desconocida, `enum`, `pattern`, longitud, `uniqueItems`, `oneOf`/`anyOf`, rangos
numéricos y dimensiones no positivas.

## Capa 2 — Identidad y referencias

| Código | Severidad | Causa |
| --- | --- | --- |
| `DUPLICATE_LOCATION_ID` | error | Dos localizaciones con el mismo `id`. |
| `DUPLICATE_SCENE_ID` | error | Dos escenas con el mismo `id`. |
| `DUPLICATE_WORLD_ID` | error | Dos mundos con el mismo `id`. |
| `DUPLICATE_ASSET_ID` | error | Dos recursos con el mismo `id`. |
| `DUPLICATE_CONNECTION_ID` | error | Dos conexiones con el mismo `id`. |
| `DUPLICATE_SOURCE_ID` | error | Dos fuentes citadas con el mismo `id`. |
| `UNKNOWN_WORLD` | error | `worldId` inexistente. |
| `MISSING_PARENT` | error | `parentId` inexistente. |
| `MISSING_SCENE` | error | `sceneId` inexistente. |
| `MISSING_ASSET` | error | `assetId` no está en el registro de recursos. |
| `ASSET_REJECTED` | error | Referencia a un recurso rechazado. |
| `CROSS_WORLD_PARENT` | error | Padre en otro mundo. |
| `CROSS_WORLD_SCENE` | error | Escena en otro mundo. |
| `FEATURE_UNKNOWN_LOCATION` | error | Una forma de escena enlaza a una localización inexistente. |

## Capa 3 — Jerarquía

| Código | Severidad | Causa |
| --- | --- | --- |
| `HIERARCHY_CYCLE` | error | Cadena de padres circular. |
| `INVALID_PARENT_TYPE` | error | Par `padre>hijo` no permitido con `contains`. |
| `NO_ROOT` | error | Hay localizaciones y ninguna raíz (`parentId: null`). |
| `ROOT_NOT_COUNTRY` | advertencia | Nodo sin padre que no es `country`. |
| `MULTIPLE_ROOTS` | advertencia | Más de una raíz. |
| `OFFICIAL_CLAIM_IN_PLAYABLE_CATALOG` | advertencia | `dataProvenance: official-reference` en un catálogo jugable. |

## Capa 4 — Geometría

| Código | Severidad | Causa |
| --- | --- | --- |
| `NON_POSITIVE_DIMENSION` | error | Ancho o alto ≤ 0 (en localización, escena o forma). |
| `COORDINATES_OUTSIDE_SCENE` | error | `position` fuera de los límites de su escena. |
| `BOUNDS_OUTSIDE_SCENE` | error | `bounds` exceden la escena. |
| `BOUNDS_OUTSIDE_WORLD` | error | `bounds` exceden el mundo. |
| `SCENE_OUTSIDE_WORLD` | error | La escena excede su mundo. |
| `FEATURE_OUTSIDE_SCENE` | error | Un punto de una forma queda fuera de la escena. |
| `MALFORMED_SHAPE` | error | Forma sin geometría utilizable o con coordenadas no finitas. |
| `CHILD_DISJOINT_FROM_PARENT` | error | El hijo no se solapa con el padre espacial. |
| `CHILD_ESCAPES_PARENT` | advertencia | El hijo sobresale parcialmente del padre. |
| `SIBLINGS_OVERLAP` | advertencia | Dos hermanos del mismo tipo se solapan. |
| `DUPLICATE_LAYER_ID` | error | Dos capas con el mismo `id` en una escena. |
| `DUPLICATE_FEATURE_ID` | error | Dos formas con el mismo `id` en una escena. |
| `DUPLICATE_LAYER_Z` | advertencia | Capas que comparten `z`. |
| `EMPTY_SCENE` | error | Escena sin capas. |
| `WALKABLE_OVERLAPS_BLOCKED` | advertencia | Zona transitable sobre zona bloqueada en el mismo `z`. |
| `UNREACHABLE_POINT` | error | Pasarela o punto de interacción sin zona transitable adyacente. |
| `GATEWAY_NO_EXIT` / `GATEWAY_NO_ENTRANCE` | error | Escena con puertas y sin salida o sin entrada. |
| `MULTIPLE_FEATURES_FOR_LOCATION` | advertencia | Varias formas del mismo tipo enlazan la misma localización. |
| `INTERACTION_POINT_WITHOUT_PLACEMENT` | advertencia | Punto de interacción no colocado en ninguna escena. |
| `FEATURE_LINK_OTHER_SCENE` | advertencia | Forma que enlaza una localización de otra escena. |
| `INTERACTION_POINT_LINK_TYPE` | advertencia | Punto de interacción que enlaza un tipo poco adecuado. |

## Capa 5 — Grafo de rutas

| Código | Severidad | Causa |
| --- | --- | --- |
| `ROUTE_MISSING_ENDPOINT` | error | `from`/`to` apunta a un nodo inexistente. |
| `ROUTE_TO_RETIRED` | error | Ruta hacia una localización `retired`. |
| `SELF_CONNECTION` | error | Conexión de un nodo consigo mismo. |
| `DISCONNECTED_GRAPH` | error | Más de un componente entre localizaciones jugables. |
| `ISOLATED_LOCATION` | error | Localización jugable sin conexión transitable. |
| `CYCLE_NOT_ALLOWED` | error | Conexión que cierra un ciclo sin `allowCycles: true`. |
| `PORTAL_NOT_BETWEEN_SCENES` | error | Portal cuyos extremos no son escenas. |
| `PORTAL_MISSING_PAIR` | error | Portal sin `metadata.portalId`. |
| `DUPLICATE_PORTAL_ID` | error | Dos portales con el mismo `portalId`. |
| `PORTAL_GATEWAY_MISSING` | error | Portal que referencia una pasarela inexistente. |
| `PORTAL_SIDE_MISMATCH` | error | Pasarela con `portalId` distinto al del portal. |
| `UNPAIRED_PORTAL` | error | Pasarela con `portalId` que ningún portal usa. |
| `PORTAL_GATEWAY_REUSED` | error | Pasarela usada por más de un portal. |
| `DUPLICATE_ROUTE` | advertencia | Conexión duplicada (mismos extremos y tipo). |
| `ROUTE_CLOSED` | advertencia | Conexión cerrada. |
| `ROUTE_PLANNED` | pendiente | Conexión planificada, no transitable. |
| `DIRECTION_INCONSISTENT` | advertencia | `direction` y `metadata.oppositeDirection` incoherentes. |

## Pendientes (nunca bloquean)

| Código | Causa |
| --- | --- |
| `ASSET_REVIEW_PENDING` | Recurso sin aprobación del propietario. |
| `ROUTE_PLANNED` | Ruta planificada. |

## Cómo se prueba cada regla

`fixtures/generate-fixtures.mjs` crea un catálogo base válido y un catálogo por
defecto. `tests/fixtures.test.mjs` comprueba que cada fixture produce el código
esperado y que los fixtures bloqueantes no validan. `tests/geometry.test.mjs` y
`tests/graph.test.mjs` cubren además reglas que no tienen fixture propio (solape,
ciclo permitido, portal duplicado, ruta planificada, arista cerrada).
