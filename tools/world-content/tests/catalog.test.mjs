import test from 'node:test';
import assert from 'node:assert/strict';
import { loadValidated, CATALOG_DIR, findingCodes } from './helpers.mjs';
import { createWorldService } from '../src/contracts.mjs';
import { renderValidationReport } from '../src/report.mjs';

const { loaded, validation, graph, hash } = await loadValidated(CATALOG_DIR);

test('demo catalog has the expected shape', () => {
  assert.equal(loaded.bundle.id, 'camaguey-demo');
  assert.equal(loaded.catalogs.length, 5, 'world, locations, scenes, assets and routes files');
  assert.equal(validation.counts.worlds, 1);
  assert.equal(validation.counts.locations, 23);
  assert.equal(validation.counts.scenes, 3);
  assert.equal(validation.counts.connections, 22);
  assert.equal(loaded.bundle.assets.length, 6);
});

test('demo catalog has no blocking errors and no warnings', () => {
  assert.equal(validation.valid, true);
  assert.equal(validation.counts.errors, 0);
  assert.equal(validation.counts.warnings, 0);
  assert.deepEqual(findingCodes(validation.findings, 'error'), []);
});

test('only unreviewed assets and planned routes are pending', () => {
  const codes = findingCodes(validation.findings, 'pending');
  assert.deepEqual(codes, ['ASSET_REVIEW_PENDING', 'ROUTE_PLANNED']);
  assert.ok(validation.counts.pending >= 6);
});

test('no asset is approved, rejected or shipped as a binary', () => {
  for (const asset of loaded.bundle.assets) {
    assert.notEqual(asset.status, 'approved', `${asset.id} must not be approved by an agent`);
    assert.notEqual(asset.status, 'rejected');
    assert.equal(asset.path, undefined, `${asset.id} must not point at a file`);
  }
});

test('every location reaches a country root without cycles', () => {
  const service = createWorldService(loaded.bundle);
  for (const location of loaded.bundle.locations) {
    const hierarchy = service.getHierarchy(location.id);
    const root = hierarchy.path[0];
    assert.equal(loaded.bundle.locations.find((l) => l.id === root).type, 'country');
  }
});

test('all demo content is declared synthetic or illustrative', () => {
  for (const location of loaded.bundle.locations) {
    assert.ok(['synthetic', 'illustrative'].includes(location.dataProvenance));
    assert.equal(location.metadata?.synthetic, true, `${location.id} must be marked synthetic in metadata`);
  }
  for (const scene of loaded.bundle.scenes) {
    assert.equal(scene.dataProvenance, 'illustrative');
  }
  assert.equal(loaded.bundle.dataProvenance, 'synthetic');
});

test('catalog sources are citable', () => {
  assert.ok(loaded.bundle.sources.length >= 4);
  for (const source of loaded.bundle.sources) {
    assert.match(source.url, /^https?:\/\//);
    assert.match(source.accessDate, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(source.claim.length > 20);
  }
  const titles = loaded.bundle.sources.map((s) => s.title).join(' ');
  assert.match(titles, /ONEI|División Político-Administrativa/);
});

test('graph of the demo is connected among playable locations', () => {
  const connectable = graph.connectableIds();
  const componentOf = new Map();
  graph.components().forEach((group, index) => group.forEach((id) => componentOf.set(id, index)));
  const components = new Set(connectable.map((id) => componentOf.get(id)));
  assert.equal(components.size, 1, 'all playable locations share one component');
});

test('validation report is deterministic and mentions the hash', () => {
  const options = { bundle: loaded.bundle, validation, contentHash: hash, source: loaded.source, graph };
  const first = renderValidationReport(options);
  const second = renderValidationReport(options);
  assert.equal(first, second);
  assert.match(first, /SHA-256 \(content\)/);
  assert.match(first, /VALID/);
});
