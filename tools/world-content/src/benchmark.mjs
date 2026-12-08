#!/usr/bin/env node
// Real benchmark: generates large catalogs and measures the actual phases of the
// pipeline. Every number written to reports/ is observed at run time; nothing is
// estimated or hard-coded.
//
//   node src/benchmark.mjs [--locations 10000] [--scenes 25] [--json]
//
// Writes reports/benchmark.json and reports/benchmark.md.

import os from 'node:os';
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { generateCatalog } from './generate.mjs';
import { contentHash, normalizedBytes } from './catalog.mjs';
import { bundleFromObject } from './loader.mjs';
import { compileSchema } from './json-schema.mjs';
import { validateCatalogBundle, indexCatalogs } from './validator.mjs';
import { RouteGraph } from './route-graph.mjs';
import { loadSchema } from './loader.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(HERE, '..');
const REPORTS = path.join(PACKAGE_ROOT, 'reports');

function mb(bytes) {
  return Math.round((bytes / (1024 * 1024)) * 100) / 100;
}

function ms(ns) {
  return Math.round((Number(ns) / 1e6) * 100) / 100;
}

function measure(fn) {
  const started = process.hrtime.bigint();
  const value = fn();
  const elapsed = process.hrtime.bigint() - started;
  return { value, ms: ms(elapsed) };
}

export async function runBenchmark({ locations = 10000, scenes = 25, seed = 20261208 } = {}) {
  const schemaRoot = await loadSchema();
  const schema = compileSchema(schemaRoot);

  const generated = measure(() => generateCatalog({ locations, scenes, seed }));
  const bundle = generated.value;

  const catalogs = bundleFromObject(bundle, { id: bundle.id, name: bundle.name }).catalogs;
  const canonicalBytes = normalizedBytes(bundle);

  const hashRun = measure(() => contentHash(bundle));
  const hashAgain = measure(() => contentHash(bundle));

  const schemaRun = measure(() => {
    let errors = 0;
    for (const catalog of catalogs) errors += schema(catalog.data).errors.length;
    return errors;
  });

  const indexRun = measure(() => indexCatalogs(catalogs));
  const graphBuild = measure(() => RouteGraph.fromIndex(indexRun.value));

  const validationRun = measure(() =>
    validateCatalogBundle(catalogs, schema, { graph: graphBuild.value, index: indexRun.value }),
  );

  const graphFindingsRun = measure(() => graphBuild.value.findings());
  const pathRun = measure(() => {
    const ids = bundle.locations.map((l) => l.id);
    // Two playable, connected nodes: a generated neighborhood and the last building.
    return graphBuild.value.shortestPath(ids[4], ids[ids.length - 1]);
  });

  const memory = process.memoryUsage();

  const result = {
    generatedAt: new Date().toISOString(),
    environment: {
      node: process.version,
      platform: `${process.platform}-${process.arch}`,
      cpus: os.cpus().length,
      cpuModel: os.cpus()[0]?.model?.trim() ?? 'unknown',
      totalMemoryMb: Math.round(os.totalmem() / (1024 * 1024)),
      argv: process.argv.slice(2),
    },
    input: {
      requestedLocations: locations,
      requestedScenes: scenes,
      seed,
      locations: bundle.locations.length,
      scenes: bundle.scenes.length,
      connections: bundle.connections.length,
      worlds: bundle.worlds.length,
      assets: bundle.assets.length,
      canonicalBytes,
      canonicalMb: mb(canonicalBytes),
    },
    timingsMs: {
      generate: generated.ms,
      contentHash: hashRun.ms,
      contentHashRepeat: hashAgain.ms,
      schemaValidation: schemaRun.ms,
      indexCatalogs: indexRun.ms,
      graphBuild: graphBuild.ms,
      fullValidation: validationRun.ms,
      graphFindings: graphFindingsRun.ms,
      shortestPath: pathRun.ms,
    },
    determinism: {
      sameHashTwice: hashRun.value === hashAgain.value,
      contentHash: hashRun.value,
    },
    validation: {
      valid: validationRun.value.valid,
      errors: validationRun.value.counts.errors,
      warnings: validationRun.value.counts.warnings,
      pending: validationRun.value.counts.pending,
      locations: validationRun.value.counts.locations,
      scenes: validationRun.value.counts.scenes,
      connections: validationRun.value.counts.connections,
      graphComponents: validationRun.value.counts.connections
        ? graphBuild.value.stats().components.length
        : 0,
      pathReachable: pathRun.value.reachable,
      pathDistance: pathRun.value.distance,
    },
    memory: {
      rssMb: mb(memory.rss),
      heapUsedMb: mb(memory.heapUsed),
      heapTotalMb: mb(memory.heapTotal),
      externalMb: mb(memory.external),
      arrayBuffersMb: mb(memory.arrayBuffers),
    },
  };
  return result;
}

function renderMarkdown(result) {
  const t = result.timingsMs;
  return `# Benchmark — World Content Registry

Measured by \`node tools/world-content/src/benchmark.mjs\` on the machine that ran it.
No number below is estimated.

## Environment

| Item | Value |
| --- | --- |
| Node.js | ${result.environment.node} |
| Platform | ${result.environment.platform} |
| CPU | ${result.environment.cpuModel} (${result.environment.cpus} logical) |
| Total RAM | ${result.environment.totalMemoryMb} MB |
| Run at | ${result.generatedAt} |

## Input

| Metric | Value |
| --- | ---: |
| Locations | ${result.input.locations} |
| Scenes | ${result.input.scenes} |
| Connections | ${result.input.connections} |
| Canonical size | ${result.input.canonicalMb} MB (${result.input.canonicalBytes} bytes) |

## Timings (single run, wall clock)

| Phase | ms |
| --- | ---: |
| Generate catalog | ${t.generate} |
| Schema validation (all files) | ${t.schemaValidation} |
| Index catalogs | ${t.indexCatalogs} |
| Build route graph | ${t.graphBuild} |
| Full validation (schema + semantics + graph) | ${t.fullValidation} |
| Graph findings | ${t.graphFindings} |
| Shortest path query | ${t.shortestPath} |
| SHA-256 content hash | ${t.contentHash} |
| SHA-256 content hash (repeat) | ${t.contentHashRepeat} |

## Determinism

- Two consecutive hashes equal: **${result.determinism.sameHashTwice}**
- Content SHA-256: \`${result.determinism.contentHash}\`

## Result of the generated catalog

| Item | Value |
| --- | --- |
| Valid | ${result.validation.valid} |
| Errors | ${result.validation.errors} |
| Warnings | ${result.validation.warnings} |
| Pending | ${result.validation.pending} |
| Graph components | ${result.validation.graphComponents} |
| Path reachable | ${result.validation.pathReachable} |
| Path distance (abstract units) | ${result.validation.pathDistance} |

## Memory (after the run, process-wide)

| Metric | MB |
| --- | ---: |
| RSS | ${result.memory.rssMb} |
| Heap used | ${result.memory.heapUsedMb} |
| Heap total | ${result.memory.heapTotalMb} |

Note: these are observations of one process on one machine. They are not a
cross-platform benchmark and should be re-measured where the tool will run.
`;
}

async function main(argv) {
  const args = { locations: 10000, scenes: 25, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--locations') args.locations = Number(argv[++i]);
    else if (argv[i] === '--scenes') args.scenes = Number(argv[++i]);
    else if (argv[i] === '--json') args.json = true;
  }
  const result = await runBenchmark(args);
  await mkdir(REPORTS, { recursive: true });
  await writeFile(path.join(REPORTS, 'benchmark.json'), `${JSON.stringify(result, null, 2)}\n`, 'utf8');
  await writeFile(path.join(REPORTS, 'benchmark.md'), renderMarkdown(result), 'utf8');
  if (args.json) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  else {
    process.stdout.write(renderMarkdown(result));
    process.stdout.write(`\nWrote ${path.relative(process.cwd(), path.join(REPORTS, 'benchmark.json'))} and benchmark.md\n`);
  }
  return result.validation.valid ? 0 : 1;
}

const isDirectRun = (() => {
  if (!process.argv[1]) return false;
  try {
    return path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
})();

if (isDirectRun) {
  main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}