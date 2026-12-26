#!/usr/bin/env node
// Mediciones reproducibles de generación, validación y exportación.
// Uso: node tools/geography/bench.mjs [--out artifacts/geography-bench.json]
// Requiere `npm run build -w @nemesis/geography`.

import { mkdir, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import {
  allMunicipalityPackages,
  allSceneBundles,
  coverageReport,
  nationalManifest,
  partitionSettlement,
  SceneStreamManager,
  generateSettlement,
  sha256Hex,
} from '../../packages/geography/dist/index.js';

const root = resolve(import.meta.dirname, '../..');
const outIndex = process.argv.indexOf('--out');
const outPath = resolve(
  root,
  outIndex === -1 ? 'artifacts/geography-bench.json' : process.argv[outIndex + 1],
);

function measure(label, fn) {
  const start = performance.now();
  const value = fn();
  return { label, ms: Number((performance.now() - start).toFixed(2)), value };
}

function heapMb() {
  return Number((process.memoryUsage().heapUsed / 1024 / 1024).toFixed(2));
}

const beforeHeap = heapMb();
const generation = measure(
  'paquetes de los 168 municipios',
  () => allMunicipalityPackages().length,
);
const manifest = measure('manifiesto nacional', () => nationalManifest());
const validation = measure('validación de los 168 municipios', () => coverageReport());
const bundles = measure('16 paquetes provinciales de escena', () =>
  allSceneBundles().reduce((sum, bundle) => sum + bundle.scenes.length, 0),
);
const afterHeap = heapMb();

const sample = generateSettlement('cu-la-habana-plaza-de-la-revolucion');
const partition = partitionSettlement(sample, 420);
const loader = {
  async load(sectorId) {
    const match = /#(\d+)-(\d+)$/.exec(sectorId);
    const [, column, row] = match;
    return {
      sectorId,
      sceneId: partition.sceneId,
      contentVersion: 'bench',
      contentHash: sha256Hex(sectorId),
      data: { column: Number(column), row: Number(row) },
    };
  },
};
const stream = new SceneStreamManager({ loader, partition, cacheSize: 12 });
stream.focusSector(sample.spawn);
const streamingStart = performance.now();
const streamingState = await stream.refresh();
const streamingMs = Number((performance.now() - streamingStart).toFixed(2));
const cacheStart = performance.now();
const cacheState = await stream.refresh();
const cacheMs = Number((performance.now() - cacheStart).toFixed(2));
stream.dispose();

const dataSizes = {};
for (const path of [
  'packages/geography/data/national-manifest.json',
  'packages/geography/data/atlas.json',
]) {
  dataSizes[path] = (await stat(resolve(root, path))).size;
}

const report = {
  generatedAt: new Date().toISOString(),
  node: process.version,
  platform: `${process.platform}/${process.arch}`,
  hardware: 'entorno del agente; no es una certificación física de móviles',
  heapMb: {
    before: beforeHeap,
    after: afterHeap,
    delta: Number((afterHeap - beforeHeap).toFixed(2)),
  },
  measurements: {
    manifestMs: manifest.ms,
    generate168Ms: generation.ms,
    validate168Ms: validation.ms,
    sceneBundlesMs: bundles.ms,
    streamColdMs: streamingMs,
    streamCacheMs: cacheMs,
  },
  counts: {
    municipalities: generation.value,
    validated: validation.value.validated,
    scenes: bundles.value,
    sectorsLoaded: streamingState.loadedSectorIds.length,
    sectorsCacheHits: cacheState.cacheHits,
  },
  dataBytes: dataSizes,
  note: 'Tiempos en Chromium/Node del entorno; pendientes de medición en hardware físico modesto.',
};

await mkdir(dirname(outPath), { recursive: true });
await writeFile(outPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
console.log(JSON.stringify(report, null, 2));
