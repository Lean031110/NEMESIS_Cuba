import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { PNG } from 'pngjs';
import { defaultRoot, evaluateDistributionGate } from './distribution-gate.mjs';

const LICENSE_ID = 'LicenseRef-Nemesis-Cuba-Assets-1.0';
const LICENSE_FILE = 'LICENSES/NEMESIS-CUBA-ASSET-LICENSE-1.0.md';

const LICENSE = Object.freeze({
  id: LICENSE_ID,
  version: '1.0',
  scope: 'nemesis-cuba-game-only',
  commercialUse: true,
  modification: true,
  attribution: false,
  file: LICENSE_FILE,
  embeddedDistribution: true,
  standaloneRedistribution: false,
  thirdPartyReuse: false,
  aiTraining: false,
});

function samplePngBytes() {
  const png = new PNG({ width: 16, height: 16 });
  for (let y = 0; y < 16; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      const index = (y * 16 + x) * 4;
      png.data[index] = 100;
      png.data[index + 1] = 140;
      png.data[index + 2] = 90;
      png.data[index + 3] = (x + y) % 2 === 0 ? 255 : 0;
    }
  }
  return PNG.sync.write(png);
}

function sampleMetadata() {
  return {
    schema: 'nemesis.asset-atlas/1',
    assetId: 'sample-runtime',
    image: 'sample.png',
    license: {
      id: LICENSE_ID,
      version: '1.0',
      file: LICENSE_FILE,
      scope: 'nemesis-cuba-game-only',
      commercialUse: true,
      modification: true,
      embeddedDistribution: true,
      standaloneRedistribution: false,
    },
    cell: { width: 16, height: 16 },
    grid: { columns: 1, rows: 1 },
    origin: 'top-left',
    frames: [{ id: 'thing', frame: 0 }],
  };
}

function approvedFixture() {
  const root = mkdtempSync(join(tmpdir(), 'nemesis-gate-'));
  const bytes = samplePngBytes();
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const asset = {
    id: 'sample-runtime',
    path: 'assets/generated/props/sample.png',
    metadataPath: 'assets/generated/props/sample.json',
    status: 'approved',
    licenseStatus: 'rights-cleared',
    distributionReady: true,
    reviewedBy: 'Lean031110',
    reviewedAt: '2026-12-24',
    licenseEvidence: 'Aprobación escrita del titular, 2026-12-24.',
    licenseId: LICENSE_ID,
    licenseFile: LICENSE_FILE,
    embeddedDistribution: true,
    standaloneRedistribution: false,
    sha256,
  };
  const manifest = {
    schema: 'nemesis.assets-gallery/2',
    policy: {
      licenseId: LICENSE_ID,
      licenseFile: LICENSE_FILE,
      distributionMode: 'embedded-in-official-game-only',
      standaloneRedistributionAllowed: false,
      distributionReady: false,
      technicalValidationIsNotLegalApproval: true,
    },
    assets: [asset],
  };
  const registry = {
    assets: [
      {
        assetId: 'sample-runtime',
        status: 'approved',
        file: asset.path,
        sha256,
        license: { ...LICENSE },
        licenseStatus: 'rights-cleared',
        distributionReady: true,
        reviewedBy: asset.reviewedBy,
        reviewedAt: asset.reviewedAt,
        licenseEvidence: asset.licenseEvidence,
      },
    ],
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
  writeFileSync(join(root, asset.metadataPath), JSON.stringify(sampleMetadata(), null, 2));
  const persist = () => {
    writeFileSync(
      join(root, 'tools/assets-gallery/manifest.json'),
      JSON.stringify(manifest, null, 2),
    );
    writeFileSync(
      join(root, 'tools/world-content/content/assets/registry.json'),
      JSON.stringify(registry, null, 2),
    );
  };
  persist();
  return { root, bytes, manifest, registry, persist };
}

function withFixture(callback) {
  const fixture = approvedFixture();
  try {
    callback(fixture);
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
}

describe('gate de distribución de assets', () => {
  it('bloquea el catálogo real mientras los recursos de ejecución sigan en draft', () => {
    const result = evaluateDistributionGate(defaultRoot);
    assert.equal(result.ok, false);
    // Terreno, props, edificios, ciudadanos, vehículos, efectos, iconos e interiores.
    assert.equal(result.runtimeAssets.length, 8);
    assert.ok(result.errors.some((error) => error.includes('sin aprobación del titular')));
    assert.ok(result.errors.some((error) => error.includes('distributionReady=false')));
    assert.ok(result.errors.some((error) => error.includes('sin evidencia de derechos')));
  });

  it('aprueba solo cuando todos los recursos de ejecución tienen aprobación, evidencia y archivos reales', () => {
    withFixture(({ root }) => {
      const result = evaluateDistributionGate(root);
      assert.deepEqual(result.errors, []);
      assert.equal(result.ok, true);
      assert.equal(result.runtimeAssets.length, 1);
    });
  });

  it('vuelve a bloquear si falta aprobación, revisor, evidencia o coincide el hash', () => {
    withFixture(({ root, manifest, registry, persist }) => {
      manifest.assets[0].status = 'draft';
      registry.assets[0].status = 'draft';
      persist();
      const result = evaluateDistributionGate(root);
      assert.equal(result.ok, false);
      assert.ok(result.errors.some((error) => error.includes('sin aprobación del titular')));
    });
    withFixture(({ root, manifest, registry, persist }) => {
      delete manifest.assets[0].licenseEvidence;
      delete registry.assets[0].licenseEvidence;
      persist();
      const result = evaluateDistributionGate(root);
      assert.equal(result.ok, false);
      assert.ok(result.errors.some((error) => error.includes('sin evidencia de derechos')));
    });
    withFixture(({ root, manifest, registry, persist }) => {
      manifest.assets[0].reviewedBy = '';
      registry.assets[0].reviewedBy = '';
      persist();
      const result = evaluateDistributionGate(root);
      assert.equal(result.ok, false);
      assert.ok(result.errors.some((error) => error.includes('sin revisor identificado')));
    });
    withFixture(({ root, manifest, persist }) => {
      manifest.assets[0].reviewedBy = 'otra-persona';
      persist();
      const result = evaluateDistributionGate(root);
      assert.equal(result.ok, false);
      assert.ok(result.errors.some((error) => error.includes('revisor distinto')));
    });
    withFixture(({ root, registry, persist }) => {
      registry.assets[0].sha256 = 'f'.repeat(64);
      persist();
      const result = evaluateDistributionGate(root);
      assert.equal(result.ok, false);
      assert.ok(result.errors.some((error) => error.includes('hash distinto')));
    });
  });

  it('detecta que un PNG fue alterado después de aprobarlo con el hash antiguo', () => {
    withFixture(({ root, bytes }) => {
      const tampered = Buffer.from(bytes);
      tampered[tampered.length - 1] ^= 0xff;
      writeFileSync(join(root, 'assets/generated/props/sample.png'), tampered);
      const result = evaluateDistributionGate(root);
      assert.equal(result.ok, false);
      assert.ok(
        result.errors.some((error) => error.includes('PNG alterado o hash desactualizado')),
      );
      assert.ok(
        result.errors.some((error) => error.includes('hash del registro distinto del PNG real')),
      );
    });
  });

  it('exige que existan el PNG y el JSON y que los metadatos correspondan al archivo', () => {
    withFixture(({ root }) => {
      rmSync(join(root, 'assets/generated/props/sample.png'));
      const result = evaluateDistributionGate(root);
      assert.equal(result.ok, false);
      assert.ok(result.errors.some((error) => error.includes('sin PNG')));
    });
    withFixture(({ root }) => {
      rmSync(join(root, 'assets/generated/props/sample.json'));
      const result = evaluateDistributionGate(root);
      assert.equal(result.ok, false);
      assert.ok(result.errors.some((error) => error.includes('sin JSON de metadatos')));
    });
    withFixture(({ root }) => {
      const metadata = sampleMetadata();
      metadata.assetId = 'otro-recurso';
      metadata.image = 'otro.png';
      metadata.grid = { columns: 2, rows: 1 };
      writeFileSync(
        join(root, 'assets/generated/props/sample.json'),
        JSON.stringify(metadata, null, 2),
      );
      const result = evaluateDistributionGate(root);
      assert.equal(result.ok, false);
      assert.ok(result.errors.some((error) => error.includes('assetId distinto')));
      assert.ok(result.errors.some((error) => error.includes('image distinto')));
      assert.ok(result.errors.some((error) => error.includes('cuadrícula')));
    });
    withFixture(({ root }) => {
      const metadata = sampleMetadata();
      metadata.license.embeddedDistribution = false;
      metadata.license.standaloneRedistribution = true;
      writeFileSync(
        join(root, 'assets/generated/props/sample.json'),
        JSON.stringify(metadata, null, 2),
      );
      const result = evaluateDistributionGate(root);
      assert.equal(result.ok, false);
      assert.ok(result.errors.some((error) => error.includes('license.embeddedDistribution')));
      assert.ok(result.errors.some((error) => error.includes('license.standaloneRedistribution')));
    });
  });

  it('rechaza redistribución independiente, campos obsoletos y contradicciones entre manifiesto y registro', () => {
    withFixture(({ root, manifest, persist }) => {
      manifest.assets[0].standaloneRedistribution = true;
      persist();
      const result = evaluateDistributionGate(root);
      assert.equal(result.ok, false);
      assert.ok(result.errors.some((error) => error.includes('standaloneRedistribution')));
    });
    withFixture(({ root, manifest, persist }) => {
      manifest.assets[0].embeddedDistribution = false;
      persist();
      const result = evaluateDistributionGate(root);
      assert.equal(result.ok, false);
      assert.ok(result.errors.some((error) => error.includes('embeddedDistribution')));
    });
    withFixture(({ root, registry, persist }) => {
      registry.assets[0].license.redistribution = true;
      persist();
      const result = evaluateDistributionGate(root);
      assert.equal(result.ok, false);
      assert.ok(result.errors.some((error) => error.includes('obsoleto redistribution')));
    });
    withFixture(({ root, registry, persist }) => {
      registry.assets[0].license.standaloneRedistribution = true;
      persist();
      const result = evaluateDistributionGate(root);
      assert.equal(result.ok, false);
      assert.ok(
        result.errors.some((error) => error.includes('permite redistribución independiente')),
      );
    });
    withFixture(({ root, registry, persist }) => {
      registry.assets = [];
      persist();
      const result = evaluateDistributionGate(root);
      assert.equal(result.ok, false);
      assert.ok(result.errors.some((error) => error.includes('sin ficha en el registro canónico')));
    });
    withFixture(({ root, manifest, registry, persist }) => {
      registry.assets[0].reviewedAt = undefined;
      persist();
      const result = evaluateDistributionGate(root);
      assert.equal(result.ok, false);
      assert.ok(result.errors.some((error) => error.includes('fecha de revisión')));
      assert.equal(manifest.assets.length, 1);
    });
  });

  it('detecta un recurso de ejecución ausente del manifiesto', () => {
    withFixture(({ root, manifest, registry, persist }) => {
      manifest.assets = [];
      registry.assets = [];
      persist();
      const result = evaluateDistributionGate(root);
      assert.equal(result.ok, false);
      assert.ok(result.errors.some((error) => error.includes('ausente del manifiesto')));
    });
  });
});

describe('rutas de despliegue sin bypass', () => {
  const root = resolve(defaultRoot);
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const deployWorkflow = readFileSync(
    join(root, '.github/workflows/deploy-cloudflare.yml'),
    'utf8',
  );

  it('npm run deploy:edge ejecuta el gate antes de wrangler', () => {
    assert.match(pkg.scripts['predeploy:edge'] ?? '', /distribution-gate\.mjs/);
    assert.match(pkg.scripts['deploy:edge'] ?? '', /wrangler@4 deploy/);
  });

  it('el workflow de deploy ejecuta el gate antes de compilar y publicar', () => {
    const gateIndex = deployWorkflow.indexOf('distribution-gate.mjs');
    // Vale tanto el build del workspace como el completo desde la raíz: ambos
    // compilan @nemesis/web y los dos deben quedar después del gate.
    const buildIndex = deployWorkflow.search(/npm run build(?: -w @nemesis\/web)?[ \t]*$/m);
    const deployIndex = deployWorkflow.indexOf('wrangler@4 deploy');
    assert.ok(gateIndex >= 0, 'el workflow debe ejecutar distribution-gate.mjs');
    assert.ok(buildIndex >= 0 && gateIndex < buildIndex, 'el gate debe ir antes del build');
    assert.ok(deployIndex > gateIndex, 'el gate debe ir antes de wrangler deploy');
  });

  it('no existe otro script de despliegue publicado que evite el gate', () => {
    const deployScripts = Object.entries(pkg.scripts).filter(
      ([name, command]) => name.includes('deploy') && /wrangler|cloudflare/i.test(command),
    );
    for (const [name, command] of deployScripts) {
      if (name === 'deploy:edge') continue;
      assert.fail(`script de despliegue sin control revisado: ${name} -> ${command}`);
    }
    assert.ok(deployScripts.some(([name]) => name === 'deploy:edge'));
  });
});
