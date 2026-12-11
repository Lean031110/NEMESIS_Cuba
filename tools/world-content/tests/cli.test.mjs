import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { CATALOG_DIR, CLI, FIXTURES_DIR, REFERENCE_CATALOG, runCli } from './helpers.mjs';
import { loadValidatedCatalog } from '../src/pipeline.mjs';

const casePath = (name) => path.join(FIXTURES_DIR, 'cases', `${name}.json`);

test('validate exits 0 on the demo catalog', () => {
  const result = runCli(['validate']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /VALID/);
  assert.match(result.stdout, /SHA-256 \(content\)/);
  assert.match(result.stdout, /Schema version: 2/);
});

test('validate --json emits machine-readable counts', () => {
  const result = runCli(['validate', '--json']);
  assert.equal(result.status, 0);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.catalog, 'camaguey-demo');
  assert.equal(payload.schemaVersion, 2);
  assert.equal(payload.catalogRole, 'playable');
  assert.equal(payload.counts.errors, 0);
  assert.match(payload.contentHash, /^[0-9a-f]{64}$/);
});

test('validate writes a deterministic report file', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'nemesis-report-'));
  try {
    const file = path.join(dir, 'report.md');
    const result = runCli(['validate', '--report', file]);
    assert.equal(result.status, 0, result.stderr);
    const report = await readFile(file, 'utf8');
    assert.match(report, /World Content — validation report/);
    assert.match(report, /VALID/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('validate exits 1 with blocking errors and still explains them', () => {
  const result = runCli(['validate', casePath('missing-parent'), '--json']);
  assert.equal(result.status, 1);
  const payload = JSON.parse(result.stdout);
  assert.ok(
    payload.findings.some(
      (finding) => finding.code === 'MISSING_PARENT' && finding.severity === 'error',
    ),
  );
});

test('validate --strict turns warnings into a failure', () => {
  assert.equal(
    runCli(['validate', casePath('official-reference-in-playable-catalog'), '--strict']).status,
    1,
  );
  assert.equal(runCli(['validate', casePath('official-reference-in-playable-catalog')]).status, 0);
});

test('list filters by type and supports --json', () => {
  const text = runCli(['list', '--type', 'building']);
  assert.equal(text.status, 0, text.stderr);
  assert.match(text.stdout, /demo-casa-familia/);
  assert.doesNotMatch(text.stdout, /demo-bodega/);

  const json = runCli(['list', '--type', 'business', '--json']);
  const entries = JSON.parse(json.stdout);
  assert.ok(entries.every((location) => location.type === 'business'));
  assert.ok(entries.some((location) => location.id === 'demo-panaderia'));
});

test('list refuses an invalid catalog instead of serving it', () => {
  const result = runCli(['list', casePath('missing-parent')]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /refusing to load/);
});

test('inspect prints the hierarchy and metadata; unknown ids exit 2', () => {
  const result = runCli(['inspect', 'demo-casa-familia']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Reparto Los Almendros/);
  assert.match(result.stdout, /Territory path/);
  assert.match(result.stdout, /Departures:/);
  assert.match(result.stdout, /Arrivals from:/);

  const missing = runCli(['inspect', 'nope']);
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /no location/i);
});

test('graph prints directed departures and answers a path query', () => {
  const plain = runCli(['graph']);
  assert.equal(plain.status, 0, plain.stderr);
  assert.match(plain.stdout, /Departures/);
  assert.match(plain.stdout, /Walkable components/);

  const query = runCli(['graph', '--path', 'demo-casa-familia', 'demo-plaza', '--json']);
  assert.equal(query.status, 0);
  assert.equal(JSON.parse(query.stdout).reachable, true);

  const backwards = runCli(['graph', '--path', 'demo-plaza', 'demo-casa-familia', '--json']);
  assert.equal(backwards.status, 0, 'the demo routes are bidirectional');
});

test('graph reports a non-directed path as unreachable with exit 1', () => {
  const result = runCli([
    'graph',
    casePath('valid-minimal'),
    '--path',
    'not-a-node',
    'fx-house',
    '--json',
  ]);
  assert.equal(result.status, 1);
  assert.equal(JSON.parse(result.stdout).reason, 'unknown-node');
});

test('hash prints a stable 64-character digest', () => {
  const first = runCli(['hash']);
  const second = runCli(['hash']);
  assert.equal(first.status, 0);
  assert.match(first.stdout.trim(), /^[0-9a-f]{64} {2}camaguey-demo$/);
  assert.equal(first.stdout, second.stdout);
});

test('export-summary reports counts as JSON', () => {
  const result = runCli(['export-summary']);
  assert.equal(result.status, 0, result.stderr);
  const summary = JSON.parse(result.stdout);
  assert.equal(summary.counts.locations, 23);
  assert.equal(summary.counts.scenes, 3);
  assert.equal(summary.dataProvenance, 'synthetic');
  assert.equal(summary.catalogRole, 'playable');
  assert.equal(summary.schemaVersion, 2);
});

test('export writes a bundle that reloads to the same hash', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'nemesis-cli-'));
  try {
    const file = path.join(dir, 'export.bundle.json');
    const result = runCli(['export', '--out', file]);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(existsSync(file));
    const reimported = await loadValidatedCatalog(file);
    const original = await loadValidatedCatalog(CATALOG_DIR);
    assert.equal(reimported.hash, original.hash);
    const raw = JSON.parse(await readFile(file, 'utf8'));
    assert.equal(raw.bundleFormat, 'nemesis.world-bundle/2');
    assert.equal(raw.schemaVersion, 2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('export refuses to write an invalid catalog', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'nemesis-cli-bad-'));
  try {
    const file = path.join(dir, 'bad.bundle.json');
    const result = runCli(['export', casePath('missing-parent'), '--out', file]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /refusing to load/);
    assert.equal(existsSync(file), false, 'nothing may be written for an invalid catalog');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the reference pack validates from the CLI', () => {
  const result = runCli(['export-summary', REFERENCE_CATALOG]);
  assert.equal(result.status, 0, result.stderr);
  const summary = JSON.parse(result.stdout);
  assert.equal(summary.catalogRole, 'reference');
  assert.equal(summary.dataProvenance, 'official-reference');
  assert.equal(summary.counts.locationsByType.province, 15);
  assert.equal(summary.counts.locationsByType['special-municipality'], 1);
  assert.equal(summary.counts.locationsByType.municipality, 167);
});

test('a missing catalog exits 3 and an unknown command exits 2', () => {
  assert.equal(runCli(['validate', path.join(tmpdir(), 'does-not-exist-nemesis')]).status, 3);
  assert.equal(runCli(['frobnicate']).status, 2);
  assert.equal(runCli(['--help']).status, 0);
  assert.equal(runCli([]).status, 2);
});

test('the CLI entry point and the package live in the expected paths', () => {
  assert.ok(existsSync(CLI));
  assert.ok(existsSync(path.join(FIXTURES_DIR, 'cases', 'valid-minimal.json')));
});
