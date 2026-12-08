import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalize, hashCatalogFiles, CanonicalError } from '../src/canonical.mjs';
import { contentHash, exportBundle, normalizeBundle } from '../src/catalog.mjs';
import { CATALOG_DIR, loadValidated } from './helpers.mjs';

test('canonical JSON sorts keys and drops whitespace', () => {
  assert.equal(canonicalize({ b: 1, a: 2 }), '{"a":2,"b":1}');
  assert.equal(canonicalize({ z: { y: [1, 2], x: null } }), '{"z":{"x":null,"y":[1,2]}}');
});

test('canonical JSON preserves array order', () => {
  assert.equal(canonicalize([3, 1, 2]), '[3,1,2]');
});

test('canonical JSON normalizes negative zero', () => {
  assert.equal(canonicalize(-0), '0');
});

test('canonical JSON rejects values that cannot round-trip', () => {
  assert.throws(() => canonicalize({ a: Number.NaN }), CanonicalError);
  assert.throws(() => canonicalize({ a: Number.POSITIVE_INFINITY }), CanonicalError);
  assert.throws(() => canonicalize({ a: undefined }), CanonicalError);
  const circular = {};
  circular.self = circular;
  assert.throws(() => canonicalize(circular), CanonicalError);
});

test('bundle hash depends on file path, not only on content', () => {
  const a = hashCatalogFiles([{ path: 'a.json', data: { x: 1 } }]);
  const b = hashCatalogFiles([{ path: 'b.json', data: { x: 1 } }]);
  assert.notEqual(a, b);
  assert.equal(a.length, 64);
});

test('bundle hash is stable regardless of file order', () => {
  const files = [
    { path: 'one.json', data: { value: 1 } },
    { path: 'two.json', data: { value: 2 } },
  ];
  assert.equal(hashCatalogFiles(files), hashCatalogFiles([...files].reverse()));
});

test('demo catalog content hash is deterministic across loads', async () => {
  const first = await loadValidated(CATALOG_DIR);
  const second = await loadValidated(CATALOG_DIR);
  assert.equal(first.hash, second.hash);
  assert.match(first.hash, /^[0-9a-f]{64}$/);
});

test('content hash ignores record order but tracks content changes', async () => {
  const { loaded } = await loadValidated(CATALOG_DIR);
  const shuffled = {
    ...exportBundle(loaded.bundle),
    locations: [...exportBundle(loaded.bundle).locations].reverse(),
    connections: [...exportBundle(loaded.bundle).connections].reverse(),
  };
  assert.equal(contentHash(shuffled), contentHash(exportBundle(loaded.bundle)));

  const changed = exportBundle(loaded.bundle);
  changed.locations = changed.locations.map((location) =>
    location.id === 'demo-bodega' ? { ...location, name: 'Bodega renombrada' } : location,
  );
  assert.notEqual(contentHash(changed), contentHash(exportBundle(loaded.bundle)));
});

test('normalize keeps ids sorted', async () => {
  const { loaded } = await loadValidated(CATALOG_DIR);
  const normalized = normalizeBundle(loaded.bundle);
  const ids = normalized.locations.map((l) => l.id);
  assert.deepEqual(ids, [...ids].sort());
});
