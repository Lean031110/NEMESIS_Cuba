import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { blockingAssetFindings, validateAssetRegistry } from '../world-content/src/assets.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const stub = JSON.parse(
  readFileSync(path.join(root, 'docs/art/asset-registry-stub-2026-12-11.json'), 'utf8'),
);
const manifest = JSON.parse(
  readFileSync(path.join(root, 'docs/art/asset-audit-2026-12-11.manifest.json'), 'utf8'),
);
const resources = new Map(manifest.resources.map((resource) => [resource.id, resource]));

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

test('el stub cumple el contrato real del registro de assets de main', () => {
  assert.equal(stub.format, 'nemesis.asset-registry/1');
  assert.equal(stub.version, '1.0.0');
  assert.ok(Array.isArray(stub.assets));
  assert.ok(Array.isArray(stub.metadata));
  assert.equal(stub.distribution_ready, false);
  assert.equal(stub.distributionReady, false);
  assert.equal(stub.publication_blocker, 'license_distribution_pending_F0-003');
  assert.equal(stub.provenanceGate.status, 'PENDING_SOURCE_VALIDATION');
  assert.equal(stub.provenanceGate.distributionReady, false);
  assert.deepEqual(blockingAssetFindings(validateAssetRegistry(stub)), []);
});

test('cada recurso declara evidencia de procedencia pendiente ligada a su hash', () => {
  for (const asset of stub.assets) {
    assert.equal(asset.distributionReady, false, asset.assetId);
    assert.equal(asset.provenanceEvidence.status, 'PENDING_SOURCE_VALIDATION', asset.assetId);
    assert.equal(asset.provenanceEvidence.sha256, asset.sha256, asset.assetId);
    assert.match(asset.provenanceEvidence.fuente_original, /^https:\/\/github\.com\//);
    assert.equal(asset.provenanceEvidence.owner_signoff, false, asset.assetId);
    for (const field of [
      'titular',
      'fuente_original',
      'licencia',
      'permiso_redistribucion',
      'atribucion',
      'sha256',
    ]) {
      assert.ok(asset.provenanceEvidence[field], `${asset.assetId}: falta ${field}`);
    }
  }
});

test('solo usa image/sprite-sheet, IDs kebab-case, estado review y licencia conservadora', () => {
  const ids = new Set();
  for (const asset of stub.assets) {
    assert.ok(['image', 'sprite-sheet'].includes(asset.kind), asset.assetId);
    assert.match(asset.assetId, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.equal(ids.has(asset.assetId), false, `duplicado ${asset.assetId}`);
    ids.add(asset.assetId);
    assert.equal(asset.status, 'review');
    assert.equal(asset.license.commercialUse, false);
    assert.equal(asset.license.modification, false);
    assert.equal(asset.license.redistribution, false);
    assert.equal(asset.license.attribution, false);
    assert.equal(asset.license.file, 'LICENSE');
    assert.match(asset.sha256, /^[0-9a-f]{64}$/);
    assert.equal(asset.file.endsWith('.json'), false);
    const resource = resources.get(asset.catalogId);
    assert.ok(resource, `catalogId ausente: ${asset.catalogId}`);
    assert.equal(resource.path, asset.file);
    assert.equal(resource.recommended_state, 'APPROVED');
    assert.equal(resource.sha256, asset.sha256);
  }
});

test('los metadatos quedan fuera de assets y enlazan hojas existentes', () => {
  const assetIds = new Set(stub.assets.map((asset) => asset.assetId));
  const assetFiles = new Set(stub.assets.map((asset) => asset.file));
  for (const item of stub.metadata) {
    assert.equal(assetFiles.has(item.path), false);
    if (item.relatedAssetId) {
      assert.ok(
        assetIds.has(item.relatedAssetId),
        `relatedAssetId ausente: ${item.relatedAssetId}`,
      );
    }
  }
  const atlas = stub.metadata.find((item) => item.path.endsWith('emotes-atlas.json'));
  assert.equal(atlas.relatedAssetId, 'spr-ext-003');
});

test('el validador rechaza kinds e IDs incompatibles', () => {
  const badKind = clone(stub);
  badKind.assets[0].kind = 'brand-emblem';
  assert.ok(blockingAssetFindings(validateAssetRegistry(badKind)).length > 0);

  const badId = clone(stub);
  badId.assets[0].assetId = 'BRD-EMBLEM-016';
  assert.ok(blockingAssetFindings(validateAssetRegistry(badId)).length > 0);

  const noAssets = clone(stub);
  delete noAssets.assets;
  assert.deepEqual(validateAssetRegistry(noAssets), [
    { code: 'INVALID_REGISTRY', severity: 'error', message: 'assets debe ser una lista' },
  ]);
});
