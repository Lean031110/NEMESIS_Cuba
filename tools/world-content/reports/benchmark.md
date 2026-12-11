# Benchmark — World Content Registry

Measured by `node tools/world-content/src/benchmark.mjs`. No number below is estimated.

- Generated at: 2026-12-08T19:54:16.431Z
- Node.js: v24.22.1 on linux-x64
- CPU: unknown (2 logical)
- Repeats per phase: 5
- Seed: 20261208
- Percentiles: nearest-rank over the sorted samples; p95 with 5 samples equals the maximum

## Scenario `small`

| Input | Value |
| --- | ---: |
| Locations | 250 |
| Scenes | 4 |
| Connections | 251 |
| Canonical size | 0.18 MB (189717 bytes) |

| Phase | median ms | min | max | p95 | cache |
| --- | ---: | ---: | ---: | ---: | --- |
| schemaCompileOnce | 0.89 | — | — | — | cold, once per process |
| generate | 1.02 | 0.32 | 1.72 | 1.72 | none |
| schemaValidation | 25.77 | 21.26 | 31.93 | 31.93 | none (compiled schema reused) |
| indexCatalogs | 0.23 | 0.22 | 0.89 | 0.89 | none |
| graphBuild | 0.11 | 0.11 | 0.33 | 0.33 | none |
| fullValidation | 19.26 | 17.84 | 33.51 | 33.51 | none |
| graphFindingsCold | 0.07 | — | — | — | cold (memoised inside RouteGraph) |
| graphFindingsWarm | 0 | 0 | 0.01 | 0.01 | warm (memoised) |
| shortestPath | 0.78 | 0.65 | 1.52 | 1.52 | none (distinct node pair per sample) |
| contentHash | 7.99 | 7.11 | 13.87 | 13.87 | none |

| Result | Value |
| --- | --- |
| Valid | true |
| Errors | 0 |
| Warnings | 0 |
| Pending | 1 |
| All-node components | 3 |
| Walkable components | 1 |
| Forbidden loops | 0 |
| Directed cycles | 0 |
| Same hash twice | true |
| Content SHA-256 | `ce81e2f36fb439f15ddda4b4078a2848a1d321b4949189d8f599bad4b5bcaea5` |

Findings by code:

- `pending:ASSET_REVIEW_PENDING`: 1

Memory: RSS 167.63 MB, heap used 11.83 MB, heap total 17.69 MB, process peak RSS 167.87 MB.

## Scenario `medium`

| Input | Value |
| --- | ---: |
| Locations | 2000 |
| Scenes | 12 |
| Connections | 2009 |
| Canonical size | 1.43 MB (1504690 bytes) |

| Phase | median ms | min | max | p95 | cache |
| --- | ---: | ---: | ---: | ---: | --- |
| schemaCompileOnce | 0.89 | — | — | — | cold, once per process |
| generate | 2.89 | 2.11 | 8.02 | 8.02 | none |
| schemaValidation | 119.71 | 115.17 | 165.56 | 165.56 | none (compiled schema reused) |
| indexCatalogs | 1.16 | 1.05 | 1.25 | 1.25 | none |
| graphBuild | 0.47 | 0.32 | 2.44 | 2.44 | none |
| fullValidation | 129.79 | 121.55 | 154.67 | 154.67 | none |
| graphFindingsCold | 0 | — | — | — | cold (memoised inside RouteGraph) |
| graphFindingsWarm | 0 | 0 | 0 | 0 | warm (memoised) |
| shortestPath | 1.47 | 1.26 | 3.21 | 3.21 | none (distinct node pair per sample) |
| contentHash | 42.46 | 38.76 | 44.24 | 44.24 | none |

| Result | Value |
| --- | --- |
| Valid | true |
| Errors | 0 |
| Warnings | 0 |
| Pending | 1 |
| All-node components | 3 |
| Walkable components | 1 |
| Forbidden loops | 0 |
| Directed cycles | 0 |
| Same hash twice | true |
| Content SHA-256 | `930a25b51efca5815678cc81b1d0a2d9d8ac9982cd9791e23759e5ed5d33907e` |

Findings by code:

- `pending:ASSET_REVIEW_PENDING`: 1

Memory: RSS 271.19 MB, heap used 28.12 MB, heap total 92.14 MB, process peak RSS 271.44 MB.

## Scenario `large`

| Input | Value |
| --- | ---: |
| Locations | 10000 |
| Scenes | 25 |
| Connections | 10022 |
| Canonical size | 7.18 MB (7526172 bytes) |

| Phase | median ms | min | max | p95 | cache |
| --- | ---: | ---: | ---: | ---: | --- |
| schemaCompileOnce | 0.89 | — | — | — | cold, once per process |
| generate | 11.56 | 8.49 | 38.73 | 38.73 | none |
| schemaValidation | 561.29 | 551.5 | 578.79 | 578.79 | none (compiled schema reused) |
| indexCatalogs | 6.49 | 5.92 | 6.83 | 6.83 | none |
| graphBuild | 2.51 | 2.31 | 6.35 | 6.35 | none |
| fullValidation | 596.1 | 583.16 | 688.74 | 688.74 | none |
| graphFindingsCold | 0 | — | — | — | cold (memoised inside RouteGraph) |
| graphFindingsWarm | 0 | 0 | 0.01 | 0.01 | warm (memoised) |
| shortestPath | 18.73 | 15.75 | 21.26 | 21.26 | none (distinct node pair per sample) |
| contentHash | 194.44 | 192.89 | 206.1 | 206.1 | none |

| Result | Value |
| --- | --- |
| Valid | true |
| Errors | 0 |
| Warnings | 0 |
| Pending | 1 |
| All-node components | 3 |
| Walkable components | 1 |
| Forbidden loops | 0 |
| Directed cycles | 0 |
| Same hash twice | true |
| Content SHA-256 | `21d2244035ccd298df0cb791f738ff15b50327c31a5e2ca984f95cb248861faf` |

Findings by code:

- `pending:ASSET_REVIEW_PENDING`: 1

Memory: RSS 468.63 MB, heap used 210.94 MB, heap total 278.15 MB, process peak RSS 468.63 MB.

These are observations of one process on one machine, not a cross-platform guarantee.
