#!/usr/bin/env node
// Genera y verifica los artefactos nacionales de geografía.
//
// Uso:
//   node tools/geography/generate.mjs --write
//   node tools/geography/generate.mjs --check
//   node tools/geography/generate.mjs --report
//
// Requiere el paquete compilado (`npm run build -w @nemesis/geography`), igual
// que el resto de artefactos del registro de contenido.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  allSceneBundles,
  buildAtlas,
  coverageReport,
  nationalManifest,
  verifyNationalManifest,
  auditNationalGeography,
} from '../../packages/geography/dist/index.js';

const root = resolve(import.meta.dirname, '../..');
const dataRoot = resolve(root, 'packages/geography/data');
const scenesRoot = resolve(dataRoot, 'scenes');

function pretty(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function summary(report) {
  return {
    ok: report.ok,
    total: report.total,
    validated: report.validated,
    failed: report.failed,
    totals: report.totals,
    checksums: report.checksums,
    provinces: report.provinces,
    failures: report.failures.map((failure) => ({
      municipalityCode: failure.municipalityCode,
      errors: failure.findings.filter((finding) => finding.severity === 'error'),
    })),
  };
}

async function buildArtifacts() {
  const manifest = nationalManifest();
  const problems = verifyNationalManifest(manifest);
  if (problems.length > 0) {
    throw new Error(`manifiesto nacional inválido: ${problems.join('; ')}`);
  }
  const audit = auditNationalGeography();
  if (!audit.ok) {
    throw new Error(`auditoría nacional fallida: ${audit.problems.slice(0, 10).join('; ')}`);
  }
  const atlas = buildAtlas(manifest);
  const report = coverageReport();
  if (!report.ok) {
    throw new Error(`cobertura inválida: ${report.failed} municipios con errores`);
  }
  const bundles = allSceneBundles();
  return {
    manifest,
    atlas,
    report: summary(report),
    audit: {
      ok: audit.ok,
      checks: audit.checks,
      routeEvidence: audit.routeEvidence,
    },
    bundles,
    files: new Map([
      ['national-manifest.json', pretty(manifest)],
      ['atlas.json', pretty(atlas)],
      ['coverage-report.json', pretty({ ...summary(report), audit: audit.routeEvidence })],
      ...bundles.map((bundle) => [`scenes/${bundle.provinceCode}.json`, JSON.stringify(bundle)]),
    ]),
  };
}

const artifacts = await buildArtifacts();

if (process.argv.includes('--write')) {
  await mkdir(scenesRoot, { recursive: true });
  for (const [path, content] of artifacts.files) {
    await writeFile(resolve(dataRoot, path), content, 'utf8');
  }
  console.log(
    `geografía nacional escrita: ${artifacts.manifest.municipalities.length} municipios, ` +
      `${artifacts.bundles.length} paquetes provinciales, manifiesto ${artifacts.manifest.manifestHash.slice(0, 16)}`,
  );
} else if (process.argv.includes('--check')) {
  const drifted = [];
  for (const [path, content] of artifacts.files) {
    const current = await readFile(resolve(dataRoot, path), 'utf8').catch(() => null);
    if (current !== content) drifted.push(path);
  }
  if (drifted.length > 0) {
    console.error(`artefactos geográficos desactualizados: ${drifted.join(', ')}`);
    process.exit(1);
  }
  console.log(
    `geografía nacional sin deriva: ${artifacts.manifest.municipalities.length} municipios, ` +
      `manifiesto ${artifacts.manifest.manifestHash.slice(0, 16)}, atlas verificado`,
  );
} else {
  console.log(JSON.stringify(artifacts.report, null, 2));
}
