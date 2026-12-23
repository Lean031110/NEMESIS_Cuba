import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { defaultRoot, evaluateDistributionGate } from './distribution-gate.mjs';

const LICENSE_ID = 'LicenseRef-Nemesis-Cuba-Assets-1.0';
const LICENSE_FILE = 'LICENSES/NEMESIS-CUBA-ASSET-LICENSE-1.0.md';

function approvedFixture() {
  const root = mkdtempSync(join(tmpdir(), 'nemesis-gate-'));
  const bytes = Buffer.from('fake-png-for-gate');
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const asset = {
    id: 'sample-runtime',
    path: 'assets/generated/props/sample.png',
    metadataPath: 'assets/generated/props/sample.json',
    status: 'approved',
    licenseStatus: 'redistribution-cleared',
    distributionReady: true,
    reviewedBy: 'Lean031110',
    licenseEvidence: 'Aprobación escrita del titular, 2026-12-23.',
    licenseId: LICENSE_ID,
    licenseFile: LICENSE_FILE,
    redistributionAllowed: false,
    sha256,
  };
  const manifest = {
    schema: 'nemesis.assets-gallery/2',
    policy: { licenseId: LICENSE_ID, licenseFile: LICENSE_FILE, distributionReady: false },
    assets: [asset],
  };
  const registry = {
    assets: [{ assetId: 'sample-runtime', status: 'approved', sha256 }],
  };
  mkdirSync(join(root, 'apps/web/src/game'), { recursive: true });
  mkdirSync(join(root, 'assets/generated/props'), { recursive: true });
  mkdirSync(join(root, 'tools/assets-gallery'), { recursive: true });
  mkdirSync(join(root, 'tools/world-content/content/assets'), { recursive: true });
  writeFileSync(
    join(root, 'apps/web/src/game/assets.ts'),
    'export const sample = new URL("../../../../assets/generated/props/sample.png", import.meta.url);\n',
  );
  writeFileSync(join(root, asset.path), bytes);
  writeFileSync(
    join(root, 'tools/assets-gallery/manifest.json'),
    JSON.stringify(manifest, null, 2),
  );
  writeFileSync(
    join(root, 'tools/world-content/content/assets/registry.json'),
    JSON.stringify(registry, null, 2),
  );
  return { root, manifest, registry };
}

describe('gate de distribución de assets', () => {
  it('bloquea el catálogo real mientras los recursos de ejecución sigan en draft', () => {
    const result = evaluateDistributionGate(defaultRoot);
    assert.equal(result.ok, false);
    assert.equal(result.runtimeAssets.length, 5);
    assert.ok(result.errors.some((error) => error.includes('sin aprobación del titular')));
    assert.ok(result.errors.some((error) => error.includes('distributionReady=false')));
    assert.ok(result.errors.some((error) => error.includes('sin evidencia de derechos')));
  });

  it('aprueba solo cuando todos los recursos de ejecución tienen aprobación y evidencia', () => {
    const { root } = approvedFixture();
    try {
      const result = evaluateDistributionGate(root);
      assert.deepEqual(result.errors, []);
      assert.equal(result.ok, true);
      assert.equal(result.runtimeAssets.length, 1);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('vuelve a bloquear si falta aprobación, evidencia o coincide el hash del registro', () => {
    const { root, manifest, registry } = approvedFixture();
    try {
      manifest.assets[0].status = 'draft';
      registry.assets[0].sha256 = 'f'.repeat(64);
      writeFileSync(
        join(root, 'tools/assets-gallery/manifest.json'),
        JSON.stringify(manifest, null, 2),
      );
      writeFileSync(
        join(root, 'tools/world-content/content/assets/registry.json'),
        JSON.stringify(registry, null, 2),
      );
      const result = evaluateDistributionGate(root);
      assert.equal(result.ok, false);
      assert.ok(result.errors.some((error) => error.includes('sin aprobación del titular')));
      assert.ok(result.errors.some((error) => error.includes('hash distinto')));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }

    const legacy = approvedFixture();
    try {
      delete legacy.manifest.assets[0].licenseEvidence;
      writeFileSync(
        join(legacy.root, 'tools/assets-gallery/manifest.json'),
        JSON.stringify(legacy.manifest, null, 2),
      );
      const result = evaluateDistributionGate(legacy.root);
      assert.equal(result.ok, false);
      assert.ok(result.errors.some((error) => error.includes('sin evidencia de derechos')));
    } finally {
      rmSync(legacy.root, { recursive: true, force: true });
    }
  });

  it('detecta un recurso de ejecución ausente del manifiesto', () => {
    const { root, manifest } = approvedFixture();
    try {
      manifest.assets = [];
      writeFileSync(
        join(root, 'tools/assets-gallery/manifest.json'),
        JSON.stringify(manifest, null, 2),
      );
      const result = evaluateDistributionGate(root);
      assert.equal(result.ok, false);
      assert.ok(result.errors.some((error) => error.includes('ausente del manifiesto')));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

