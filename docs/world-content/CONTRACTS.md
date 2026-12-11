# Public contracts — World Content Registry

**Contract version: `2.0.0`** (exported as `CONTRACT_VERSION`). Schema version 2.

## 1. Obtaining content

```js
import { loadValidatedCatalog, validateBundleObject, createWorldService } from
  './tools/world-content/src/index.mjs';

const validated = await loadValidatedCatalog('tools/world-content/data/camaguey-demo');
const world = createWorldService(validated);
```

- `loadValidatedCatalog(path, { schemaPath?, allowInvalid? })` → **validated catalog** or
  `CatalogValidationError`. `allowInvalid` exists only so the CLI can print a report for a broken
  catalog; it never returns something a service accepts.
- `validateBundleObject(bundle, { id?, name?, allowInvalid? })` → same shape for in-memory
  content (tests, generators, fixtures).
- `createWorldService(validated)` → frozen service. Passing a raw bundle throws
  `UNVALIDATED_CATALOG`.

The validated object exposes `bundle`, `validation`, `graph`, `hash`, `schemaVersion`,
`catalogRole`, `source` and `catalogs`. Only `hash`, `schemaVersion`, `catalogRole` and the
service are meant for game code; `bundle` and `graph` are for tooling.

## 2. Service surface

| Member | Returns |
|---|---|
| `contractVersion` | `"2.0.0"` |
| `contentHash` | SHA-256 of the normalized catalog |
| `schemaVersion`, `catalogRole` | Catalog metadata |
| `getHierarchy(id)` | `{ id, type, ancestors[], path[], isTerritorial }`, root first |
| `getTerritoryOf(id)` | Nearest territorial ancestor, or `null` |
| `listLocations(filter)` | Refs filtered by `type`, `sceneId`, `status`, `tag`, `parentId` |
| `getLocation(id)` / `getChildren(id)` / `getDescendants(id, {maxDepth})` | Refs |
| `getSceneDimensions(sceneId)` | World size, `pixelsPerUnit`, scene `bounds`, `cellSize`, layer count |
| `getSceneEntrances(sceneId)` | Gateways with role, direction, shape, portal id |
| `getSceneConnections(sceneId)` | Portals touching the scene, both sides resolved, `traversable` |
| `getRoutes(id)` | Connections touching the node with `canDepart` / `canArrive` / `traversable` |
| `findPath(from, to)` | `{ reachable, path[], distance, connectionIds[], reason? }` |
| `getNeighbours(id)` | **Traversable departures only** |
| `getIncoming(id)` | Nodes with a traversable connection into `id` |
| `getUndirectedNeighbours(id)` | Weak-connectivity neighbours (never for navigation) |
| `getBuildingMetadata(id)` | Safe copy: name, tags, metadata, assets, code, scene, status |
| `getContentRefs(id)` | Asset refs for a location or scene |
| `worldToScene` / `sceneToWorld` / `worldToCell` / `resolvePosition` | Coordinate conversion |
| `routes` | Read-only graph facade (below) |

Unknown ids throw `WorldContractError` with `code` (`UNKNOWN_LOCATION`, `UNKNOWN_SCENE`,
`HIERARCHY_CYCLE`, `MISSING_PARENT`).

## 3. Immutability

- Every record the service keeps is deep-frozen after a structural clone; the caller's bundle is
  never frozen or modified.
- Every getter returns a **fresh plain object** (arrays included). Mutating a returned value is
  harmless: the next query answers exactly the same.
- The service object itself is frozen. No mutable graph is exposed; `service.graph` is
  `undefined`, and `service.routes` is a frozen facade returning copies:
  `stats`, `findings`, `neighbours`, `incoming`, `undirectedNeighbours`, `isTraversable`,
  `findPath`, `components`.

## 4. Graph semantics

| Concept | Method | Meaning |
|---|---|---|
| Departures | `getNeighbours`, `findPath` | Follow direction. A one-way A→B does not let B reach A |
| Arrivals | `getIncoming` | Who can reach this node |
| Weak connectivity | `getUndirectedNeighbours`, `routes.components` | Detection of disconnected content only |
| Traversability | connection `status` | `open` and `seasonal` only; `closed` and `planned` are not |
| Forbidden loops | validation `CYCLE_NOT_ALLOWED` | A connection without `allowCycles` joining two already-connected nodes, through three or more distinct connections |

Two-way streets are not loops: a single bidirectional connection and a pair of opposite one-way
connections are both accepted. A directed three-node cycle is reported separately in
`stats.directedCycles` and is blocking when the connections do not set `allowCycles`.

Connectivity is computed over the whole weak graph and reported as **walkable components**
(territorial nodes may act as connectors). A generated catalog with 10 000 locations shows
3 all-node components — the country, the province and the municipality, none of them walkable —
and 1 walkable component. That is by design, not a defect.

## 5. Evolving the contract

1. **Additive changes** (new optional fields, new methods) do not bump the major version.
2. **Breaking changes** (renamed methods, changed return shape, stricter validation) bump the
   major version here and in `package.json`, and are written in `CHANGELOG.md` with a migration.
3. **Schema changes** bump `schemaVersion` and the bundle format. Old files stay readable: the
   schema accepts `schemaVersion` 1 and 2, and version 1 produces a `SCHEMA_VERSION_LEGACY`
   pending finding instead of failing.
4. A consumer must never depend on the internal `bundle` shape when a service method exists.
5. Record ids are never reused or renumbered; retiring keeps the id.

### Migration 1.0.0 → 2.0.0 (breaking)

| Change | Why | What a consumer must do |
|---|---|---|
| `createWorldService(bundle)` → `createWorldService(validated)` | Validation can no longer be skipped | Call `loadValidatedCatalog` first |
| `getNeighbours` no longer returns incoming edges | One-way roads were navigable backwards | Use `getIncoming` for arrivals, `getUndirectedNeighbours` for connectivity |
| `service.graph` removed | A mutable `RouteGraph` was exposed by an "immutable" service | Use `service.routes` |
| `schemaVersion` 1 → 2, bundle `…/1` → `…/2` | Special municipality, parcel, interior, `catalogRole`, `administrativeCode` | Re-export; v1 files still load with a pending finding |
| `DEFAULT_CATALOG` hash changes | The hash now covers `schemaVersion` and `catalogRole` | Re-pin `reports/catalog.sha256` |
| Cycle rule rewritten | Bidirectional edges produced false positives | Mark only genuine loops |

## 6. Cuarta pasada: sobre jugable y activos (2026-12-10)

El sobre `nemesis.playable-scenes/1` se verifica con
`verifyPlayableSceneBundle` de `@nemesis/domain`:

1. `format` debe ser exactamente `nemesis.playable-scenes/1`.
2. `contentVersion` debe ser una versión con mayor `1`.
3. `scenes` debe ser una lista con `sceneId` únicos.
4. Cada escena pasa por `parseSceneConfig` y `validateSceneConfig`.
5. `contentHash` debe ser un SHA-256 de 64 hex y coincidir con el cálculo sobre
   `{ contentVersion, scenes }` en JSON canónico y orden por `sceneId`.

La validación semántica y la verificación de integridad son comprobaciones
distintas; ambas son obligatorias. Un cambio de una etiqueta con el hash anterior
produce `CONTENT_HASH_MISMATCH`.

Contrato de publicación: cada arquetipo resuelve un prefab de
`PREFAB_BY_ARCHETYPE`; cada prefab y cada `prefab-vivienda-*` debe existir en
`content/assets/registry.json`. Un asset `rejected` bloquea; un asset `approved`
necesita archivo, SHA-256 y licencia con redistribución. Un
`code-drawn-placeholder` solo puede estar `draft`.
