import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { CATALOG_DIR, fixturePath, runCli } from './helpers.mjs';
import { loadCatalog } from '../src/loader.mjs';
import { buildValidation } from '../src/pipeline.mjs';

test('validate exits 0 on the demo catalog', () => {
  const result = runCli(['validate']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /VALID/);
  assert.match(result.stdout, /SHA-256 \(content\)/);
});

test('validate --json emits machine-readable counts', () => {
  const result = runCli(['validate', '--json']);
  assert.equal(result.status, 0);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.catalog, 'camaguey-demo');
  assert.equal(payload.counts.errors, 0);
  assert.match(payload.contentHash, /^[0-9a-f]{64}$/);
});

test('validate exits 1 with blocking errors and still explains them', () => {
  const result = runCli(['validate', fixturePath('missing-parent'), '--json']);
  assert.equal(result.status, 1);
  const payload = JSON.parse(result.stdout);
  assert.ok(payload.findings.some((f) => f.code === 'MISSING_PARENT' && f.severity === 'error'));
});

test('validate --strict turns warnings into a failure', () => {
  const result = runCli(['validate', fixturePath('official-reference-in-playable-catalog'), '--strict']);
  assert.equal(result.status, 1);
});

test('list filters by type and supports --json', () => {
  const text = runCli(['list', '--type', 'building']);
  assert.equal(text.status, 0);
  assert.match(text.stdout, /demo-casa-familia/);
  assert.doesNotMatch(text.stdout, /demo-bodega/);

  const json = runCli(['list', '--type', 'business', '--json']);
  const entries = JSON.parse(json.stdout);
  assert.ok(entries.every((l) => l.type === 'business'));
  assert.ok(entries.some((l) => l.id === 'demo-panaderia'));
});

test('inspect prints the hierarchy and metadata; unknown ids exit 2', () => {
  const result = runCli(['inspect', 'demo-casa-familia']);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /Reparto Los Almendros/);
  assert.match(result.stdout, /Territory path/);

  const missing = runCli(['inspect', 'nope']);
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /UNKNOWN|no location/i);
});

test('graph prints adjacency and can answer a path query', () => {
  const plain = runCli(['graph']);
  assert.equal(plain.status, 0);
  assert.match(plain.stdout, /Adjacency/);

  const query = runCli(['graph', '--path', 'demo-casa-familia', 'demo-plaza', '--json']);
  assert.equal(query.status, 0);
  assert.equal(JSON.parse(query.stdout).reachable, true);
});

test('hash prints a stable 64-character digest', () => {
  const first = runCli(['hash']);
  const second = runCli(['hash']);
  assert.equal(first.status, 0);
  assert.match(first.stdout.trim(), /^[0-9a-f]{64}  camaguey-demo$/);
  assert.equal(first.stdout, second.stdout);
});

test('export-summary reports counts as JSON', () => {
  const result = runCli(['export-summary']);
  assert.equal(result.status, 0);
  const summary = JSON.parse(result.stdout);
  assert.equal(summary.counts.locations, 23);
  assert.equal(summary.counts.scenes, 3);
  assert.equal(summary.dataProvenance, 'synthetic');
});

test('export writes a bundle that reloads to the same hash', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'nemesis-cli-'));
  try {
    const file = path.join(dir, 'export.bundle.json');
    const result = runCli(['export', '--out', file]);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(existsSync(file));
    const exported = await loadCatalog(file);
    const validated = await buildValidation(exported);
    const original = await buildValidation(await loadCatalog(CATALOG_DIR));
    assert.equal(validated.hash, original.hash);
    const raw = JSON.parse(await readFile(file, 'utf8'));
    assert.equal(raw.bundleFormat, 'nemesis.world-bundle/1');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('export refuses to write an invalid catalog', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'nemesis-cli-bad-'));
  try {
    const file = path.join(dir, 'bad.bundle.json');
    const result = runCli(['export', fixturePath('missing-parent'), '--out', file]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /refusing to export/i);
    assert.equal(existsSync(file), false, 'nothing may be written for an invalid catalog');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a missing catalog exits 3 and an unknown command exits 2', () => {
  assert.equal(runCli(['validate', path.join(tmpdir(), 'does-not-exist-nemesis')]).status, 3);
  assert.equal(runCli(['frobnicate']).status, 2);
  assert.equal(runCli(['--help']).status, 0);
});
