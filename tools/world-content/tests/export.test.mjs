import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { CATALOG_DIR, findingCodes, loadValidated } from './helpers.mjs';
import { exportBundle } from '../src/catalog.mjs';
import { bundleFromObject } from '../src/loader.mjs';
import { loadValidatedCatalog, validateBundleObject } from '../src/pipeline.mjs';

const validated = await loadValidated(CATALOG_DIR);
const { bundle, hash } = validated;

test('export -> re-import keeps the content hash and the validation result', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'nemesis-export-'));
  try {
    const file = path.join(dir, 'camaguey-demo.bundle.json');
    await writeFile(file, `${JSON.stringify(exportBundle(bundle), null, 2)}\n`, 'utf8');

    const reimported = await loadValidatedCatalog(file);
    assert.equal(reimported.hash, hash);
    assert.equal(reimported.bundle.locations.length, bundle.locations.length);
    assert.equal(reimported.bundle.scenes.length, bundle.scenes.length);
    assert.equal(reimported.bundle.connections.length, bundle.connections.length);
    assert.equal(reimported.bundle.assets.length, bundle.assets.length);
    assert.equal(reimported.validation.valid, true);
    assert.equal(reimported.bundle.catalogRole, 'playable');
    assert.equal(reimported.bundle.schemaVersion, 2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a directory catalog and its single-file export hash identically', async () => {
  const asBundle = bundleFromObject(exportBundle(bundle), { id: bundle.id, name: bundle.name });
  const result = await validateBundleObject(asBundle.bundle, { id: bundle.id, name: bundle.name });
  assert.equal(result.hash, hash);
});

test('export includes every collection and nothing is dropped silently', () => {
  const exported = exportBundle(bundle);
  assert.equal(exported.locations.length, bundle.locations.length);
  assert.equal(exported.scenes.length, bundle.scenes.length);
  assert.equal(exported.assets.length, bundle.assets.length);
  assert.equal(exported.connections.length, bundle.connections.length);
  assert.equal(exported.sources.length, bundle.sources.length);
  assert.equal(exported.bundleFormat, 'nemesis.world-bundle/2');
  assert.equal(exported.schemaVersion, 2);
  assert.equal(exported.catalogRole, 'playable');
});

test('export is deterministic: same bytes twice', () => {
  assert.equal(JSON.stringify(exportBundle(bundle)), JSON.stringify(exportBundle(bundle)));
});

test('a version 1 bundle is still readable but reported as legacy', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'nemesis-legacy-'));
  try {
    const file = path.join(dir, 'legacy.bundle.json');
    const legacy = {
      ...exportBundle(bundle),
      schemaVersion: 1,
      bundleFormat: 'nemesis.world-bundle/1',
    };
    await writeFile(file, `${JSON.stringify(legacy, null, 2)}\n`, 'utf8');
    const loaded = await loadValidatedCatalog(file);
    assert.ok(
      findingCodes(loaded.validation.findings, 'pending').includes('SCHEMA_VERSION_LEGACY'),
    );
    assert.equal(loaded.bundle.schemaVersion, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('an exported reference pack keeps its role and provenance', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'nemesis-reference-'));
  try {
    const file = path.join(dir, 'reference.bundle.json');
    const reference = exportBundle({
      ...bundle,
      catalogRole: 'reference',
      dataProvenance: 'official-reference',
    });
    await writeFile(file, `${JSON.stringify(reference, null, 2)}\n`, 'utf8');
    const loaded = await loadValidatedCatalog(file);
    assert.equal(loaded.catalogRole, 'reference');
    assert.equal(loaded.bundle.dataProvenance, 'official-reference');
    assert.equal(loaded.validation.valid, true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a rejected bundle cannot be exported through the validated API', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'nemesis-reject-'));
  try {
    const file = path.join(dir, 'invalid.bundle.json');
    const invalid = exportBundle(bundle);
    invalid.locations = invalid.locations.filter((location) => location.id !== 'demo-mercado');
    await writeFile(file, `${JSON.stringify(invalid, null, 2)}\n`, 'utf8');
    await assert.rejects(
      () => loadValidatedCatalog(file),
      (error) => error.code === 'BLOCKING_ERRORS',
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the exported file is valid JSON with no derived data', async () => {
  const exported = JSON.parse(JSON.stringify(exportBundle(bundle)));
  assert.equal(exported.findings, undefined);
  assert.equal(exported.contentHash, undefined);
  assert.ok(Array.isArray(exported.sources));
});

test('reading the committed catalog twice yields the same bytes', async () => {
  const first = await readFile(path.join(CATALOG_DIR, 'locations.json'), 'utf8');
  const second = await readFile(path.join(CATALOG_DIR, 'locations.json'), 'utf8');
  assert.equal(first, second);
});
