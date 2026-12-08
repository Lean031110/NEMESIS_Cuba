# Validation rules — World Content Registry

Severities: **ERROR** blocks export and service creation; **WARNING** is reported (and blocks
under `--strict`); **PENDING** is deliberately deferred and never blocks.

## 1. Schema

| Code | Sev | Meaning |
|---|---|---|
| `SCHEMA` | ERROR | A file violates `schemas/world-catalog.schema.json` (message names the keyword) |
| `SCHEMA_VERSION_LEGACY` | PENDING | A file still declares `schemaVersion: 1`; re-export to upgrade |

The schema validator supports a checked subset of JSON Schema 2020-12 and **refuses** to run on
keywords it does not implement, instead of silently ignoring them.

## 2. Identity and references

| Code | Sev | Meaning |
|---|---|---|
| `DUPLICATE_LOCATION_ID`, `DUPLICATE_SCENE_ID`, `DUPLICATE_WORLD_ID`, `DUPLICATE_ASSET_ID`, `DUPLICATE_SOURCE_ID` | ERROR | Same id in two records |
| `DUPLICATE_CONNECTION_ID` | ERROR | Same connection id twice |
| `DUPLICATE_ADMINISTRATIVE_CODE` | ERROR | Two units claim the same official code |
| `MISSING_PARENT` | ERROR | `parentId` points at nothing |
| `HIERARCHY_CYCLE` | ERROR | Parent chain loops |
| `MISSING_SCENE` | ERROR | `sceneId` points at nothing |
| `UNKNOWN_WORLD` | ERROR | `worldId` points at nothing |
| `MISSING_WORLD_REFERENCE` | ERROR | A playable location has no `worldId` (reference catalogs may omit it) |
| `CROSS_WORLD_PARENT`, `CROSS_WORLD_SCENE` | ERROR | A child belongs to another world than its parent/scene |

## 3. Territorial hierarchy

| Code | Sev | Meaning |
|---|---|---|
| `INVALID_PARENT_TYPE` | ERROR | A `contains` link not allowed by the table (e.g. `country > municipality`) |
| `SPECIAL_MUNICIPALITY_AS_PROVINCE` | ERROR | The special municipality is not a child of the country |
| `SPECIAL_MUNICIPALITY_CONTAINS_MUNICIPALITY` | ERROR | The special municipality contains municipalities (it is itself one of the 168) |
| `NO_ROOT` | ERROR | Locations exist but none is a root |
| `ROOT_NOT_COUNTRY` | WARNING | A root is not a country |
| `MULTIPLE_ROOTS` | WARNING | More than one root |

## 4. Geometry

| Code | Sev | Meaning |
|---|---|---|
| `NON_POSITIVE_DIMENSION` | ERROR | Width or height ≤ 0 |
| `COORDINATES_OUTSIDE_SCENE` | ERROR | A location anchor lies outside its scene |
| `BOUNDS_OUTSIDE_SCENE`, `BOUNDS_OUTSIDE_WORLD` | ERROR | A footprint exceeds its scene or world |
| `CHILD_DISJOINT_FROM_PARENT` | ERROR | A child footprint does not overlap its parent |
| `CHILD_ESCAPES_PARENT` | WARNING | A child extends beyond its parent |
| `SIBLINGS_OVERLAP` | WARNING | Two siblings of the same type overlap |

## 5. Scenes

| Code | Sev | Meaning |
|---|---|---|
| `EMPTY_SCENE` | ERROR | No layers |
| `DUPLICATE_LAYER_ID`, `DUPLICATE_FEATURE_ID` | ERROR | Duplicated id inside a scene |
| `MALFORMED_SHAPE` | ERROR | No usable geometry or a non-finite coordinate |
| `FEATURE_OUTSIDE_SCENE` | ERROR | A feature point lies outside the scene |
| `FEATURE_UNKNOWN_LOCATION` | ERROR | A feature links to a missing location |
| `GATEWAY_NO_EXIT`, `GATEWAY_NO_ENTRANCE` | ERROR | Gateways exist but cannot be used both ways |
| `UNREACHABLE_POINT` | ERROR | A gateway or interaction point does not touch a walkable area |
| `DUPLICATE_LAYER_Z` | WARNING | Two layers share a `z` |
| `FEATURE_LINK_OTHER_SCENE` | WARNING | A feature links to a location in another scene |
| `INTERACTION_POINT_LINK_TYPE` | WARNING | An interaction point links to an odd location type |
| `WALKABLE_OVERLAPS_BLOCKED` | WARNING | Walkable area overlaps a blocked one at the same `z` |
| `MULTIPLE_FEATURES_FOR_LOCATION` | WARNING | Several features link to the same location |
| `INTERACTION_POINT_WITHOUT_PLACEMENT` | WARNING | An interaction-point location is not placed in any scene |

## 6. Routes and portals

| Code | Sev | Meaning |
|---|---|---|
| `ROUTE_MISSING_ENDPOINT` | ERROR | A connection points at a missing node |
| `ROUTE_TO_RETIRED` | ERROR | A connection ends at a retired location |
| `SELF_CONNECTION` | ERROR | Both ends are the same node |
| `CYCLE_NOT_ALLOWED` | ERROR | A connection without `allowCycles` closes a loop of three or more connections |
| `DISCONNECTED_GRAPH` | ERROR | Walkable content forms more than one group |
| `ISOLATED_LOCATION` | ERROR | A walkable node has no passable connection |
| `PORTAL_NOT_BETWEEN_SCENES` | ERROR | A portal does not join two scenes |
| `PORTAL_MISSING_PAIR` | ERROR | A portal has no `portalId` |
| `DUPLICATE_PORTAL_ID` | ERROR | Two portals share a `portalId` |
| `PORTAL_GATEWAY_MISSING` | ERROR | A portal references a gateway that does not exist |
| `PORTAL_SIDE_MISMATCH` | ERROR | Gateway and connection disagree on the portal id |
| `UNPAIRED_PORTAL` | ERROR | A gateway declares a portal id no connection uses |
| `PORTAL_GATEWAY_REUSED` | ERROR | One gateway is used by several portals |
| `ROUTE_CLOSED` | WARNING | A closed connection is not traversable |
| `ROUTE_PLANNED` | PENDING | A planned connection is not traversable yet |
| `DIRECTION_INCONSISTENT` | WARNING | `direction` and `metadata.oppositeDirection` disagree |
| `DUPLICATE_ROUTE` | WARNING | Same endpoints, direction and type |

## 7. Assets

| Code | Sev | Meaning |
|---|---|---|
| `MISSING_ASSET` | ERROR | A reference points at an asset not in the registry |
| `ASSET_REJECTED` | ERROR | A reference points at a rejected asset |
| `ASSET_REVIEW_PENDING` | PENDING | The asset is not owner-approved (expected until the owner reviews it) |

## 8. Provenance

| Code | Sev | Meaning |
|---|---|---|
| `OFFICIAL_CLAIM_IN_PLAYABLE_CATALOG` | WARNING | A playable catalog claims official-reference provenance; move it to a reference pack |

## 9. How the counts are reported

Every report shows `errors`, `warnings` and `pending` separately, plus the graph counts
(nodes, connections, traversable connections, directed arcs, walkable components). `--strict`
turns any warning into exit code 1. Nothing downgrades an error to a warning: a catalog with a
blocking error cannot be exported and cannot back a world service.
