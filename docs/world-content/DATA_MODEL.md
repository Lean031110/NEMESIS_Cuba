# Modelo de datos — World Content Registry (versión 1)

Todos los archivos declaran `schemaVersion: 1`. El esquema ejecutable está en
`tools/world-content/schemas/world-catalog.schema.json` y es la fuente de verdad;
este documento lo explica.

## 1. Tipos de localización

La jerarquía propuesta se representa con un campo `type` **extensible**: el
esquema valida la forma (`^[a-z][a-z0-9-]*$`) y la relación con el padre, no una
lista cerrada de territorios. Los tipos canónicos son:

| Tipo | Nivel típico | Notas |
| --- | --- | --- |
| `country` | raíz | Único nodo sin padre por mundo. |
| `province` | 2 | |
| `municipality` | 3 | |
| `settlement` | 4 | Ciudad, pueblo, caserío. |
| `district` | 5 | Distrito urbano. |
| `neighborhood` | 6 | Barrio o consejo popular. |
| `locality` | 7 | Reparto, asentamiento, sector. |
| `landmark` | 7 | Plaza, monumento, parque. |
| `building` | 8 | Vivienda, escuela, edificio. |
| `business` | 8 | Comercio con actividad económica. |
| `service` | 8 | Consultorio, casa de cultura, servicio público. |
| `interaction-point` | 9 | Puerta, mostrador, banco, pizarra. |
| `other` | libre | Válvula de extensión. |

Para añadir un tipo nuevo (por ejemplo `farm` o `port`): se usa el tipo nuevo y
se declara `relationToParent` coherente. Si el tipo va a contener hijos
territoriales, se amplía `ALLOWED_CONTAINMENT` en `src/validator.mjs` con una
prueba que lo cubra.

### Reglas de contención

- `contains`: el padre contiene al hijo. Se valida una tabla de pares permitidos
  (`country>province`, `province>municipality`, `municipality>settlement`,
  `settlement>district`, `district>neighborhood`, `neighborhood>locality`,
  `locality>building`, `neighborhood>business`, `business>interaction-point`, …).
- `entrance-of` / `part-of` / `located-in` / `operates-in`: relaciones no
  espaciales; eximen del control de contención geométrica.
- Un nodo que no sea `country` y no tenga padre produce advertencia
  `ROOT_NOT_COUNTRY`.
- Un ciclo de padres es error `HIERARCHY_CYCLE`, independientemente de la
  distancia.

## 2. Campos de una localización

| Campo | Obligatorio | Descripción |
| --- | --- | --- |
| `id` | sí | Estable, kebab-case, único en todo el catálogo. |
| `type` | sí | Ver tabla anterior. |
| `worldId` | sí | Mundo al que pertenece. |
| `parentId` | no (null en la raíz) | Padre en la jerarquía. |
| `relationToParent` | no | `contains` por defecto. |
| `sceneId` | no | Escena donde se dibuja. |
| `name`, `description` | sí | Texto visible en español de Cuba por defecto. |
| `position` | no | Centro en unidades de mundo. |
| `bounds` | no | Rectángulo AABB en unidades de mundo; ancho y alto > 0. |
| `tags` | no | Hasta 32 etiquetas únicas. |
| `status` | sí | `draft`, `review`, `published`, `retired`. |
| `contentVersion` | sí | Semver `x.y.z`. |
| `dataProvenance` | sí | `synthetic`, `illustrative`, `official-reference`, `imported`. |
| `localization` | no | `contentLang`, `displayLang`, nombres alternativos y notas dialectales. |
| `assets` | no | Referencias al registro de recursos, con `role` y `reviewStatus`. |
| `metadata` | no | Objeto libre para datos del edificio (número de plantas, tipo de comercio, etc.). |

Un catálogo **jugable** no debe usar `official-reference`: el validador lo marca
como advertencia `OFFICIAL_CLAIM_IN_PLAYABLE_CATALOG`. Los datos oficiales se
citan en `sources` y, si algún día se necesitan geometrías oficiales, irán a un
paquete de referencia separado.

## 3. Mundo y coordenadas

```json
"coordinateSystem": {
  "units": "world-unit",
  "pixelsPerUnit": 16,
  "origin": "top-left",
  "bounds": { "width": 1200, "height": 800 }
}
```

- **1 unidad de mundo = 1 metro abstracto** de la demo. Es una escala declarada,
  no una medida geográfica.
- Eje X al este, eje Y al sur, origen en la esquina superior izquierda.
- Las escenas guardan su rectángulo en unidades de mundo (`bounds`).
- Conversión explícita (implementada en `contracts.mjs`):
  - mundo → escena: `local = world − scene.bounds.(x, y)`
  - escena → mundo: `world = local + scene.bounds.(x, y)`
  - mundo → celda: `column = floor(local.x / cells.size.width)`, ídem filas.
  - píxeles: `pixel = round(local × pixelsPerUnit)`. **Nunca** se guardan píxeles.
- Las coordenadas de pantalla no aparecen en ningún archivo de datos.

## 4. Escenas

```json
{
  "id": "demo-escena-barrio",
  "bounds": { "x": 40, "y": 40, "width": 420, "height": 300 },
  "cells": { "origin": { "x": 40, "y": 40 }, "size": { "width": 4, "height": 4 } },
  "layers": [
    { "id": "barrio-suelo", "kind": "walkable", "z": 0, "features": [] },
    { "id": "barrio-solido", "kind": "blocked", "z": 2, "features": [] }
  ]
}
```

- Capas ordenadas por `z`; tipos: `walkable`, `blocked`, `building`, `street`,
  `gateway`, `interaction-point`, `landmark`, `decoration`.
- Formas: rectángulo (`{x,y,width,height}`) o polilínea (`[{x,y}, …]` con ≥ 2
  puntos). Todo punto debe quedar dentro de `bounds`.
- `gateway` declara `gatewayRole` (`entrance`, `exit`, `both`) y `direction`.
  Una escena con puertas debe tener entrada y salida.
- `interaction-point` se enlaza con una localización del mismo tipo mediante
  `linkedLocationId`.
- Los portales entre escenas se declaran en `routes.json`, no en la escena, para
  que exista una única fuente de conectividad.

## 5. Red de rutas

```json
{
  "type": "portal",
  "from": { "nodeType": "scene", "id": "demo-escena-barrio" },
  "to":   { "nodeType": "scene", "id": "demo-escena-escuela" },
  "distance": 1,
  "direction": "north",
  "status": "open",
  "metadata": {
    "portalId": "portal-escuela",
    "fromGatewayId": "barrio-puerta-escuela",
    "toGatewayId": "escuela-puerta-patio"
  }
}
```

- `distance` es una **distancia abstracta** en unidades de mundo. No es tiempo,
  ni combustible, ni energía, ni precio.
- `bidirectional` y `direction` describen el sentido; `restrictions` describe
  requisitos (`requires-flag`, `time-window`, `requires-item`, …) sin
  implementarlos.
- `status`: `open`, `closed`, `seasonal`, `planned`. Solo `open` y `seasonal` son
  transitables.
- `allowCycles: true` permite cerrar un ciclo; en caso contrario, la conexión que
  lo cierra es error `CYCLE_NOT_ALLOWED`.
- Un portal debe conectar dos escenas, tener `portalId` único y dos pasarelas
  (`gateway`) que declaren el mismo `portalId`. Si una pasarela lo declara y
  ningún portal la usa, es error `UNPAIRED_PORTAL`.

## 6. Registro de recursos

`assets.json` describe identificadores, tipo, estado y procedencia. **No contiene
archivos.** Estados: `unreviewed`, `pending`, `approved`, `rejected`.

En esta misión todo recurso está `pending` o `unreviewed`; ningún agente puede
marcarlo `approved`. Un recurso rechazado referenciado por una localización es
error `ASSET_REJECTED`; uno inexistente es `MISSING_ASSET`.

## 7. Versionado y determinismo

- `schemaVersion: 1` en todos los archivos.
- `contentVersion` semver por archivo, mundo y localización.
- `contentHash` = SHA-256 del JSON canónico de los registros normalizados,
  ordenados por `id`, sin contar metadatos derivados. Dos ejecuciones con los
  mismos datos producen el mismo hash; cambiar el orden de archivos o de
  registros no lo cambia.
- El formato de bundle (`nemesis.world-bundle/1`) permite exportar todo a un
  archivo y reimportarlo con el mismo hash.
