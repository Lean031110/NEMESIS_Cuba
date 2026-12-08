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
