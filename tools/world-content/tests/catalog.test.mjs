import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG_DIR, findingCodes, loadValidated } from './helpers.mjs';
import { createWorldService } from '../src/contracts.mjs';
import { renderValidationReport } from '../src/report.mjs';
import { contentHash } from '../src/catalog.mjs';

const validated = await loadValidated(CATALOG_DIR);
const { bundle, validation, graph, hash } = validated;

test('demo catalog has the expected shape', () => {
  assert.equal(bundle.id, 'camaguey-demo');
  assert.equal(validated.catalogs.length, 5, 'world, locations, scenes, assets and routes files');
  assert.equal(bundle.schemaVersion, 2);
  assert.equal(bundle.catalogRole, 'playable');
  assert.equal(validation.counts.worlds, 1);
  assert.equal(validation.counts.locations, 23);
  assert.equal(validation.counts.scenes, 3);
  assert.equal(validation.counts.connections, 22);
  assert.equal(bundle.assets.length, 6);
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
  assert.equal(validation.counts.pending, 7, 'six asset reviews plus one planned route');
});

test('no asset is approved, rejected or shipped as a binary', () => {
  for (const asset of bundle.assets) {
    assert.notEqual(asset.status, 'approved', `${asset.id} must not be approved by an agent`);
    assert.notEqual(asset.status, 'rejected');
    assert.equal(asset.path, undefined, `${asset.id} must not point at a file`);
  }
});

test('every location reaches a country root without cycles', () => {
  const service = createWorldService(validated);
  for (const location of bundle.locations) {
    const hierarchy = service.getHierarchy(location.id);
    const root = hierarchy.path[0];
    assert.equal(bundle.locations.find((entry) => entry.id === root).type, 'country');
  }
});

test('all demo content is declared synthetic or illustrative', () => {
  for (const location of bundle.locations) {
    assert.ok(['synthetic', 'illustrative'].includes(location.dataProvenance));
    assert.equal(
      location.metadata?.synthetic,
      true,
      `${location.id} must be marked synthetic in metadata`,
    );
  }
  for (const scene of bundle.scenes) {
    assert.equal(scene.dataProvenance, 'illustrative');
  }
  assert.equal(bundle.dataProvenance, 'synthetic');
});

test('catalog sources are citable', () => {
  assert.ok(bundle.sources.length >= 4);
  for (const source of bundle.sources) {
    assert.match(source.url, /^https?:\/\//);
    assert.match(source.accessDate, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(source.claim.length > 20);
  }
  const titles = bundle.sources.map((source) => source.title).join(' ');
  assert.match(titles, /ONEI|División Político-Administrativa/);
});

test('the demo graph is connected among walkable nodes', () => {
  assert.equal(graph.passableComponents().length, 1);
  assert.ok(graph.connectableIds().length >= 15);
});

test('the content hash is stable, includes the schema version and ignores record order', () => {
  assert.equal(contentHash(bundle), hash);
  assert.match(hash, /^[0-9a-f]{64}$/);

  const reordered = {
    ...bundle,
    locations: [...bundle.locations].reverse(),
    connections: [...bundle.connections].reverse(),
  };
  assert.equal(contentHash(reordered), hash, 'record order must not change the digest');

  const bumped = { ...bundle, schemaVersion: 1 };
  assert.notEqual(contentHash(bumped), hash, 'a version change must change the digest');

  const asReference = { ...bundle, catalogRole: 'reference' };
  assert.notEqual(contentHash(asReference), hash, 'a role change must change the digest');
});

test('validation report is deterministic and mentions the hash', () => {
  const options = { bundle, validation, contentHash: hash, source: validated.source, graph };
  const first = renderValidationReport(options);
  const second = renderValidationReport(options);
  assert.equal(first, second);
  assert.match(first, /SHA-256 \(content\)/);
  assert.match(first, /Schema version: 2/);
  assert.match(first, /VALID/);
});
