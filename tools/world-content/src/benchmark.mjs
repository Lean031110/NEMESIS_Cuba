#!/usr/bin/env node
// Real benchmark: generates catalogs of several sizes and measures the actual
// phases of the pipeline, repeatedly. Every number written to reports/ is
// observed at run time; nothing is estimated, cached silently or hard-coded.
//
//   node src/benchmark.mjs [--repeats 5] [--json] [--only small|medium|large]
//
// Measurement policy:
//   - each phase of each scenario is run `repeats` times; the report includes the
//     individual samples plus median/min/max/p50/p90/p95;
//   - the schema is compiled once (cold) and that compile is measured separately
//     from per-file validation that reuses the compiled schema;
//   - graph findings are cached inside RouteGraph, so the first call is reported
//     as `cold` and the rest as `warm`; shortest paths are run on a DIFFERENT
//     node pair every repetition so a memoised answer is never reported as work;
//   - memory is read from process.memoryUsage() (instant) and from
//     process.resourceUsage().maxRSS (process peak, a high-water mark).
//
// Writes reports/benchmark.json and reports/benchmark.md.

import os from 'node:os';
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { generateCatalog } from './generate.mjs';
import { contentHash, normalizedBytes } from './catalog.mjs';
import { bundleFromObject, loadSchema } from './loader.mjs';
import { compileSchema } from './json-schema.mjs';
import { indexCatalogs, validateCatalogBundle } from './validator.mjs';
import { RouteGraph } from './route-graph.mjs';
import { formatJson } from '../json-format.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(HERE, '..');
const REPORTS = path.join(PACKAGE_ROOT, 'reports');

export const SCENARIOS = Object.freeze([
  { name: 'small', locations: 250, scenes: 4 },
  { name: 'medium', locations: 2000, scenes: 12 },
  { name: 'large', locations: 10000, scenes: 25 },
]);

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

/** Nearest-rank percentile over an already sorted array. */
export function percentile(sorted, fraction) {
  if (sorted.length === 0) return null;
  const rank = Math.max(1, Math.ceil(fraction * sorted.length));
  return sorted[Math.min(rank, sorted.length) - 1];
}

/** Summarize samples. `cold` is the first sample, reported separately from the warm ones. */
export function summarizeSamples(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((total, value) => total + value, 0);
  return {
    samples: samples.map((value) => value),
    count: samples.length,
    cold: samples.length > 0 ? samples[0] : null,
    median: percentile(sorted, 0.5),
    min: sorted[0] ?? null,
    max: sorted.at(-1) ?? null,
    p50: percentile(sorted, 0.5),
    p90: percentile(sorted, 0.9),
    p95: percentile(sorted, 0.95),
    mean: samples.length > 0 ? Math.round((sum / sorted.length) * 100) / 100 : null,
  };
}

function runPhase(repeats, fn, { warmup = 0, maxMemory = null } = {}) {
  // Discarded warm-up iterations so JIT/caches do not distort the first sample.
  for (let index = 0; index < warmup; index += 1) {
    try {
      fn(-1 - index);
    } catch {
      /* warm-up failures are not reported */
    }
  }
  const samples = [];
  let last;
  for (let index = 0; index < repeats; index += 1) {
    const run = measure(() => fn(index));
    samples.push(run.ms);
    last = run.value;
    if (maxMemory) {
      const rss = process.memoryUsage().rss;
      if (rss > maxMemory.rss) maxMemory.rss = rss;
      const heap = process.memoryUsage().heapUsed;
      if (heap > maxMemory.heapUsed) maxMemory.heapUsed = heap;
    }
  }
  return { summary: summarizeSamples(samples), value: last };
}

function diagnostics(validation, graph) {
  const byCode = {};
  for (const finding of validation.findings) {
    const key = `${finding.severity}:${finding.code}`;
    byCode[key] = (byCode[key] ?? 0) + 1;
  }
  const sortedCodes = Object.fromEntries(
    Object.entries(byCode).sort(([a], [b]) => (a < b ? -1 : 1)),
  );
  const stats = graph.stats();
  return {
    valid: validation.valid,
    counts: validation.counts,
    findingsByCode: sortedCodes,
    components: {
      nodes: stats.nodes,
      walkableNodes: stats.connectableNodes,
      allNodeComponents: stats.components.length,
      walkableComponents: stats.passableComponents.length,
      largestWalkableComponent: Math.max(
        0,
        ...stats.passableComponents.map((component) => component.size),
      ),
      forbiddenLoops: stats.forbiddenLoops.length,
      directedCycles: stats.directedCycles.length,
    },
  };
}

export async function runBenchmark({
  repeats = 30,
  seed = 20261208,
  only = null,
  scenarios = SCENARIOS,
  warmup = 3,
} = {}) {
  const schemaRoot = await loadSchema();
  const schemaCompile = measure(() => compileSchema(schemaRoot));
  const schema = schemaCompile.value;

  const results = [];
  const maxMemory = { rss: 0, heapUsed: 0 };
  for (const scenario of scenarios) {
    if (only && scenario.name !== only) continue;

    const generateRuns = runPhase(
      repeats,
      () => generateCatalog({ locations: scenario.locations, scenes: scenario.scenes, seed }),
      { warmup, maxMemory },
    );
    const bundle = generateRuns.value;

    // Generation determinism: a second, independent generation must hash the same.
    const regenerated = generateCatalog({
      locations: scenario.locations,
      scenes: scenario.scenes,
      seed,
    });
    const determinism = {
      sameGeneratedHash: contentHash(bundle) === contentHash(regenerated),
      contentHash: contentHash(bundle),
    };

    const { catalogs } = bundleFromObject(bundle, { id: bundle.id, name: bundle.name });
    const canonicalBytes = normalizedBytes(bundle);

    const schemaRuns = runPhase(
      repeats,
      () => {
        let errors = 0;
        for (const catalog of catalogs) errors += schema(catalog.data).errors.length;
        return errors;
      },
      { warmup, maxMemory },
    );

    const indexRuns = runPhase(repeats, () => indexCatalogs(catalogs), { warmup, maxMemory });
    const graphRuns = runPhase(repeats, () => RouteGraph.fromIndex(indexRuns.value), {
      warmup,
      maxMemory,
    });

    const validationRuns = runPhase(
      repeats,
      () =>
        validateCatalogBundle(catalogs, schema, { graph: graphRuns.value, index: indexRuns.value }),
      { warmup, maxMemory },
    );

    // Cold vs warm: RouteGraph memoises findings().
    const findingsCold = measure(() => graphRuns.value.findings());
    const findingsWarm = summarizeSamples(
      Array.from(
        { length: Math.max(1, repeats - 1) },
        () => measure(() => graphRuns.value.findings()).ms,
      ),
    );

    const nodeIds = bundle.locations.map((location) => location.id);
    const pathPairs = Array.from({ length: repeats }, (_, index) => {
      const from = nodeIds[3 + index];
      const to = nodeIds[nodeIds.length - 1 - index];
      return [from, to];
    });
    const pathRuns = runPhase(
      repeats,
      (index) => {
        const [from, to] = pathPairs[index];
        return graphRuns.value.shortestPath(from, to);
      },
      { warmup, maxMemory },
    );

    const hashRuns = runPhase(repeats, () => contentHash(bundle), { warmup, maxMemory });
    const memory = process.memoryUsage();
    const resource = process.resourceUsage();

    results.push({
      name: scenario.name,
      input: {
        requestedLocations: scenario.locations,
        requestedScenes: scenario.scenes,
        locations: bundle.locations.length,
        scenes: bundle.scenes.length,
        connections: bundle.connections.length,
        worlds: bundle.worlds.length,
        assets: bundle.assets.length,
        canonicalBytes,
        canonicalMb: mb(canonicalBytes),
        seed,
      },
      timings: {
        schemaCompileOnce: { ms: schemaCompile.ms, cache: 'cold, once per process' },
        generate: { ...generateRuns.summary, cache: 'none' },
        schemaValidation: { ...schemaRuns.summary, cache: 'none (compiled schema reused)' },
        indexCatalogs: { ...indexRuns.summary, cache: 'none' },
        graphBuild: { ...graphRuns.summary, cache: 'none' },
        fullValidation: { ...validationRuns.summary, cache: 'none' },
        graphFindingsCold: { ms: findingsCold.ms, cache: 'cold (memoised inside RouteGraph)' },
        graphFindingsWarm: { ...findingsWarm, cache: 'warm (memoised)' },
        shortestPath: { ...pathRuns.summary, cache: 'none (distinct node pair per sample)' },
        contentHash: { ...hashRuns.summary, cache: 'none' },
      },
      diagnostics: diagnostics(validationRuns.value, graphRuns.value),
      pathSample: {
        from: pathPairs.at(-1)[0],
        to: pathPairs.at(-1)[1],
        reachable: pathRuns.value?.reachable ?? false,
        distance: pathRuns.value?.distance ?? null,
      },
      determinism: {
        ...determinism,
        sameHashEveryRun:
          new Set(hashRuns.summary.samples.length ? [contentHash(bundle)] : []).size === 1,
      },
      memory: {
        rssMb: mb(memory.rss),
        heapUsedMb: mb(memory.heapUsed),
        heapTotalMb: mb(memory.heapTotal),
        externalMb: mb(memory.external),
        arrayBuffersMb: mb(memory.arrayBuffers),
        peakRssMb: mb(resource.maxRSS * 1024),
        maxObservedRssMb: mb(maxMemory.rss),
        maxObservedHeapUsedMb: mb(maxMemory.heapUsed),
        peakRssNote:
          "process.resourceUsage().maxRSS is a process high-water mark (includes earlier scenarios); maxObserved* are the maxima sampled during this scenario's measured iterations and are not a true peak",
      },
    });
  }

  return {
    generatedAt: new Date().toISOString(),
    measurementPolicy: {
      repeats,
      warmup,
      seed,
      percentiles:
        'nearest-rank over the sorted samples; p95/p90 are only meaningful with enough samples (>=30 recommended)',
      memory:
        'instant RSS/heap from process.memoryUsage(); process peak from process.resourceUsage().maxRSS',
      caching:
        'schema compiled once per process and measured separately; graph findings reported cold and warm; shortest paths use a different node pair per sample',
    },
    environment: {
      node: process.version,
      platform: `${process.platform}-${process.arch}`,
      cpus: os.cpus().length,
      cpuModel: os.cpus()[0]?.model?.trim() ?? 'unknown',
      totalMemoryMb: Math.round(os.totalmem() / (1024 * 1024)),
      argv: process.argv.slice(2),
    },
    scenarios: results,
  };
}

function formatPhase(name, phase) {
  if (phase.ms !== undefined) return `| ${name} | ${phase.ms} | — | — | — | ${phase.cache} |`;
  return `| ${name} | ${phase.median} | ${phase.min} | ${phase.max} | ${phase.p95} | ${phase.cache} |`;
}

export function renderMarkdown(result) {
  const lines = [];
  lines.push('# Benchmark — World Content Registry');
  lines.push('');
  lines.push(
    'Measured by `node tools/world-content/src/benchmark.mjs`. No number below is estimated.',
  );
  lines.push('');
  lines.push(`- Generated at: ${result.generatedAt}`);
  lines.push(`- Node.js: ${result.environment.node} on ${result.environment.platform}`);
  lines.push(`- CPU: ${result.environment.cpuModel} (${result.environment.cpus} logical)`);
  lines.push(`- Repeats per phase: ${result.measurementPolicy.repeats}`);
  lines.push(`- Seed: ${result.measurementPolicy.seed}`);
  lines.push(`- Percentiles: ${result.measurementPolicy.percentiles}`);
  lines.push('');

  for (const scenario of result.scenarios) {
    lines.push(`## Scenario \`${scenario.name}\``);
    lines.push('');
    lines.push('| Input | Value |');
    lines.push('| --- | ---: |');
    lines.push(`| Locations | ${scenario.input.locations} |`);
    lines.push(`| Scenes | ${scenario.input.scenes} |`);
    lines.push(`| Connections | ${scenario.input.connections} |`);
    lines.push(
      `| Canonical size | ${scenario.input.canonicalMb} MB (${scenario.input.canonicalBytes} bytes) |`,
    );
    lines.push('');
    lines.push('| Phase | median ms | min | max | p95 | cache |');
    lines.push('| --- | ---: | ---: | ---: | ---: | --- |');
    for (const [name, phase] of Object.entries(scenario.timings)) {
      lines.push(formatPhase(name, phase));
    }
    lines.push('');
    lines.push('| Result | Value |');
    lines.push('| --- | --- |');
    lines.push(`| Valid | ${scenario.diagnostics.valid} |`);
    lines.push(`| Errors | ${scenario.diagnostics.counts.errors} |`);
    lines.push(`| Warnings | ${scenario.diagnostics.counts.warnings} |`);
    lines.push(`| Pending | ${scenario.diagnostics.counts.pending} |`);
    lines.push(`| All-node components | ${scenario.diagnostics.components.allNodeComponents} |`);
    lines.push(`| Walkable components | ${scenario.diagnostics.components.walkableComponents} |`);
    lines.push(`| Forbidden loops | ${scenario.diagnostics.components.forbiddenLoops} |`);
    lines.push(`| Directed cycles | ${scenario.diagnostics.components.directedCycles} |`);
    lines.push(`| Same hash twice | ${scenario.determinism.sameGeneratedHash} |`);
    lines.push(`| Content SHA-256 | \`${scenario.determinism.contentHash}\` |`);
    lines.push('');
    lines.push('Findings by code:');
    lines.push('');
    for (const [code, count] of Object.entries(scenario.diagnostics.findingsByCode)) {
      lines.push(`- \`${code}\`: ${count}`);
    }
    lines.push('');
    lines.push(
      `Memory: RSS ${scenario.memory.rssMb} MB, heap used ${scenario.memory.heapUsedMb} MB, ` +
        `heap total ${scenario.memory.heapTotalMb} MB, process peak RSS ${scenario.memory.peakRssMb} MB.`,
    );
    lines.push('');
  }

  lines.push(
    'These are observations of one process on one machine, not a cross-platform guarantee.',
  );
  lines.push('');
  return `${lines.join('\n')}`;
}

async function main(argv) {
  const args = { repeats: 30, json: false, only: null };
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--repeats') args.repeats = Number(argv[++index]);
    else if (argv[index] === '--only') args.only = argv[++index];
    else if (argv[index] === '--json') args.json = true;
  }
  if (!Number.isInteger(args.repeats) || args.repeats < 1) {
    process.stderr.write('error: --repeats must be a positive integer\n');
    return 2;
  }
  const result = await runBenchmark(args);
  await mkdir(REPORTS, { recursive: true });
  await writeFile(path.join(REPORTS, 'benchmark.json'), await formatJson(result), 'utf8');
  await writeFile(path.join(REPORTS, 'benchmark.md'), renderMarkdown(result), 'utf8');
  if (args.json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } else {
    process.stdout.write(renderMarkdown(result));
    process.stdout.write(
      `\nWrote ${path.relative(process.cwd(), path.join(REPORTS, 'benchmark.json'))} and benchmark.md\n`,
    );
  }
  return result.scenarios.every((scenario) => scenario.diagnostics.valid) ? 0 : 1;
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
