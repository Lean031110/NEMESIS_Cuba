# Changelog — `@nemesis/world-content`

## Unreleased

### Changed

- Formatting pass: all module files follow Prettier. Fixtures, the administrative reference and
  the benchmark report are emitted with Prettier (`json-format.mjs`, `printWidth: 100`), so the
  `--check` regeneration remains byte-identical.
- JSON generators use the repository's Prettier devDependency; runtime remains dependency-free.

### Verified

- 168 tests pass (`npm --prefix tools/world-content test`).
- `npm --prefix tools/world-content run verify` passes (fixtures, reference and strict validation).

## 2.0.0 — 2026-12-08

Breaking contract and schema release. See `docs/world-content/CONTRACTS.md` §5 for the
migration table.

### Added

- `catalogRole: "playable" | "reference"` in the bundle; the hash covers it.
- Territorial types `special-municipality` (Isla de la Juventud) and content types `parcel` and
  `interior`, completing `country → province | special municipality → municipality → settlement
  → district | neighborhood → locality → parcel → building → interior`.
- Optional `administrativeCode` (`^[0-9]{2,6}$`) as reference data, with blocking duplicate
  detection (`DUPLICATE_ADMINISTRATIVE_CODE`).
- Rules `SPECIAL_MUNICIPALITY_AS_PROVINCE`, `SPECIAL_MUNICIPALITY_CONTAINS_MUNICIPALITY`,
  `MISSING_WORLD_REFERENCE`, `SCHEMA_VERSION_LEGACY`.
- `pipeline.mjs`: `loadValidatedCatalog` / `validateBundleObject` returning a branded validated
  catalog; `createWorldService` refuses anything else.
- Read-only graph facade `service.routes` (`stats`, `findings`, `neighbours`, `incoming`,
  `undirectedNeighbours`, `isTraversable`, `findPath`, `components`).
- `getIncoming` and `getUndirectedNeighbours`, separate from `getNeighbours`.
- Directorial cycle detection: `stats.directedCycles` for cycles of three or more nodes.
- Cuban administrative reference pack (`reference/cuba-administrative/`): 15 provinces, 1
  special municipality, 167 municipalities, 168 municipalities counting the special one, with
  codes, parents, source, access date and confidence; no geometry.
- Benchmark rewritten: three scenarios (250 / 2 000 / 10 000 locations), repeated samples,
  median/min/max/p50/p90/p95, per-phase timings, cold/warm labelling, instant and peak memory,
  fixed seed, warning and component diagnostics written into the report.
- Docs: architecture, data model, contracts, validation rules, authoring guide, sources,
  integration plan, reference pack README.

### Changed (breaking)

- `createWorldService(bundle)` → `createWorldService(validated)`. Raw bundles throw
  `UNVALIDATED_CATALOG`.
- `getNeighbours(id)` returns **traversable departures only**. It no longer returns incoming
  edges, so a one-way route can no longer be walked backwards.
- `service.graph` removed. The mutable `RouteGraph` is no longer exposed.
- Schema 1 → 2, bundle `nemesis.world-bundle/1` → `…/2`. `schemaVersion: 1` still loads and
  produces a `SCHEMA_VERSION_LEGACY` pending finding.
- Content hash changed: it now includes `schemaVersion` and `catalogRole`, and the demo records
  were migrated to v2. `reports/catalog.sha256` re-pinned.
- Cycle detection: union-find over distinct connections with an exemption for a parallel pair.
  Two-way streets (one bidirectional connection, or two opposite one-way connections) are no
  longer false positives; loops need three or more distinct connections.
- Connectivity is reported as walkable groups over the whole weak graph, so territorial nodes can
  act as connectors and are not counted as disconnected content.

### Fixed

- Graph directionality: adjacency, departures, arrivals and weak connectivity are now separate
  concerns, each with its own method and tests.
- Immutability: deep freeze plus a fresh deep copy on every getter (`getRoutes`,
  `getSceneEntrances`, `getSceneDimensions`, `getSceneConnections`, `getBuildingMetadata`,
  `getContentRefs`, `listLocations`, `getLocation`, `getChildren`, `getDescendants`,
  `getHierarchy`, `getTerritoryOf`, `findPath`), tested by mutating returned values.
- Validation can no longer be skipped through the public API; every CLI command and every
  in-memory path goes through the same pipeline.
- Fixtures: one valid baseline plus one minimal mutation per case, 30 cases, deterministic and
  regenerable, with `--check` drift detection.
- Generator: interaction points are now real scene features (they no longer produce
  `INTERACTION_POINT_WITHOUT_PLACEMENT`), and neighbourhoods no longer reuse the scene rectangle
  as their own footprint (no more `SIBLINGS_OVERLAP`). A 10 000-location generated catalog now
  produces exactly one pending finding (the intentionally unreviewed placeholder asset), zero
  warnings and zero errors; its three all-node components are the three territorial nodes, with
  one walkable component.

### Verified

- 146 tests pass (`npm --prefix tools/world-content test`).
- Demo: 0 errors, 0 warnings, 7 pending; 23 locations, 3 scenes, 22 connections, 1 walkable
  component. Reference: 184 locations, 0 errors, 0 warnings, 0 pending.
