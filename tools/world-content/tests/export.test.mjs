import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { CATALOG_DIR, loadValidated } from './helpers.mjs';
import { exportBundle } from '../src/catalog.mjs';
import { loadCatalog } from '../src/loader.mjs';
import { buildValidation } from '../src/pipeline.mjs';

const { loaded, hash } = await loadValidated(CATALOG_DIR);

test('export stays loaded-equivalent: same content hash after re-import', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'nemesis-export-'));
  try {
    const file = path.join(dir, 'camaguey-demo.bundle.json');
    await writeFile(file, `${JSON.stringify(exportBundle(loaded.bundle), null, 2)}\n`, 'utf8');

    const reimported = await loadCatalog(file);
    const result = await buildValidation(reimported);

    assert.equal(result.hash, hash);
    assert.equal(reimported.bundle.locations.length, loaded.bundle.locations.length);
    assert.equal(reimported.bundle.scenes.length, loaded.bundle.scenes.length);
    assert.equal(reimported.bundle.connections.length, loaded.bundle.connections.length);
    assert.equal(reimported.bundle.assets.length, loaded.bundle.assets.length);
    assert.equal(result.validation.valid, true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a single-file bundle and the directory catalog hash identically', async () => {
  const { bundleFromObject } = await import('../src/loader.mjs');
  const asBundle = bundleFromObject(exportBundle(loaded.bundle), { id: loaded.bundle.id, name: loaded.bundle.name });
  const result = await buildValidation(asBundle);
  assert.equal(result.hash, hash);
});

test('export includes every collection and excludes nothing silently', () => {
  const exported = exportBundle(loaded.bundle);
  assert.equal(exported.locations.length, loaded.bundle.locations.length);
  assert.equal(exported.scenes.length, loaded.bundle.scenes.length);
  assert.equal(exported.assets.length, loaded.bundle.assets.length);
  assert.equal(exported.connections.length, loaded.bundle.connections.length);
  assert.equal(exported.sources.length, loaded.bundle.sources.length);
  assert.equal(exported.bundleFormat, 'nemesis.world-bundle/1');
});

test('export is deterministic: same bytes twice', () => {
  assert.equal(JSON.stringify(exportBundle(loaded.bundle)), JSON.stringify(exportBundle(loaded.bundle)));
});
