# World Content Registry — delivery report

**Repository:** `Lean031110/NEMESIS_Cuba` (production game repository)
**Base:** `main` @ `26f5acc74aced06be5b85baefe6a1286ac813efb` (the branch was rebased onto this HEAD)
**Branch:** `feature/world-content-registry`
**Scope:** `tools/world-content/**` and `docs/world-content/**` only
**Status:** implementation complete and verified locally; **publication blocked** (see §9)

The historical repository `Lean031110/NEMESIS_MCA` and its Draft PR #14 were not used as a
destination: nothing was pushed there and PR #14 was neither merged, closed nor edited. The MCA
working tree was restored to its PR #14 commit `7aa7604` and `git status` there shows only the
untracked local clone of this repository.

## 1. Content hashes

| Catalog | SHA-256 | Role |
|---|---|---|
| `camaguey-demo` (synthetic playable demo) | `11af92b95956b99c0f4c590b8c46cc902785d0b9b89172d109c08d8e1148e076` | `playable` |
| `cuba-administrative` (national reference) | `f2b59924b1afaf87bd1e3165e287b853419b51a2824d51060996fb3574301547` | `reference` |

`reports/catalog.sha256` holds both. Export → re-import of the demo returns the same hash.

## 2. Results

| Check | Result |
|---|---|
| `node --test tools/world-content/tests/*.test.mjs` | **146 / 146 pass**, 0 fail |
| `node tools/world-content/src/cli.mjs validate --strict` (demo) | **exit 0** |
| Demo findings | 0 errors, 0 warnings, 7 pending (6 `ASSET_REVIEW_PENDING` + 1 `ROUTE_PLANNED`) |
| Demo graph | 23 locations, 3 scenes, 22 connections, 1 walkable component, 0 loops |
| Reference `validate` | **exit 0**, 184 locations, 0 errors, 0 warnings, 0 pending |
| `fixtures/generate-fixtures.mjs --check` | up to date (30 cases) |
| `reference/…/build-reference.mjs --check` | up to date (184 units) |
| `export --out` | exit 0, hash identical to source |
| `export` of an invalid catalog | **exit 1, no file written** |
| `validate` on `closed-route-warning` | exit 0 (warning) |
| `validate --strict` on the same fixture | **exit 1** (warnings block) |
| `npm run lint` (whole repo) | **exit 0** |
| `npm run build` (whole repo) | **exit 0** |
| `npm test` (all workspaces) | **exit 0** — 6 suites: 39, 9, 13, 7, 10, 74 tests |
| `npm run test:tools` | exit 0 |
| `node tools/security/scan-secrets.mjs --root .` | exit 0, no secrets in 549 files |

Package tests are separate from the monorepo suites: the 146 package tests are the registry's own
suite, the workspace suites are the pre-existing project tests, run to prove nothing else broke.

## 3. Defects found and fixed

| # | Defect | Fix |
|---|---|---|
| A | `getNeighbours()` returned incoming edges, so a one-way street was walkable backwards | Departures (`getNeighbours`), arrivals (`getIncoming`) and weak adjacency (`getUndirectedNeighbours`) are separate; `findPath` follows direction; `closed`/`planned` are not traversable |
| A2 | Cycle detection treated every edge as undirected: two-way streets were false positives | Union-find over distinct connections with a parallel-pair exemption; a loop needs ≥ 3 distinct connections; directed cycles reported separately |
| B | Only the outer service object was frozen; getters returned internal arrays/objects and a mutable `RouteGraph` was exposed | Deep freeze + fresh deep copy in every getter; `service.graph` removed; `service.routes` is a frozen read-only facade; tests mutate returned values and re-query |
| C | Integration could call `loadCatalog()` and build a service without validation | `loadValidatedCatalog` / `validateBundleObject` produce a branded validated catalog; `createWorldService` throws `UNVALIDATED_CATALOG` otherwise; every CLI command uses the same path; examples and tests updated |
| D | Territorial model could not represent the special municipality, `parcel` or `interior` | Schema v2: `special-municipality`, `parcel`, `interior`, `administrativeCode`, nullable `worldId` for reference catalogs, `catalogRole`; v1 still loads with a pending finding |
| E | Fixtures repeated whole catalogs and drifted | One valid baseline plus one minimal mutation per case (30 cases), regenerable, `--check` in CI-able form |
| F | Benchmark reported single cold runs, no percentiles, no separated phases, no memory split | Rewritten: 3 scenarios, 5 repeats, median/min/max/p50/p90/p95, per-phase timings, cold vs warm labelled, instant and peak memory, fixed seed, diagnostics |
| G | Generator: interaction points were locations without any scene placement (50 warnings at 400 locations, 2 375 at 10 000) and neighbourhoods reused the scene rectangle (8 `SIBLINGS_OVERLAP`) | Interaction points are real gateway-layer features; neighbourhoods no longer claim the scene footprint. Generated catalogs now report 0 warnings, 0 errors, 1 intentional pending asset review |
| H | "3 components" in the large generated catalog | Not a defect: they are the country, the province and the municipality, which are territorial connectors, not walkable content. Connectivity is now reported as **walkable components** (1) alongside all-node components (3), so the number is explained instead of hidden |
| I | `administrativeCode: "CU"` on the country violated the numeric pattern | The country carries `metadata.isoAlpha2: "CU"` and no numeric code; the reference pack validates with 0 errors |

## 4. Administrative reference (Mission 3)

`reference/cuba-administrative/`: 1 country, **15 provinces**, **167 municipalities**, **1 special
municipality** = **168 municipalities counting the special territory**. Codes follow the ONEI
numbering (`30`, `3001`, `4001`), ids are accent-folded slugs independent of the code, parents are
explicit, every record cites source, access date and confidence, and nothing carries geometry,
coordinates, scenes or a playable flag. Isla de la Juventud is a `special-municipality` child of
the country, never a province and never the parent of municipalities.

Automated checks (all in `tests/reference.test.mjs`): 15 provinces; 1 special municipality; 168
counting the special one; no duplicate codes; no duplicate ids; every parent exists; one parent per
municipality; Spanish accents preserved; no invented geometry; deterministic builder, hash and
export/import.

## 5. Benchmark (reproducible)

```sh
node tools/world-content/src/benchmark.mjs --repeats 5
```

Medians from `reports/benchmark.md` on this machine (Node 24.22.1):

| Phase | 250 loc | 2 000 loc | 10 000 loc |
|---|---:|---:|---:|
| generate | 1.02 ms | 2.89 ms | 11.56 ms |
| schema validation | 25.77 ms | 119.71 ms | 561.29 ms |
| index | 0.23 ms | 1.16 ms | 6.49 ms |
| graph build | 0.11 ms | 0.47 ms | 2.51 ms |
| full validation | 19.26 ms | 129.79 ms | 596.10 ms |
| shortest path | 0.78 ms | 1.47 ms | 18.73 ms |
| content hash | 7.99 ms | 42.46 ms | 194.44 ms |
| canonical size | 0.18 MB | 1.43 MB | 7.18 MB |
| warnings / errors | 0 / 0 | 0 / 0 | 0 / 0 |
| pending (asset review) | 1 | 1 | 1 |
| walkable components | 1 | 1 | 1 |

Peak RSS for the largest scenario: 477.5 MB (process high-water mark, including earlier scenarios).

## 6. Migration and versioning

- Contract `2.0.0`; schema `2`; bundle `nemesis.world-bundle/2`; v1 files still load
  (`SCHEMA_VERSION_LEGACY`, pending).
- Breaking changes and the migration steps: `docs/world-content/CONTRACTS.md` §5 and
  `tools/world-content/CHANGELOG.md`.

## 7. Documentation

`docs/world-content/`: README, ARCHITECTURE, DATA_MODEL, CONTRACTS, VALIDATION_RULES,
AUTHORING_GUIDE, CUBAN_GEOGRAPHY_SOURCES (sources, dates, limits), FUTURE_INTEGRATION, plus the
reference pack README and the package README.

## 8. What was not touched

No migrations, backend, economy, kernel, Phaser, apps, workflows, root manifests or CI were
modified. `git diff --stat main...HEAD` covers only `tools/world-content/**` and
`docs/world-content/**`.

## 9. Limitations and open items (not hidden)

1. **Publication blocked.** The environment has no write credentials for
   `Lean031110/NEMESIS_Cuba`. `git ls-remote` (read) returns
   `26f5acc7… refs/heads/main`; `git push` fails with
   `fatal: could not read Username for 'https://github.com': No such device or address`. `gh` is
   not installed and no `GITHUB_TOKEN` exists in the environment. The commit exists locally on
   `feature/world-content-registry`; no other repository was used as a substitute.
2. **Draft PR cannot be opened** for the same reason. Once credentials are available:
   `git push -u origin feature/world-content-registry` then open a Draft PR to `main`.
3. **Referenced canonical documents are not in this repository.** `docs/` in `NEMESIS_Cuba`
   contains `PROJECT_CHARTER`, `DELIVERABLES`, `DESIGN_REVIEW_CHECKLIST`, `DECISION_LOG`,
   `RESEARCH_PROTOCOL`, `AGENT_START_HERE` and `research/SOURCE_REGISTER.md`; documents 03, 05,
   26, 27, 45, 48, 49 and 52 (and `docs/implementation/52` traceability matrix) exist only in the
   historical expediente. The territorial model was therefore aligned with the model described in
   the mission brief and documented in `DATA_MODEL.md` §2. **No traceability matrix exists in
   this repository, so none was modified** — creating one would be a new artifact, not an update.
4. The one and only official source for the complete national list is the ONEI DPA PDF
   (consulted 2026-12-08); it was not contrasted municipality by municipality with the Gaceta
   Oficial. Three spellings corrected against PDF text-extraction artefacts are recorded as
   `nameNote` instead of silent substitutions.
5. No official geometry, boundaries, neighbourhoods or *consejos populares* are included.
6. No graphic asset is approved. `ASSET_REVIEW_PENDING` remains pending until the owner reviews
   the art.
7. The demo catalog is synthetic and says so in every record; it does not represent the real city
   of Camagüey.
8. Polygon geometry is validated through its bounding box; terrain walkability is rectangular;
   `listLocations` has no pagination. Documented in `ARCHITECTURE.md` §5.

---

## 3. Audit & hardening pass (forensic audit)

**Commit base for this pass:** `8ee776b5f6efdc9a0cafcf031f718b6fd29f9e51` (previous delivery)
**Commit final for this pass:** see `git rev-parse HEAD` after push
**Scope unchanged:** `tools/world-content/**` and `docs/world-content/**` only.

### 3.1 Repository separation
- The `nemesis-cuba/` clone was moved out of the MCA working tree to `/tmp/nemesis-cuba` (outside `Lean031110/NEMESIS_MCA`).
- MCA `git status --short` is now empty; `git rev-parse --show-toplevel` points at the MCA root; Cuba's toplevel is `/tmp/nemesis-cuba`. The two `.git` directories belong to their own repositories. No Cuba file appears in the MCA diff.

### 3.2 Immutability hardening
- Validation brand is now backed by a module-private `WeakSet` (`VALIDATED_INSTANCES` in `pipeline.mjs`). `isValidatedCatalog` requires membership in that set in addition to the symbol brand and `validation.valid`. A manually constructed object can no longer pose as a validated catalog, and the symbol brand cannot be forged via a public property.
- `deepFreeze` now handles `Map` and `Set`: their mutating methods (`set`/`add`/`delete`/`clear`) are replaced with throwing stubs before freezing, because `Object.freeze` alone does not stop those prototype methods. Nested Map/Set values are frozen recursively; cycles are guarded with a `WeakSet`.
- `exportBundle` deep-clones every collection, so exported bundles share no mutable references with the input bundle or with a service built from it.
- `deepFreeze` is now exported from `contracts.mjs`/`index.mjs` for direct verification.

### 3.3 Graph semantics
- Added `tests/graph-semantics.test.mjs` with cases A–J (two-way vs cycle, real 3-node cycle, parallel connections, self-loop, one-way not bidirectional, closed/planned not routable, isolated node, disconnected components, directed vs undirected cycles). All pass.

### 3.4 Pagination
- `listLocations` now supports opt-in cursor pagination (`limit`, `cursor`, `page`) while keeping the plain-array return for existing callers. Cursor is validated; order is stable by id; no repeats or gaps. Tested in `tests/pagination.test.mjs`.

### 3.5 Benchmark methodology
- Default repeats raised to 30 with 3 warm-up iterations (discarded). Environment metadata already recorded (Node version, OS, arch, CPU, memory). Added `maxObservedRssMb`/`maxObservedHeapUsedMb` sampled per scenario, explicitly labelled as observed maxima, not a true peak. `process.resourceUsage().maxRSS` remains a process high-water mark. Percentile wording clarified.

### 3.6 Tests
- `node --test tools/world-content/tests/*.test.mjs` → **168 / 168 pass** (was 146).
- New tests: `immutability-hardening.test.mjs` (7), `graph-semantics.test.mjs` (10), `pagination.test.mjs` (5).

### 3.7 Global checks (executed this pass)
- `npm run lint` → exit 0
- `npm run build` → exit 0
- `npm run typecheck` → exit 0
- `npm test` → exit 0 (6 suites: 39, 9, 13, 7, 10, 74)
- `npm run test:tools` → exit 0 (8)
- `git diff --check` → clean
- `node tools/security/scan-secrets.mjs --root .` → 0 secrets in 560 files
- `node --test tools/world-content/tests/*.test.mjs` → 168/168

### 3.8 Status buckets (audit closure)

**VERIFIED**
- Repositories separated and clean (MCA + Cuba).
- Immutability brand non-forgeable (WeakSet); Map/Set mutators blocked; getters return independent copies; exported bundles deep-cloned.
- Graph semantics A–J tested and passing.
- v1/v2 compatibility (import, normalize, validate, export, round-trip, legacy pending) tested.
- Cuba reference: 1 country, 15 provinces, 167 municipalities, 1 special municipality = 184; unique codes/ids; no orphans; IJV is special-municipality, never a province; provenance (source, publisher, URL, access date, confidence) present.
- Generator determinism; `--check` deterministic; invalid export fails before writing; atomic write via temp + rename.
- Benchmark: 30 reps, warm-up, env metadata, observed memory maxima labelled.
- Pagination validated (no repeats/gaps, filters consistent, invalid cursor rejected).
- `npm run lint`, `build`, `typecheck`, `test`, `test:tools`, `git diff --check`, `scan-secrets` all pass.

**IMPLEMENTED WITHOUT FULL VALIDATION**
- Integration proposal for the World Content Registry with the NÉMESIS CUBA backend (contracts, ids, versioning, loading, persistence, cache, update strategy, compatibility) — documented in `docs/world-content/FUTURE_INTEGRATION.md`, no production services touched.
- Three-layer model (administrative reference / spatial content / playable content) — documented; no automatic conversion of the 10 000 synthetic locations into playable content.

**PENDING**
- Traceability matrix: no numbered docs (03/05/26/27/45/48/49/52) exist in `NEMESIS_Cuba/docs/`, so there is nothing to update. Documented here and in the report.
- True peak RSS measurement: Node exposes only a process high-water mark; labelled as observed maxima instead.

**BLOCKED**
- None code-side. Publication of the branch/PR is handled separately (see §9 of the previous report and the PR link).

**NOT IMPLEMENTED**
- No playable world content derived from the administrative reference (no geometries, scenes or assets invented).
- No backend/kernel/social/chat/ledger changes.
