# Contratos de integración (v1.0.0)

Superficie pública: `createWorldService(bundle)` en
`tools/world-content/src/contracts.mjs`. El servicio es **inmutable**
(`Object.freeze`), síncrono y no hace E/S después de construirse.

```js
import { loadCatalog } from './tools/world-content/src/loader.mjs';
import { createWorldService } from './tools/world-content/src/contracts.mjs';

const { bundle } = await loadCatalog('tools/world-content/data/camaguey-demo');
const world = createWorldService(bundle);

world.getHierarchy('demo-casa-familia');
world.getNeighbours('demo-reparto-almendros');
world.findPath('demo-casa-familia', 'demo-plaza');
```

## Inventario

| Método | Devuelve | Uso previsto |
| --- | --- | --- |
| `contractVersion` | `"1.0.0"` | Negociación. |
| `contentHash` | SHA-256 | Cacheado/invalidación. |
| `getLocation(id)` | Ref | Datos mínimos de una localización. |
| `listLocations(filter)` | Ref[] | `type`, `sceneId`, `status`, `tag`, `parentId`. |
| `getChildren(id)` | Ref[] | Hijos directos. |
| `getDescendants(id, {maxDepth})` | (Ref & `depth`)[] | Subárbol. |
| `getHierarchy(id)` | `{id,type,ancestors,path,isTerritorial}` | Ruta raíz → nodo. |
| `getTerritoryOf(id)` | Ref \| null | Territorio del que depende una entidad. |
| `getSceneDimensions(sceneId)` | `{world,bounds,cellSize,layerCount}` | Tamaño de escenario y escala. |
| `getSceneEntrances(sceneId)` | Gateway[] | Entradas/salidas y `portalId`. |
| `getSceneConnections(sceneId)` | Portal[] | Conexiones entre escenas. |
| `getRoutes(id)` | Conexión[] | Aristas que tocan un nodo. |
| `getNeighbours(id)` | string[] | Vecinos transitables. |
| `findPath(fromId, toId)` | `{reachable,path,distance,connectionIds}` | Ruta estructural. |
| `getBuildingMetadata(id)` | `{metadata,assets,localization,…}` | Ficha de edificio. |
| `getContentRefs(id)` | `{owner,assets}` | Referencias gráficas. |
| `worldToScene(sceneId, p)` | `{x,y}` | Render. |
| `sceneToWorld(sceneId, p)` | `{x,y}` | Datos ↔ render. |
| `worldToCell(sceneId, p)` | `{column,row}` | Rejilla. |
| `resolvePosition(p, sceneId)` | `{world,scene,pixels}` | Posición completa. |
| `graph` | `RouteGraph` | Solo herramientas; el juego no debería necesitarlo. |

`Ref` = `{id, type, name, parentId, sceneId, status, tags, position, bounds}`.
Son copias: mutarlas no altera el catálogo.

## Garantías y errores

- Ids desconocidos lanzan `WorldContractError` con `code`
  (`UNKNOWN_LOCATION`, `UNKNOWN_SCENE`, `MISSING_PARENT`, `HIERARCHY_CYCLE`).
- `findPath` no lanza por nodos desconocidos: devuelve
  `{reachable:false, reason:'unknown-node'|'no-path'}`.
- `distance` es la suma de distancias abstractas del catálogo. **No** es tiempo,
  combustible, energía ni dinero.
- El servicio no conoce Phaser, HTTP, SQL, usuarios, sesiones ni relojes.

## Contrato hacia el backend (futuro)

Un endpoint podría exponer:

```json
{
  "contractVersion": "1.0.0",
  "contentHash": "22ea…",
  "location": { "id": "demo-bodega", "type": "business", "sceneId": "demo-escena-barrio" },
  "hierarchy": ["cu", "cu-camaguey", "cu-camaguey-camaguey", "demo-distrito-norte", "demo-barrio-almendros", "demo-reparto-almendros", "demo-bodega"],
  "scene": { "bounds": { "x": 40, "y": 40, "width": 420, "height": 300 }, "cellSize": { "width": 4, "height": 4 } },
  "metadata": { "businessKind": "grocery", "synthetic": true }
}
```

El servidor **no** debe recalcular rutas con otra fuente: usa `findPath` del
servicio o replica su resultado. Si el catálogo cambia, `contentHash` cambia y las
cachés deben invalidarse.

## Compatibilidad

- Campos nuevos: se añaden sin romper (los consumidores deben ignorar campos
  desconocidos).
- Cambios de forma o de semántica de un método: nueva versión de contrato
  (`CONTRACT_VERSION`) y nueva función, sin romper la anterior en la misma fase.
- Nada de este contrato depende de datos de otros módulos; si un módulo necesita
  precios, horarios o clima, los pide a **su** fuente y los cruza por `id`.
