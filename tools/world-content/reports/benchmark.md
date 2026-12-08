# Benchmark — World Content Registry

Measured by `node tools/world-content/src/benchmark.mjs` on the machine that ran it.
No number below is estimated.

## Environment

| Item | Value |
| --- | --- |
| Node.js | v24.22.1 |
| Platform | linux-x64 |
| CPU | unknown (2 logical) |
| Total RAM | 4096 MB |
| Run at | 2026-12-08T17:27:11.124Z |

## Input

| Metric | Value |
| --- | ---: |
| Locations | 10000 |
| Scenes | 25 |
| Connections | 10022 |
| Canonical size | 7.02 MB (7359313 bytes) |

## Timings (single run, wall clock)

| Phase | ms |
| --- | ---: |
| Generate catalog | 40.19 |
| Schema validation (all files) | 519.31 |
| Index catalogs | 7.73 |
| Build route graph | 3.63 |
| Full validation (schema + semantics + graph) | 614.18 |
| Graph findings | 0.03 |
| Shortest path query | 26.41 |
| SHA-256 content hash | 235.25 |
| SHA-256 content hash (repeat) | 270.22 |

## Determinism

- Two consecutive hashes equal: **true**
- Content SHA-256: `028fed87b84ba0f11bc6ba443195a840acf69d417e4577be1e77a09efbfc24a0`

## Result of the generated catalog

| Item | Value |
| --- | --- |
| Valid | true |
| Errors | 0 |
| Warnings | 2375 |
| Pending | 1 |
| Graph components | 3 |
| Path reachable | true |
| Path distance (abstract units) | 796 |

## Memory (after the run, process-wide)

| Metric | MB |
| --- | ---: |
| RSS | 363.79 |
| Heap used | 124.57 |
| Heap total | 200.27 |

Note: these are observations of one process on one machine. They are not a
cross-platform benchmark and should be re-measured where the tool will run.
