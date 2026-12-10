# Data model — World Content Registry

## 1. Catalog files and bundle

A catalog is a directory with a `catalog.json` manifest plus the files it declares, or a single
file with `bundleFormat: "nemesis.world-bundle/2"`. Both normalize to the same logical bundle:

| Collection | Contents |
|---|---|
| `worlds` | Coordinate system, bounds and `pixelsPerUnit` per world |
| `locations` | Territorial levels and playable content |
| `scenes` | 2D scenes: bounds, grid cells, layers, features |
| `connections` | Route graph (locations and scenes) |
| `assets` | Asset registry (ids, review status, provenance; no binaries) |
| `sources` | Cited sources: id, title, publisher, URL, access date, claim |

Bundle header: `bundleFormat`, `schemaVersion` (1 or 2, new content uses 2), `id`, `name`,
`description`, `contentVersion` (semver), `status`, `dataProvenance`, `catalogRole`,
`provenanceNotes`.

`catalogRole` is `playable` (default) or `reference`. A reference catalog may omit the world and
carry `official-reference` provenance; a playable catalog may not.

## 2. Territorial hierarchy (docs/05)

```
country
└─ province            (15 in Cuba)
└─ special-municipality (Isla de la Juventud: first level AND one of the 168 municipalities)
   └─ municipality
      └─ settlement
         └─ district | neighborhood
            └─ locality
               └─ parcel
                  ├─ building ──► interior
                  └─ business | service | landmark | interaction-point | other
```

Levels and depth:

| Type | Depth | Notes |
|---|---:|---|
| `country` | 1 | Exactly one root per world |
| `province` | 2 | Parent must be `country` |
| `special-municipality` | 2 | Parent must be `country`; may not contain municipalities |
| `municipality` | 3 | Parent is a province; the special municipality is not a parent of municipalities |
| `settlement` | 4 | City, town, village |
| `district` / `neighborhood` | 5 / 6 | Barrio, reparto, consejo popular level |
| `locality` | 7 | Named sub-area |
| `parcel` | 8 | Unique surface; a building or lot |
| `building`, `interior` | content | `parcel > building > interior` |
| `business`, `service`, `landmark`, `interaction-point`, `other` | content | Hang under the territorial chain |

Containment is **declarative**: `parentId` plus `relationToParent`
(`contains | located-in | part-of | entrance-of | operates-in`). Only `contains` is checked
against the allowed table, because administrative limits change by law and must not be
hard-coded as a political enum.

The country counter in the reference pack is: **15 provinces + 1 special municipality = 16
first-level territories**, and **167 municipalities + the special municipality = 168**.

## 3. Identifiers and codes

- `id`: `^[a-z0-9]+(-[a-z0-9]+)*$`, 2–96 characters, unique across the catalog.
- Ids are **stable and independent of any official code**. Renaming a code must not rename a
  node, and a code change must not break a save.
- `administrativeCode` (optional, `^[0-9]{2,6}$`) records the official reference code
  (ONEI: `30` province, `3001` municipality). It is reference data, never a primary key, and
  duplicates are a blocking error.
- Text names keep the official Spanish spelling, including accents. The slug used for ids
  folds accents (`Camagüey → cu-camaguey`) but the `name` field keeps them.

## 4. Units and coordinates

- All stored geometry is in **abstract world units**, never pixels.
- A world declares `coordinateSystem: { units, pixelsPerUnit, origin, bounds }`.
- A scene declares `bounds` (world units), a `cells` grid and layers.
- `position` is the anchor point of a location; `bounds` is its footprint. Both must lie inside
  the scene that contains them.
- Conversion is explicit in the service: `worldToScene`, `sceneToWorld`, `worldToCell`,
  `resolvePosition`. Screen pixels appear only in `resolvePosition().pixels`.
- Reference packs store `worldId: null`, `position: null`, `bounds: null`, `sceneId: null`.

## 5. Scenes

A scene has `layers` (`walkable`, `blocked`, `gateway`, …) with a unique `z` per layer. Features
are `area` (AABB), `line` (≥ 2 points) or `point`. Rules enforced:

- every gateway is paired with an entrance and an exit;
- every gateway and interaction point touches a walkable area;
- walkable areas must not overlap blocked areas at the same `z`;
- every interaction-point location is placed in some scene.

## 6. Routes and traversability

A connection has `type`, `from`/`to` (`location` or `scene`), `bidirectional`, `distance`
(abstract units), `status` and optional `direction`, `restrictions`, `allowCycles`, `metadata`.

`status` decides navigation: `open` and `seasonal` are traversable; `closed` and `planned` are
not (reported as warning and pending respectively). A one-way connection is never traversable
backwards, not even for connectivity queries.

## 7. Publication states

| Status | Meaning |
|---|---|
| `draft` | Work in progress |
| `review` | Proposed, awaiting owner review |
| `published` | Loadable by the game |
| `retired` | Kept for history; routes to it are blocking errors |

Locations, scenes, worlds, assets and connections use these states. Retiring is never deletion:
the id stays reserved.

## 8. Assets and review

`assets` holds ids, kind, status, description, optional path/license — never binaries.
Reference status: `unreviewed → pending → approved | rejected`.

- `unreviewed`/`pending` produce **PENDING** findings (`ASSET_REVIEW_PENDING`), never errors.
- `rejected` produces a blocking `ASSET_REJECTED` where referenced.
- **Only the owner approves art.** No agent sets `approved`, and no asset from another branch or
  PR is imported here.

## 9. Provenance

`dataProvenance` per record: `synthetic`, `illustrative`, `official-reference`, `imported`
(assets only). The playable demo is `synthetic`/`illustrative`; the administrative pack is
`official-reference` with `catalogRole: "reference"`. A playable catalog claiming
`official-reference` is warned (`OFFICIAL_CLAIM_IN_PLAYABLE_CATALOG`).
