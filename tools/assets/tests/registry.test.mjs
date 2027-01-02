import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  ART_LIBRARY_FORMAT,
  RUNTIME_LIBRARY_FORMAT,
  blockingArtFindings,
  buildRuntimeLibrary,
  parseArtLibrary,
  serializeRuntimeLibrary,
  validateArtLibrary,
} from '../src/registry.mjs';

const rootDir = new URL('../../..', import.meta.url).pathname;
const library = JSON.parse(readFileSync(`${rootDir}assets/catalog/art-library.json`, 'utf8'));
const licenseRegistry = JSON.parse(
  readFileSync(`${rootDir}tools/world-content/content/assets/registry.json`, 'utf8'),
);

function codes(findings) {
  return findings.map((entry) => entry.code);
}

function clone() {
  return structuredClone(library);
}

test('el manifiesto real es válido y cubre el registro canónico de licencias', () => {
  const findings = validateArtLibrary(library, { licenseRegistry, rootDir });
  assert.deepEqual(blockingArtFindings(findings), []);
  const ids = new Set(library.entries.map((entry) => entry.assetId));
  const licenseIds = new Set(licenseRegistry.assets.map((asset) => asset.assetId));
  assert.deepEqual([...ids].sort(), [...licenseIds].sort());
});

test('rechaza ids duplicados y recursos sin licencia registrada', () => {
  const broken = clone();
  broken.entries.push(structuredClone(broken.entries[0]));
  assert.ok(
    codes(validateArtLibrary(broken, { licenseRegistry, rootDir })).includes('DUPLICATE_ASSET_ID'),
  );

  const unregistered = clone();
  unregistered.entries[0].assetId = 'prefab-inexistente';
  assert.ok(
    codes(validateArtLibrary(unregistered, { licenseRegistry, rootDir })).includes(
      'UNREGISTERED_ASSET',
    ),
  );
});

test('rechaza proyección no aprobada y campos desconocidos', () => {
  const broken = clone();
  broken.entries[0].render.projection = 'isometric_diamond';
  broken.entries[0].extra = true;
  const result = codes(validateArtLibrary(broken, { licenseRegistry, rootDir }));
  assert.ok(result.includes('UNAPPROVED_PROJECTION'));
  assert.ok(result.includes('UNKNOWN_ART_FIELD'));
});

test('rechaza declarar ancla y regla de ancla a la vez', () => {
  const broken = clone();
  broken.entries[0].render.anchor = [8, 16];
  broken.entries[0].render.anchorRule = 'center';
  assert.ok(
    codes(validateArtLibrary(broken, { licenseRegistry, rootDir })).includes('ANCHOR_AMBIGUOUS'),
  );
  delete broken.entries[0].render.anchor;
  delete broken.entries[0].render.anchorRule;
  assert.ok(
    codes(validateArtLibrary(broken, { licenseRegistry, rootDir })).includes('ANCHOR_MISSING'),
  );
});

test('rechaza rutas inexistentes y hashes que no coinciden', () => {
  const missing = clone();
  missing.entries[0].files = [{ path: 'assets/no-existe.png' }];
  assert.ok(
    codes(validateArtLibrary(missing, { licenseRegistry, rootDir })).includes('FILE_MISSING'),
  );

  const badHash = clone();
  badHash.entries[0].files = [{ path: 'assets/README.md', sha256: '0'.repeat(64) }];
  assert.ok(
    codes(validateArtLibrary(badHash, { licenseRegistry, rootDir })).includes('FILE_HASH_MISMATCH'),
  );
});

test('rechaza dependencias y animaciones inexistentes', () => {
  const broken = clone();
  broken.entries[0].dependencies = ['prefab-fantasma'];
  broken.entries[0].animations = ['animacion-fantasma'];
  const result = codes(validateArtLibrary(broken, { licenseRegistry, rootDir }));
  assert.ok(result.includes('UNKNOWN_DEPENDENCY'));
  assert.ok(result.includes('UNKNOWN_ANIMATION_REF'));
});

test('un recurso rechazado no puede estar integrado en el motor', () => {
  const registry = structuredClone(licenseRegistry);
  registry.assets.find((asset) => asset.assetId === 'prefab-casa').status = 'rejected';
  const broken = clone();
  const result = codes(validateArtLibrary(broken, { licenseRegistry: registry, rootDir }));
  assert.ok(result.includes('REJECTED_BUT_INTEGRATED'));
});

test('un placeholder no puede aprobarse como arte final', () => {
  const broken = clone();
  broken.entries[0].review = 'approved';
  const result = codes(validateArtLibrary(broken, { licenseRegistry, rootDir }));
  assert.ok(result.includes('APPROVED_WITHOUT_LICENSE'));
  assert.ok(result.includes('PLACEHOLDER_APPROVED'));
});

test('la biblioteca derivada excluye lo que no está aprobado ni integrado', () => {
  const bundle = buildRuntimeLibrary(library);
  assert.equal(bundle.format, RUNTIME_LIBRARY_FORMAT);
  assert.equal(bundle.entries.length, 23);
  for (const entry of bundle.entries) {
    assert.ok(['approved', 'integrated'].includes(entry.review));
    assert.equal(entry.texture.type, 'code-drawn');
    assert.equal(entry.texture.key, entry.assetId);
  }
  const pending = library.entries.filter((entry) =>
    ['pending_review', 'waiting_for_krea_art'].includes(entry.review),
  );
  assert.ok(pending.length > 0);
  for (const entry of pending) {
    assert.ok(!bundle.entries.some((candidate) => candidate.assetId === entry.assetId));
  }
});

test('la biblioteca derivada es determinista y publica un hash estable', () => {
  const first = buildRuntimeLibrary(library);
  const second = buildRuntimeLibrary(library);
  assert.equal(first.contentHash, second.contentHash);
  assert.match(first.contentHash, /^[0-9a-f]{64}$/);
  assert.equal(serializeRuntimeLibrary(first), serializeRuntimeLibrary(second));
});

test('rechaza formatos de manifiesto desconocidos', () => {
  assert.equal(parseArtLibrary({ format: 'otro', entries: [] }).ok, false);
  assert.equal(parseArtLibrary({ format: ART_LIBRARY_FORMAT, entries: [] }).ok, true);
});

test('aprobar un placeholder falla aunque la cola lo marque aprobado', () => {
  const broken = clone();
  broken.entries[0].review = 'approved';
  const result = codes(validateArtLibrary(broken, { licenseRegistry, rootDir }));
  assert.ok(result.includes('APPROVED_BUT_REGISTRY_DRAFT'));
  assert.ok(result.includes('APPROVED_WITHOUT_LICENSE'));
  assert.ok(result.includes('PLACEHOLDER_APPROVED'));
});

test('un recurso real solo aprueba con registro y licencia verificada', () => {
  const approvedLibrary = clone();
  const entry = approvedLibrary.entries[0];
  entry.review = 'approved';
  entry.source = 'krea';
  entry.files = [{ path: 'LICENSE' }];

  const approvedRegistry = structuredClone(licenseRegistry);
  const registered = approvedRegistry.assets.find((asset) => asset.assetId === entry.assetId);
  registered.status = 'approved';
  registered.kind = 'image';
  registered.file = 'LICENSE';
  registered.sha256 = '0'.repeat(64);
  registered.license = { ...registered.license, status: 'verified' };

  const result = codes(
    validateArtLibrary(approvedLibrary, { licenseRegistry: approvedRegistry, rootDir }),
  );
  assert.ok(!result.includes('APPROVED_BUT_REGISTRY_DRAFT'));
  assert.ok(!result.includes('APPROVED_WITHOUT_LICENSE'));
  assert.ok(!result.includes('APPROVED_WITHOUT_FILE'));
  assert.ok(!result.includes('PLACEHOLDER_APPROVED'));
});

test('aprobar con licencia pendiente o sin redistribución se bloquea', () => {
  const pendingLibrary = clone();
  pendingLibrary.entries[0].review = 'approved';
  pendingLibrary.entries[0].source = 'krea';
  pendingLibrary.entries[0].files = [{ path: 'LICENSE' }];
  const pendingRegistry = structuredClone(licenseRegistry);
  const pending = pendingRegistry.assets.find(
    (asset) => asset.assetId === pendingLibrary.entries[0].assetId,
  );
  pending.status = 'approved';
  pending.kind = 'image';
  pending.file = 'LICENSE';
  pending.sha256 = '0'.repeat(64);
  pending.license = { ...pending.license, status: 'pending_verification' };
  const codesPending = codes(
    validateArtLibrary(pendingLibrary, { licenseRegistry: pendingRegistry, rootDir }),
  );
  assert.ok(codesPending.includes('APPROVED_WITHOUT_LICENSE'));

  const noRedistribution = structuredClone(pendingRegistry);
  const asset = noRedistribution.assets.find(
    (entry) => entry.assetId === pendingLibrary.entries[0].assetId,
  );
  asset.license = { ...asset.license, status: 'verified', redistribution: false };
  const codesRedistribution = codes(
    validateArtLibrary(pendingLibrary, { licenseRegistry: noRedistribution, rootDir }),
  );
  assert.ok(codesRedistribution.includes('APPROVED_WITHOUT_REDISTRIBUTION'));
});
