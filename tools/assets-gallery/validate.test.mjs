import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { PNG } from 'pngjs';
import { validateAssetRegistry } from '../world-content/src/assets.mjs';

function expect(actual) {
  return {
    toBe: (value) => assert.equal(actual, value),
    toEqual: (value) => assert.deepEqual(actual, value),
    toContain: (value) => assert.ok(actual.includes(value), `se esperaba ${value}`),
    toBeGreaterThan: (value) => assert.ok(actual > value, `${actual} > ${value}`),
    toBeLessThanOrEqual: (value) => assert.ok(actual <= value, `${actual} <= ${value}`),
  };
}
import {
  repeatTile3x3,
  repetitionSeamMetrics,
  tileSeamMetrics,
  validateAtlasMetadata,
  validatePngAsset,
  validateRepository,
  defaultRoot,
} from './validate.mjs';
import { readOwnerApprovals, syncOwnerVisualReview } from './owner-approvals.mjs';
import {
  syncOwnerRightsAuthorization,
  validateOwnerRightsAuthorizationsShape,
} from './owner-rights-authorizations.mjs';

function solidPng(width, height, color, alpha = 255) {
  const png = new PNG({ width, height });
  for (let index = 0; index < png.data.length; index += 4) {
    png.data[index] = color[0];
    png.data[index + 1] = color[1];
    png.data[index + 2] = color[2];
    png.data[index + 3] = alpha;
  }
  return png;
}

describe('validador de assets', () => {
  it('acepta el catálogo real del repositorio sin errores', () => {
    const result = validateRepository(defaultRoot);
    expect(result.errors).toEqual([]);
    expect(result.assets.some((asset) => asset.path.endsWith('caribbean-terrain-v002.png'))).toBe(
      true,
    );
  });

  it('rechaza un PNG sin transparencia o completamente transparente', () => {
    const opaque = solidPng(16, 16, [10, 20, 30]);
    expect(validatePngAsset({ width: 16, height: 16 }, PNG.sync.write(opaque))).toContain(
      'PNG sin transparencia: el canal alfa no separa el fondo',
    );
    const empty = solidPng(16, 16, [10, 20, 30], 0);
    expect(validatePngAsset({ width: 16, height: 16 }, PNG.sync.write(empty))).toContain(
      'PNG completamente transparente',
    );
  });

  it('detecta dimensiones declaradas erróneas', () => {
    const png = solidPng(16, 16, [10, 20, 30], 0);
    png.data[3] = 255;
    const errors = validatePngAsset({ width: 32, height: 16 }, PNG.sync.write(png));
    expect(errors.some((error) => error.includes('dimensiones declaradas'))).toBe(true);
  });

  it('detecta frames y animaciones fuera de rango o sin fps', () => {
    const png = solidPng(32, 16, [10, 20, 30], 0);
    png.data[3] = 255;
    const metadata = {
      schema: 'nemesis.asset-atlas/1',
      image: 'x.png',
      cell: { width: 16, height: 16 },
      grid: { columns: 2, rows: 1 },
      frames: [
        { id: 'a', frame: 0 },
        { id: 'a', frame: 5 },
      ],
      animations: [{ name: 'walk', frames: [0, 9], fps: 0, loop: 'yes' }],
    };
    const errors = validateAtlasMetadata(metadata, png);
    expect(errors.some((error) => error.includes('frame duplicado'))).toBe(true);
    expect(errors.some((error) => error.includes('frame fuera de rango'))).toBe(true);
    expect(errors.some((error) => error.includes('frame inválido'))).toBe(true);
    expect(errors.some((error) => error.includes('fps inválido'))).toBe(true);
    expect(errors.some((error) => error.includes('loop debe ser booleano'))).toBe(true);
  });

  it('acepta la licencia propietaria de assets con distribución integrada solamente', () => {
    const findings = validateAssetRegistry({
      assets: [registryRecord('sample-asset', 'draft')],
    });
    expect(findings.filter((finding) => finding.severity === 'error')).toEqual([]);
  });

  it('rechaza permitir redistribución independiente en la licencia propietaria', () => {
    const license = { ...LICENSE, standaloneRedistribution: true };
    const findings = validateAssetRegistry({
      assets: [registryRecord('sample-asset', 'draft', { license })],
    });
    expect(findings.some((finding) => finding.code === 'PROJECT_ASSET_LICENSE_MISMATCH')).toBe(
      true,
    );
  });

  it('aprueba un recurso con distribución integrada autorizada y evidencia de derechos', () => {
    const approved = registryRecord('approved-asset', 'approved', {
      file: 'assets/generated/sample.png',
      sha256: 'a'.repeat(64),
      licenseStatus: 'rights-cleared',
      distributionReady: true,
      reviewedBy: 'Lean031110',
      reviewedAt: '2026-12-24',
      licenseEvidence: 'Aprobación escrita del titular, 2026-12-24.',
    });
    const findings = validateAssetRegistry({ assets: [approved] });
    expect(findings.filter((finding) => finding.severity === 'error')).toEqual([]);
  });

  it('rechaza una aprobación sin evidencia de derechos, sin revisor o con fecha inválida', () => {
    const base = {
      file: 'assets/generated/sample.png',
      sha256: 'a'.repeat(64),
      licenseStatus: 'rights-cleared',
      distributionReady: true,
      reviewedBy: 'Lean031110',
      reviewedAt: '2026-12-24',
      licenseEvidence: 'Aprobación escrita del titular.',
    };
    const withoutEvidence = validateAssetRegistry({
      assets: [registryRecord('approved-asset', 'approved', { ...base, licenseEvidence: null })],
    });
    expect(withoutEvidence.some((finding) => finding.code === 'APPROVED_WITHOUT_EVIDENCE')).toBe(
      true,
    );
    const withoutReviewer = validateAssetRegistry({
      assets: [registryRecord('approved-asset', 'approved', { ...base, reviewedBy: '' })],
    });
    expect(withoutReviewer.some((finding) => finding.code === 'APPROVED_WITHOUT_REVIEWER')).toBe(
      true,
    );
    const badDate = validateAssetRegistry({
      assets: [registryRecord('approved-asset', 'approved', { ...base, reviewedAt: '24/12/2026' })],
    });
    expect(badDate.some((finding) => finding.code === 'APPROVED_WITHOUT_REVIEW_DATE')).toBe(true);
  });

  it('rechaza redistribución independiente incluso en un recurso aprobado', () => {
    const license = { ...LICENSE, standaloneRedistribution: true };
    const findings = validateAssetRegistry({
      assets: [
        registryRecord('approved-asset', 'approved', {
          license,
          file: 'assets/generated/sample.png',
          sha256: 'a'.repeat(64),
          licenseStatus: 'rights-cleared',
          distributionReady: true,
          reviewedBy: 'Lean031110',
          reviewedAt: '2026-12-24',
          licenseEvidence: 'Evidencia.',
        }),
      ],
    });
    expect(
      findings.some((finding) => finding.code === 'APPROVED_WITH_STANDALONE_REDISTRIBUTION'),
    ).toBe(true);
    expect(findings.some((finding) => finding.code === 'PROJECT_ASSET_LICENSE_MISMATCH')).toBe(
      true,
    );
  });

  it('rechaza aprobaciones con condiciones contradictorias', () => {
    const contradictoryLicense = { ...LICENSE, embeddedDistribution: false };
    const contradictions = validateAssetRegistry({
      assets: [
        registryRecord('approved-asset', 'approved', {
          license: contradictoryLicense,
          file: 'assets/generated/sample.png',
          sha256: 'a'.repeat(64),
          licenseStatus: 'rights-cleared',
          distributionReady: true,
          reviewedBy: 'Lean031110',
          reviewedAt: '2026-12-24',
          licenseEvidence: 'Evidencia.',
        }),
      ],
    });
    expect(
      contradictions.some((finding) => finding.code === 'APPROVED_WITHOUT_EMBEDDED_DISTRIBUTION'),
    ).toBe(true);
    const legacyField = validateAssetRegistry({
      assets: [
        registryRecord('legacy-asset', 'draft', {
          license: { ...LICENSE, redistribution: false },
        }),
      ],
    });
    expect(
      legacyField.some((finding) => finding.code === 'PROJECT_ASSET_LICENSE_LEGACY_FIELD'),
    ).toBe(true);
  });

  it('detecta una costura al repetir la celda 3×3 y acepta una textura toroidal', () => {
    const png = solidPng(16, 16, [0, 0, 0], 255);
    for (let y = 0; y < 16; y += 1) {
      for (let x = 0; x < 16; x += 1) {
        const index = (y * 16 + x) * 4;
        const value = x < 8 ? 20 : 230;
        png.data[index] = value;
        png.data[index + 1] = value;
        png.data[index + 2] = value;
        png.data[index + 3] = 255;
      }
    }
    const seam = tileSeamMetrics(png, 0, 0, 16, 16);
    expect(seam.seam).toBeGreaterThan(seam.internal * 2.2 + 8);
    const composed = repeatTile3x3(png, 0, 0, 16, 16);
    const repeated = repetitionSeamMetrics(composed, 16, 16);
    expect(repeated.seam).toBeGreaterThan(repeated.internal * 2.2 + 8);

    const toroidal = solidPng(16, 16, [0, 0, 0], 255);
    for (let y = 0; y < 16; y += 1) {
      for (let x = 0; x < 16; x += 1) {
        const index = (y * 16 + x) * 4;
        const value = Math.round((Math.sin((x / 16) * Math.PI * 2) + 1) * 110) + 10;
        toroidal.data[index] = value;
        toroidal.data[index + 1] = value;
        toroidal.data[index + 2] = value;
        toroidal.data[index + 3] = 255;
      }
    }
    const good = tileSeamMetrics(toroidal, 0, 0, 16, 16);
    expect(good.seam).toBeLessThanOrEqual(good.internal * 2.2 + 8);
  });
});

/* ------------------------------------------------------------------ *
 * Pruebas negativas y de contrato del validador (fixtures temporales).
 * ------------------------------------------------------------------ */

const LICENSE = Object.freeze({
  id: 'LicenseRef-Nemesis-Cuba-Assets-1.0',
  version: '1.0',
  commercialUse: true,
  modification: true,
  attribution: false,
  file: 'LICENSES/NEMESIS-CUBA-ASSET-LICENSE-1.0.md',
  scope: 'nemesis-cuba-game-only',
  embeddedDistribution: true,
  standaloneRedistribution: false,
  thirdPartyReuse: false,
  aiTraining: false,
});

function registryRecord(assetId, status, overrides = {}) {
  return {
    assetId,
    kind: 'sprite-sheet',
    author: 'Lean031110',
    originUrl: 'https://github.com/Lean031110/NEMESIS_Cuba',
    license: { ...LICENSE },
    file: null,
    sha256: null,
    status,
    licenseStatus: 'owner-review-required',
    distributionReady: false,
    reviewedBy: null,
    reviewedAt: null,
    licenseEvidence: null,
    ...overrides,
  };
}

function fixturePng() {
  const png = new PNG({ width: 16, height: 16 });
  for (let y = 0; y < 16; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      const index = (y * 16 + x) * 4;
      const visible = (x + y) % 2 === 0;
      png.data[index] = 120;
      png.data[index + 1] = 160;
      png.data[index + 2] = 90;
      png.data[index + 3] = visible ? 255 : 0;
    }
  }
  return PNG.sync.write(png);
}

function makeFixture(options = {}) {
  const root = mkdtempSync(join(tmpdir(), 'nemesis-assets-'));
  const pngBytes = options.pngBytes ?? fixturePng();
  const sha256 = createHash('sha256').update(pngBytes).digest('hex');
  const metadata = {
    schema: 'nemesis.asset-atlas/1',
    assetId: 'sample-asset',
    license: {
      id: LICENSE.id,
      version: LICENSE.version,
      file: LICENSE.file,
      scope: LICENSE.scope,
      commercialUse: LICENSE.commercialUse,
      modification: LICENSE.modification,
      embeddedDistribution: LICENSE.embeddedDistribution,
      standaloneRedistribution: LICENSE.standaloneRedistribution,
    },
    image: 'sample.png',
    cell: { width: 16, height: 16 },
    grid: { columns: 1, rows: 1 },
    origin: 'top-left',
    frames: [{ id: 'thing', frame: 0 }],
    ...(options.metadata ?? {}),
  };
  const asset = {
    id: 'sample-asset',
    name: 'Recurso de prueba',
    category: 'props',
    description: 'Recurso sintético para pruebas del validador.',
    version: 'v001',
    width: 16,
    height: 16,
    grid: { columns: 1, rows: 1, cellWidth: 16, cellHeight: 16 },
    frames: 1,
    path: 'assets/generated/props/sample.png',
    metadataPath: 'assets/generated/props/sample.json',
    format: 'PNG',
    status: 'draft',
    integrationStatus: 'prepared',
    integrationNotes: 'Preparado de prueba: falta consumidor real.',
    consumerChecks: [],
    sceneUsage: [],
    validationStatus: 'validated',
    licenseStatus: 'owner-review-required',
    distributionReady: false,
    reviewedBy: null,
    reviewedAt: null,
    licenseEvidence: null,
    provider: 'procedural-png',
    provenance: 'Arte original de prueba sin terceros.',
    sha256,
    bytes: pngBytes.length,
    licenseId: LICENSE.id,
    licenseFile: LICENSE.file,
    embeddedDistribution: true,
    standaloneRedistribution: false,
    ...(options.asset ?? {}),
  };
  if (options.asset?.sha256 === undefined) asset.sha256 = sha256;
  const record = {
    assetId: asset.id,
    kind: 'sprite-sheet',
    author: 'Lean031110',
    originUrl: 'https://github.com/Lean031110/NEMESIS_Cuba',
    license: { ...LICENSE },
    file: asset.path,
    sha256: asset.sha256,
    status: asset.status,
    licenseStatus: asset.licenseStatus,
    distributionReady: asset.distributionReady ?? false,
    reviewedBy: asset.reviewedBy ?? null,
    reviewedAt: asset.reviewedAt ?? null,
    licenseEvidence: asset.licenseEvidence ?? null,
    integrationStatus: asset.integrationStatus,
    note: 'Ficha de prueba.',
    ...(options.record ?? {}),
  };
  const manifest = {
    schema: 'nemesis.assets-gallery/2',
    policy: {
      licenseId: LICENSE.id,
      licenseFile: LICENSE.file,
      distributionMode: 'embedded-in-official-game-only',
      standaloneRedistributionAllowed: false,
      distributionReady: false,
      requireOwnerReview: true,
      technicalValidationIsNotLegalApproval: true,
    },
    assets: options.assets ?? [asset],
    ...(options.manifest ?? {}),
  };
  const registry = {
    format: 'nemesis.asset-registry/1',
    version: '1',
    assetLicensePolicy: {},
    assets: options.registryAssets ?? [record],
    notice: 'Registro de prueba.',
  };
  mkdirSync(join(root, 'assets/generated/props'), { recursive: true });
  mkdirSync(join(root, 'tools/assets-gallery'), { recursive: true });
  mkdirSync(join(root, 'tools/world-content/content/assets'), { recursive: true });
  if (options.omitPng !== true) writeFileSync(join(root, asset.path), pngBytes);
  if (asset.metadataPath) {
    writeFileSync(join(root, asset.metadataPath), JSON.stringify(metadata));
  }
  writeFileSync(join(root, 'tools/assets-gallery/manifest.json'), JSON.stringify(manifest));
  writeFileSync(
    join(root, 'tools/world-content/content/assets/registry.json'),
    JSON.stringify(registry),
  );
  const ownerApprovals = options.ownerApprovals ?? {
    schema: 'nemesis.owner-visual-approvals/1',
    holder: 'Lean031110',
    reviewedAt: '2026-12-26',
    status: 'accepted-for-mvp',
    licenseId: LICENSE.id,
    scope: 'Aceptación visual provisional de prueba para V0.1; no aprueba derechos.',
    source: {
      kind: 'github-pull-request-comment',
      pullRequest: 122,
      commentId: 8097483198,
      url: 'https://github.com/Lean031110/NEMESIS_Cuba/pull/122#issuecomment-8097483198',
    },
    approvals: [],
  };
  writeFileSync(
    join(root, 'tools/assets-gallery/owner-approvals.json'),
    JSON.stringify(ownerApprovals),
  );
  for (const [relativePath, content] of Object.entries(options.files ?? {})) {
    mkdirSync(dirname(join(root, relativePath)), { recursive: true });
    writeFileSync(join(root, relativePath), content);
  }
  return root;
}

function withFixture(options, callback) {
  const root = makeFixture(options);
  try {
    callback(validateRepository(root));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const integratedEvidence = {
  asset: {
    integrationStatus: 'integrated',
    sceneUsage: ['apps/web/src/game/consumer.ts'],
    consumerChecks: ['apps/web/src/game/consumer.test.ts'],
    integrationNotes: undefined,
  },
  record: { integrationStatus: 'integrated' },
  files: {
    'apps/web/src/game/consumer.ts': '// consume sample-asset\n',
    'apps/web/src/game/consumer.test.ts': '// prueba de sample-asset\n',
  },
};

describe('validador de assets — casos negativos', () => {
  it('acepta un fixture mínimo válido', () => {
    withFixture({}, (result) => {
      expect(result.errors).toEqual([]);
    });
  });

  it('falla si falta el PNG, el hash no coincide o falta la licencia', () => {
    withFixture({ omitPng: true }, (result) => {
      expect(result.errors.some((error) => error.includes('Archivo ausente'))).toBe(true);
    });
    withFixture({ asset: { sha256: 'a'.repeat(64) } }, (result) => {
      expect(result.errors.some((error) => error.includes('SHA-256 no coincide'))).toBe(true);
    });
    withFixture({ asset: { licenseId: 'MIT' } }, (result) => {
      expect(result.errors.some((error) => error.includes('Licencia incorrecta o ausente'))).toBe(
        true,
      );
    });
  });

  it('falla si falta la ficha en el registro, la procedencia o las notas de preparado', () => {
    withFixture({ registryAssets: [] }, (result) => {
      expect(result.errors.some((error) => error.includes('Falta ficha en el registro'))).toBe(
        true,
      );
    });
    withFixture({ asset: { provenance: undefined } }, (result) => {
      expect(result.errors.some((error) => error.includes('Procedencia ausente'))).toBe(true);
    });
    withFixture({ asset: { integrationNotes: undefined } }, (result) => {
      expect(result.errors.some((error) => error.includes('preparado sin explicación'))).toBe(true);
    });
  });

  it('exige consumidor y pruebas reales cuando un recurso se declara integrado o parcial', () => {
    withFixture(
      {
        asset: {
          integrationStatus: 'integrated',
          sceneUsage: ['apps/web/src/game/consumer.ts'],
          consumerChecks: [],
        },
        record: { integrationStatus: 'integrated' },
        files: { 'apps/web/src/game/consumer.ts': '// no menciona el recurso\n' },
      },
      (result) => {
        expect(result.errors.some((error) => error.includes('Recurso huérfano'))).toBe(true);
        expect(
          result.errors.some((error) => error.includes('Integración sin pruebas de consumidor')),
        ).toBe(true);
      },
    );
    withFixture(integratedEvidence, (result) => {
      expect(result.errors).toEqual([]);
    });
    withFixture(
      {
        ...integratedEvidence,
        asset: {
          ...integratedEvidence.asset,
          integrationStatus: 'partially-integrated',
          integrationNotes: undefined,
        },
        record: { integrationStatus: 'partially-integrated' },
      },
      (result) => {
        expect(result.errors.some((error) => error.includes('Integración parcial sin notas'))).toBe(
          true,
        );
      },
    );
    withFixture(
      {
        ...integratedEvidence,
        asset: {
          ...integratedEvidence.asset,
          consumerChecks: ['apps/web/src/game/missing.test.ts'],
        },
      },
      (result) => {
        expect(
          result.errors.some((error) => error.includes('Prueba de consumidor inexistente')),
        ).toBe(true);
      },
    );
  });

  it('acepta un recurso aprobado con distribución integrada autorizada y evidencia completa', () => {
    withFixture(
      {
        ...integratedEvidence,
        asset: {
          ...integratedEvidence.asset,
          status: 'approved',
          licenseStatus: 'rights-cleared',
          distributionReady: true,
          reviewedBy: 'Lean031110',
          reviewedAt: '2026-12-24',
          licenseEvidence: 'Aprobación escrita del titular, 2026-12-24.',
        },
        record: {
          ...integratedEvidence.record,
          status: 'approved',
          licenseStatus: 'rights-cleared',
          distributionReady: true,
          reviewedBy: 'Lean031110',
          reviewedAt: '2026-12-24',
          licenseEvidence: 'Aprobación escrita del titular, 2026-12-24.',
        },
      },
      (result) => {
        expect(result.errors).toEqual([]);
      },
    );
  });

  it('rechaza un recurso aprobado sin evidencia de derechos o con redistribución independiente', () => {
    const approvedAsset = {
      ...integratedEvidence.asset,
      status: 'approved',
      licenseStatus: 'rights-cleared',
      distributionReady: true,
      reviewedBy: 'Lean031110',
      reviewedAt: '2026-12-24',
      licenseEvidence: 'Aprobación escrita del titular.',
    };
    const approvedRecord = {
      ...integratedEvidence.record,
      status: 'approved',
      licenseStatus: 'rights-cleared',
      distributionReady: true,
      reviewedBy: 'Lean031110',
      reviewedAt: '2026-12-24',
      licenseEvidence: 'Aprobación escrita del titular.',
    };
    withFixture(
      {
        ...integratedEvidence,
        asset: { ...approvedAsset, licenseEvidence: null },
        record: { ...approvedRecord, licenseEvidence: null },
      },
      (result) => {
        expect(result.errors.some((error) => error.includes('Aprobación sin evidencia'))).toBe(
          true,
        );
        expect(result.errors.some((error) => error.includes('APPROVED_WITHOUT_EVIDENCE'))).toBe(
          true,
        );
      },
    );
    withFixture(
      {
        ...integratedEvidence,
        asset: { ...approvedAsset, standaloneRedistribution: true },
        record: {
          ...approvedRecord,
          license: { ...LICENSE, standaloneRedistribution: true },
        },
      },
      (result) => {
        expect(
          result.errors.some((error) => error.includes('prohibir redistribución independiente')),
        ).toBe(true);
        expect(
          result.errors.some((error) => error.includes('Alcance de licencia incorrecto')),
        ).toBe(true);
      },
    );
    withFixture(
      {
        ...integratedEvidence,
        asset: { ...approvedAsset, embeddedDistribution: false },
        record: {
          ...approvedRecord,
          license: { ...LICENSE, embeddedDistribution: false },
        },
      },
      (result) => {
        expect(result.errors.some((error) => error.includes('distribución integrada'))).toBe(true);
        expect(
          result.errors.some((error) => error.includes('Alcance de licencia incorrecto')),
        ).toBe(true);
      },
    );
  });

  it('rechaza un recurso draft con el campo obsoleto redistribution', () => {
    withFixture(
      {
        record: { license: { ...LICENSE, redistribution: false } },
      },
      (result) => {
        expect(result.errors.some((error) => error.includes('Campo obsoleto redistribution'))).toBe(
          true,
        );
        expect(
          result.errors.some((error) => error.includes('PROJECT_ASSET_LICENSE_LEGACY_FIELD')),
        ).toBe(true);
      },
    );
  });

  it('rechaza aprobaciones prematuras, distributionReady sin aprobar y estados incoherentes', () => {
    withFixture({ asset: { status: 'approved' } }, (result) => {
      expect(result.errors.some((error) => error.includes('Aprobación prematura'))).toBe(true);
    });
    withFixture({ asset: { distributionReady: true } }, (result) => {
      expect(
        result.errors.some((error) => error.includes('distributionReady=true sin aprobación')),
      ).toBe(true);
    });
    withFixture(
      {
        asset: { integrationStatus: 'inventado' },
        record: { integrationStatus: 'inventado' },
      },
      (result) => {
        expect(
          result.errors.some((error) => error.includes('Estado de integración desconocido')),
        ).toBe(true);
      },
    );
    withFixture(
      {
        asset: { integrationStatus: 'prepared', sceneUsage: ['apps/web/src/game/consumer.ts'] },
        files: { 'apps/web/src/game/consumer.ts': '// sample-asset\n' },
      },
      (result) => {
        expect(
          result.errors.some((error) => error.includes('preparado con consumidor declarado')),
        ).toBe(true);
      },
    );
  });

  it('detecta metadatos incoherentes: imagen, licencia, cuadrícula o dimensiones', () => {
    withFixture({ metadata: { image: 'otra.png' } }, (result) => {
      expect(result.errors.some((error) => error.includes('image no coincide'))).toBe(true);
    });
    withFixture(
      { metadata: { license: { id: 'MIT', version: '1', file: 'LICENSE' } } },
      (result) => {
        expect(result.errors.some((error) => error.includes('licencia ausente o distinta'))).toBe(
          true,
        );
      },
    );
    withFixture({ metadata: { grid: { columns: 2, rows: 1 } } }, (result) => {
      expect(
        result.errors.some((error) => error.includes('dimensiones de atlas incoherentes')),
      ).toBe(true);
    });
    withFixture({ asset: { width: 32, height: 32 } }, (result) => {
      expect(result.errors.some((error) => error.includes('dimensiones declaradas'))).toBe(true);
    });
  });

  it('detecta mutaciones de píxeles reales del PNG de terreno en los cuatro bordes y esquinas', () => {
    const sourcePng = PNG.sync.read(
      readFileSync(join(defaultRoot, 'assets/generated/tilesets/caribbean-terrain-v002.png')),
    );
    const sourceMetadata = JSON.parse(
      readFileSync(
        join(defaultRoot, 'assets/generated/tilesets/caribbean-terrain-v002.json'),
        'utf8',
      ),
    );
    const clonePng = () => PNG.sync.read(PNG.sync.write(sourcePng));
    const cloneMetadata = () => structuredClone(sourceMetadata);
    const setPixelAlpha = (png, column, row, x, y, alpha) => {
      const index = ((row * 16 + y) * png.width + column * 16 + x) * 4;
      png.data[index] = 255;
      png.data[index + 1] = 0;
      png.data[index + 2] = 255;
      png.data[index + 3] = alpha;
    };

    // Recorre las 16 máscaras reales de una familia y rompe el borde norte.
    const family = sourceMetadata.families[0];
    for (let mask = 0; mask < 16; mask += 1) {
      const column = family.maskColumns[String(mask)];
      const keepsNorth = (mask & 1) !== 0;
      const png = clonePng();
      setPixelAlpha(png, column, family.row, 8, 0, keepsNorth ? 0 : 255);
      const errors = validateAtlasMetadata(cloneMetadata(), png);
      expect(
        errors.some((error) =>
          error.includes(
            keepsNorth ? 'debe conservar el borde norte' : 'debe recortar el borde norte',
          ),
        ),
        `máscara ${mask} no detectada`,
      ).toBe(true);
    }

    // Borde sur, este y oeste de una máscara que conserva todos los bordes.
    for (const edge of [
      { x: 8, y: 15, label: 'sur' },
      { x: 15, y: 8, label: 'este' },
      { x: 0, y: 8, label: 'oeste' },
    ]) {
      const png = clonePng();
      const column = family.maskColumns['15'];
      setPixelAlpha(png, column, family.row, edge.x, edge.y, 0);
      const errors = validateAtlasMetadata(cloneMetadata(), png);
      expect(errors.some((error) => error.includes(`debe conservar el borde ${edge.label}`))).toBe(
        true,
      );
    }

    // Esquinas: la máscara 15 conserva las cuatro; la 0 las recorta todas.
    const cornerPng = clonePng();
    setPixelAlpha(cornerPng, family.maskColumns['15'], family.row, 0, 0, 0);
    expect(
      validateAtlasMetadata(cloneMetadata(), cornerPng).some((error) =>
        error.includes('conservar la esquina noroeste'),
      ),
    ).toBe(true);
    const cutCornerPng = clonePng();
    setPixelAlpha(cutCornerPng, family.maskColumns['0'], family.row, 15, 0, 255);
    expect(
      validateAtlasMetadata(cloneMetadata(), cutCornerPng).some((error) =>
        error.includes('recortar la esquina noreste'),
      ),
    ).toBe(true);
    const oppositeCornerPng = clonePng();
    setPixelAlpha(oppositeCornerPng, family.maskColumns['0'], family.row, 15, 15, 255);
    expect(
      validateAtlasMetadata(cloneMetadata(), oppositeCornerPng).some((error) =>
        error.includes('recortar la esquina sureste'),
      ),
    ).toBe(true);
    const alphaPng = clonePng();
    setPixelAlpha(alphaPng, family.maskColumns['15'], family.row, 8, 0, 128);
    expect(
      validateAtlasMetadata(cloneMetadata(), alphaPng).some((error) =>
        error.includes('debe conservar el borde norte'),
      ),
    ).toBe(true);
    const centerPng = clonePng();
    setPixelAlpha(centerPng, family.maskColumns['15'], family.row, 8, 8, 0);
    expect(
      validateAtlasMetadata(cloneMetadata(), centerPng).some((error) =>
        error.includes('centro transparente'),
      ),
    ).toBe(true);
  });

  it('el repositorio rechaza un PNG de terreno con una máscara mal dibujada', () => {
    const sourcePng = PNG.sync.read(
      readFileSync(join(defaultRoot, 'assets/generated/tilesets/caribbean-terrain-v002.png')),
    );
    const sourceMetadata = JSON.parse(
      readFileSync(
        join(defaultRoot, 'assets/generated/tilesets/caribbean-terrain-v002.json'),
        'utf8',
      ),
    );
    const mutatedPng = PNG.sync.read(PNG.sync.write(sourcePng));
    const family = sourceMetadata.families[0];
    const column = family.maskColumns['15'];
    const index = ((family.row * 16 + 0) * mutatedPng.width + column * 16 + 8) * 4;
    mutatedPng.data[index + 3] = 0;
    const metadata = { ...structuredClone(sourceMetadata), image: 'sample.png' };
    withFixture(
      {
        pngBytes: PNG.sync.write(mutatedPng),
        metadata,
        asset: {
          width: 320,
          height: 240,
          grid: { columns: 20, rows: 15, cellWidth: 16, cellHeight: 16 },
          frames: 15,
        },
        record: { kind: 'sprite-sheet' },
      },
      (result) => {
        expect(result.errors.some((error) => error.includes('debe conservar el borde norte'))).toBe(
          true,
        );
      },
    );
  });

  it('detecta archivos huérfanos en assets/generated y desajustes con el registro', () => {
    withFixture({ files: { 'assets/generated/props/orphan.png': 'residuo' } }, (result) => {
      expect(result.errors.some((error) => error.includes('Archivo huérfano'))).toBe(true);
    });
    withFixture({ record: { sha256: 'b'.repeat(64) } }, (result) => {
      expect(result.errors.some((error) => error.includes('Hash del registro no coincide'))).toBe(
        true,
      );
    });
    withFixture({ record: { integrationStatus: 'integrated' } }, (result) => {
      expect(
        result.errors.some((error) => error.includes('Estado de integración del registro')),
      ).toBe(true);
    });
  });
});

describe('validador de assets — aceptación visual del titular', () => {
  const approvedAsset = {
    assetId: 'sample-asset',
    file: 'assets/generated/props/sample.png',
    sha256: undefined,
    provider: 'procedural-png',
    provenance: 'Arte original de prueba sin terceros.',
    reviewedBy: 'Lean031110',
    reviewedAt: '2026-12-26',
    status: 'accepted-for-mvp',
    scope: 'Aceptación visual provisional V0.1; no aprueba derechos ni distribución.',
    source: {
      kind: 'github-pull-request-comment',
      pullRequest: 122,
      commentId: 8097483198,
      url: 'https://github.com/Lean031110/NEMESIS_Cuba/pull/122#issuecomment-8097483198',
    },
  };
  function approvedFixture(overrides = {}) {
    const root = makeFixture({});
    const manifestPath = join(root, 'tools/assets-gallery/manifest.json');
    const registryPath = join(root, 'tools/world-content/content/assets/registry.json');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    const registry = JSON.parse(readFileSync(registryPath, 'utf8'));
    const approval = {
      ...approvedAsset,
      sha256: manifest.assets[0].sha256,
      ...(overrides.approval ?? {}),
    };
    const record = {
      ...readOwnerApprovals(root),
      approvals: overrides.approvals ?? [approval],
      ...(overrides.record ?? {}),
    };
    writeFileSync(join(root, 'tools/assets-gallery/owner-approvals.json'), JSON.stringify(record));
    if (overrides.manifestAsset) Object.assign(manifest.assets[0], overrides.manifestAsset);
    if (overrides.recordEntry) Object.assign(registry.assets[0], overrides.recordEntry);
    const warnings = syncOwnerVisualReview({ manifest, registry, root, record });
    writeFileSync(manifestPath, JSON.stringify(manifest));
    writeFileSync(registryPath, JSON.stringify(registry));
    return { root, manifest, registry, record, warnings };
  }

  it('el repositorio real conserva los 8 atlas aceptados y excluye SVG y placeholders', () => {
    const manifest = JSON.parse(
      readFileSync(join(defaultRoot, 'tools/assets-gallery/manifest.json'), 'utf8'),
    );
    const registry = JSON.parse(
      readFileSync(join(defaultRoot, 'tools/world-content/content/assets/registry.json'), 'utf8'),
    );
    const approved = manifest.assets.filter((asset) => asset.ownerVisualReview);
    expect(approved.map((asset) => asset.id).sort()).toEqual(
      [
        'buildings-community-v002',
        'characters-citizens-v002',
        'effects-ambient-v001',
        'interiors-furniture-v001',
        'props-urban-v002',
        'terrain-caribbean-v002',
        'ui-icons-v001',
        'vehicles-cuban-v001',
      ].sort(),
    );
    for (const asset of approved) {
      expect(asset.ownerVisualReview.status).toBe('accepted-for-mvp');
      expect(asset.ownerVisualReview.reviewedBy).toBe('Lean031110');
      expect(asset.ownerVisualReview.reviewedAt).toBe('2026-12-26');
      expect(asset.ownerVisualReview.commentUrl).toBe(
        'https://github.com/Lean031110/NEMESIS_Cuba/pull/122#issuecomment-8097483198',
      );
      expect(asset.ownerVisualReview.sha256).toBe(asset.sha256);
      // La aceptación visual no es evidencia de derechos. Los atlas maestros
      // sin grant siguen en draft; los integrados solo se aprueban por el
      // registro de derechos, nunca por ownerVisualReview.
      if (asset.status === 'approved') {
        expect(asset.licenseStatus).toBe('rights-cleared');
        expect(asset.distributionReady).toBe(true);
        expect(asset.licenseEvidence?.schema).toBe('nemesis.asset-rights-evidence/1');
      } else {
        expect(asset.status).toBe('draft');
        expect(asset.distributionReady).toBe(false);
        expect(asset.licenseStatus).toBe('owner-review-required');
      }
    }
    for (const id of ['characters-citizens-v002', 'effects-ambient-v001', 'ui-icons-v001']) {
      const asset = approved.find((item) => item.id === id);
      expect(asset.status).toBe('draft');
      expect(asset.licenseStatus).toBe('owner-review-required');
      expect(asset.distributionReady).toBe(false);
    }
    for (const asset of manifest.assets.filter((item) => item.path.endsWith('.svg'))) {
      expect(asset.ownerVisualReview ?? null).toBe(null);
    }
    const placeholders = registry.assets.filter((entry) => entry.kind === 'code-drawn-placeholder');
    expect(placeholders.length).toBe(20);
    for (const entry of placeholders) expect(entry.ownerVisualReview ?? null).toBe(null);
    expect(validateRepository(defaultRoot).errors).toEqual([]);
  });

  it('acepta una aprobación válida y la conserva al regenerar si el hash no cambia', () => {
    const { root, manifest, registry, record } = approvedFixture();
    try {
      expect(manifest.assets[0].ownerVisualReview.status).toBe('accepted-for-mvp');
      expect(registry.assets[0].ownerVisualReview.status).toBe('accepted-for-mvp');
      expect(validateRepository(root).errors).toEqual([]);
      // Regeneración del productor: se reconstruyen las fichas sin el metadato
      // y se vuelve a sincronizar contra el mismo hash y procedencia.
      for (const asset of manifest.assets) delete asset.ownerVisualReview;
      for (const entry of registry.assets) delete entry.ownerVisualReview;
      const warnings = syncOwnerVisualReview({ manifest, registry, root, record });
      expect(warnings).toEqual([]);
      expect(manifest.assets[0].ownerVisualReview.status).toBe('accepted-for-mvp');
      expect(registry.assets[0].ownerVisualReview.status).toBe('accepted-for-mvp');
      writeFileSync(join(root, 'tools/assets-gallery/manifest.json'), JSON.stringify(manifest));
      writeFileSync(
        join(root, 'tools/world-content/content/assets/registry.json'),
        JSON.stringify(registry),
      );
      expect(validateRepository(root).errors).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('invalida la aceptación si cambia el hash o falta el archivo', () => {
    const changed = approvedFixture({ approval: { sha256: 'b'.repeat(64) } });
    try {
      expect(changed.manifest.assets[0].ownerVisualReview).toBe(undefined);
      const errors = validateRepository(changed.root).errors;
      expect(errors.some((error) => error.includes('SHA-256 cambió'))).toBe(true);
      expect(errors.some((error) => error.includes('Aceptación visual invalidada'))).toBe(true);
    } finally {
      rmSync(changed.root, { recursive: true, force: true });
    }
    const changedContent = approvedFixture();
    try {
      writeFileSync(
        join(changedContent.root, changedContent.manifest.assets[0].path),
        fixturePng() + 'x',
      );
      const errors = validateRepository(changedContent.root).errors;
      expect(errors.some((error) => error.includes('SHA-256 cambió'))).toBe(true);
    } finally {
      rmSync(changedContent.root, { recursive: true, force: true });
    }
    const missing = approvedFixture();
    try {
      rmSync(join(missing.root, missing.manifest.assets[0].path));
      const errors = validateRepository(missing.root).errors;
      expect(errors.some((error) => error.includes('no existe'))).toBe(true);
      expect(errors.some((error) => error.includes('Aceptación visual invalidada'))).toBe(true);
    } finally {
      rmSync(missing.root, { recursive: true, force: true });
    }
  });

  it('invalida la aceptación si cambia la procedencia y no la aplica al manifiesto', () => {
    const { root, manifest, registry } = approvedFixture();
    try {
      manifest.assets[0].provenance = 'Procedencia distinta.';
      registry.assets[0].ownerVisualReview = manifest.assets[0].ownerVisualReview;
      writeFileSync(join(root, 'tools/assets-gallery/manifest.json'), JSON.stringify(manifest));
      writeFileSync(
        join(root, 'tools/world-content/content/assets/registry.json'),
        JSON.stringify(registry),
      );
      const errors = validateRepository(root).errors;
      expect(errors.some((error) => error.includes('procedencia cambió'))).toBe(true);
      expect(errors.some((error) => error.includes('Aceptación visual invalidada'))).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('rechaza aprobaciones de recursos no autorizados y metadatos sin aprobación', () => {
    const unknown = approvedFixture({
      approvals: [
        {
          ...approvedAsset,
          sha256: 'a'.repeat(64),
          assetId: 'prefab-vivienda-economy',
          file: 'assets/generated/prefabs/prefab.png',
        },
      ],
    });
    try {
      const errors = validateRepository(unknown.root).errors;
      expect(errors.some((error) => error.includes('recurso no autorizado'))).toBe(true);
    } finally {
      rmSync(unknown.root, { recursive: true, force: true });
    }
    const svg = approvedFixture();
    try {
      // SVG histórico: el archivo cambia a SVG y tampoco puede recibir aceptación.
      const svgText = '<svg viewBox="0 0 16 16"></svg>';
      const svgPath = 'assets/generated/props/sample.svg';
      const svgSha = createHash('sha256').update(svgText).digest('hex');
      rmSync(join(svg.root, 'assets/generated/props/sample.png'));
      writeFileSync(join(svg.root, svgPath), svgText);
      Object.assign(svg.manifest.assets[0], {
        path: svgPath,
        metadataPath: null,
        format: 'SVG',
        sha256: svgSha,
        ownerVisualReview: { status: 'accepted-for-mvp' },
      });
      Object.assign(svg.registry.assets[0], {
        file: svgPath,
        sha256: svgSha,
        ownerVisualReview: { status: 'accepted-for-mvp' },
      });
      const approvalRecord = {
        ...svg.record,
        approvals: [{ ...svg.record.approvals[0], file: svgPath, sha256: svgSha }],
      };
      writeFileSync(
        join(svg.root, 'tools/assets-gallery/manifest.json'),
        JSON.stringify(svg.manifest),
      );
      writeFileSync(
        join(svg.root, 'tools/world-content/content/assets/registry.json'),
        JSON.stringify(svg.registry),
      );
      writeFileSync(
        join(svg.root, 'tools/assets-gallery/owner-approvals.json'),
        JSON.stringify(approvalRecord),
      );
      const errors = validateRepository(svg.root).errors;
      expect(errors.some((error) => error.includes('SVG histórico o placeholder'))).toBe(true);
    } finally {
      rmSync(svg.root, { recursive: true, force: true });
    }
    const stale = approvedFixture();
    try {
      stale.manifest.assets[0].ownerVisualReview = { status: 'accepted-for-mvp' };
      writeFileSync(
        join(stale.root, 'tools/assets-gallery/manifest.json'),
        JSON.stringify(stale.manifest),
      );
      const errors = validateRepository(stale.root).errors;
      expect(errors.some((error) => error.includes('no sincronizado en el manifiesto'))).toBe(true);
    } finally {
      rmSync(stale.root, { recursive: true, force: true });
    }
  });
});

describe('validador de atlas — máscaras, frames, pivotes y huellas', () => {
  const terrainPng = PNG.sync.read(
    readFileSync(join(defaultRoot, 'assets/generated/tilesets/caribbean-terrain-v002.png')),
  );
  const terrainMetadata = () =>
    JSON.parse(
      readFileSync(
        join(defaultRoot, 'assets/generated/tilesets/caribbean-terrain-v002.json'),
        'utf8',
      ),
    );

  it('acepta el terreno real y falla si faltan máscaras o están fuera de rango', () => {
    expect(validateAtlasMetadata(terrainMetadata(), terrainPng)).toEqual([]);

    const missing = terrainMetadata();
    delete missing.families[0].maskColumns['15'];
    expect(
      validateAtlasMetadata(missing, terrainPng).some((error) =>
        error.includes('exactamente las máscaras 0-15'),
      ),
    ).toBe(true);

    const outOfRange = terrainMetadata();
    outOfRange.families[0].maskColumns['0'] = 25;
    expect(
      validateAtlasMetadata(outOfRange, terrainPng).some((error) =>
        error.includes('columna fuera de rango'),
      ),
    ).toBe(true);

    const badRow = terrainMetadata();
    badRow.families[0].row = 99;
    expect(
      validateAtlasMetadata(badRow, terrainPng).some((error) =>
        error.includes('fila fuera de rango'),
      ),
    ).toBe(true);

    const badBits = terrainMetadata();
    badBits.maskBits = { north: 2, east: 1, south: 4, west: 8 };
    expect(
      validateAtlasMetadata(badBits, terrainPng).some((error) => error.includes('maskBits')),
    ).toBe(true);
  });

  it('rechaza columnas repetidas, contenido duplicado y máscaras mal dibujadas', () => {
    const repeated = terrainMetadata();
    repeated.families[0].maskColumns['1'] = repeated.families[0].maskColumns['0'];
    const repeatedErrors = validateAtlasMetadata(repeated, terrainPng);
    expect(repeatedErrors.some((error) => error.includes('repetida'))).toBe(true);
    expect(repeatedErrors.some((error) => error.includes('idéntica en contenido'))).toBe(true);

    // La máscara 0 apunta a la columna de la máscara 1: el borde norte no coincide.
    const wrongPixels = terrainMetadata();
    wrongPixels.families[0].maskColumns['0'] = wrongPixels.families[0].maskColumns['1'];
    const pixelErrors = validateAtlasMetadata(wrongPixels, terrainPng);
    expect(pixelErrors.some((error) => error.includes('borde norte'))).toBe(true);
  });

  it('valida anclas, huellas, pivotes y límites de frames contra la celda real', () => {
    const propsPng = PNG.sync.read(
      readFileSync(join(defaultRoot, 'assets/generated/props/urban-props-v002.png')),
    );
    const props = JSON.parse(
      readFileSync(join(defaultRoot, 'assets/generated/props/urban-props-v002.json'), 'utf8'),
    );
    expect(validateAtlasMetadata(props, propsPng)).toEqual([]);

    const badAnchor = structuredClone(props);
    badAnchor.frames[0].anchor = { x: 99, y: 99 };
    expect(
      validateAtlasMetadata(badAnchor, propsPng).some((error) => error.includes('anchor fuera')),
    ).toBe(true);

    const badFootprint = structuredClone(props);
    badFootprint.frames[0].footprint = { width: 999, height: 999 };
    expect(
      validateAtlasMetadata(badFootprint, propsPng).some((error) =>
        error.includes('footprint inválida'),
      ),
    ).toBe(true);

    const badFrame = structuredClone(props);
    badFrame.frames[0] = { ...badFrame.frames[0], frame: 999 };
    expect(
      validateAtlasMetadata(badFrame, propsPng).some((error) =>
        error.includes('frame fuera de rango'),
      ),
    ).toBe(true);

    const citizensPng = PNG.sync.read(
      readFileSync(join(defaultRoot, 'assets/generated/characters/citizens-atlas-v002.png')),
    );
    const citizens = JSON.parse(
      readFileSync(
        join(defaultRoot, 'assets/generated/characters/citizens-atlas-v002.json'),
        'utf8',
      ),
    );
    expect(validateAtlasMetadata(citizens, citizensPng)).toEqual([]);
    const badPivot = structuredClone(citizens);
    badPivot.pivot = { x: 99, y: 99 };
    expect(
      validateAtlasMetadata(badPivot, citizensPng).some((error) => error.includes('pivot fuera')),
    ).toBe(true);
    const badLayout = structuredClone(citizens);
    badLayout.frameLayout.idle = [0, 99];
    expect(
      validateAtlasMetadata(badLayout, citizensPng).some((error) =>
        error.includes('columna inválida'),
      ),
    ).toBe(true);
  });
});

describe('autorización de derechos del titular', () => {
  function fixture() {
    const root = mkdtempSync(join(tmpdir(), 'nemesis-owner-rights-'));
    const file = 'assets/generated/test-rights.png';
    const fullPath = join(root, file);
    mkdirSync(dirname(fullPath), { recursive: true });
    const bytes = Buffer.from('procedural-png-fixture');
    writeFileSync(fullPath, bytes);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const provenance =
      'Arte original por código determinista (formas y paletas propias del proyecto). Sin descargas ni recursos de terceros.';
    const record = {
      schema: 'nemesis.owner-rights-authorizations/1',
      authorizationId: 'NEMESIS-ASSET-RIGHTS-TEST',
      holder: { githubLogin: 'Lean031110', repositoryOwner: true },
      authorizedAt: '2026-12-30',
      authorizationType: 'express-owner-rights-grant',
      licenseId: 'LicenseRef-Nemesis-Cuba-Assets-1.0',
      authorizationSource: {
        kind: 'github-pull-request-comment',
        repository: 'Lean031110/NEMESIS_Cuba',
        pullRequest: 122,
        commentId: 8236571736,
        url: 'https://github.com/Lean031110/NEMESIS_Cuba/pull/122#issuecomment-8236571736',
      },
      scope: 'Uso integrado exclusivamente en el juego oficial.',
      permissions: ['Integrar en el juego oficial.'],
      restrictions: ['No redistribuir de forma independiente.'],
      assets: [
        {
          assetId: 'test-rights',
          file,
          format: 'PNG',
          sha256,
          provider: 'procedural-png',
          provenance,
          integrationStatus: 'integrated',
          validationStatus: 'validated',
          rightsStatus: 'rights-cleared',
          distributionReady: true,
        },
      ],
    };
    const asset = {
      id: 'test-rights',
      path: file,
      format: 'PNG',
      sha256,
      provider: 'procedural-png',
      provenance,
      integrationStatus: 'integrated',
      validationStatus: 'validated',
      status: 'draft',
      licenseStatus: 'owner-review-required',
      distributionReady: false,
    };
    const entry = {
      assetId: 'test-rights',
      file,
      sha256,
      integrationStatus: 'integrated',
      validationStatus: 'validated',
      status: 'draft',
      licenseStatus: 'owner-review-required',
      distributionReady: false,
    };
    return {
      root,
      fullPath,
      record,
      manifest: { assets: [asset] },
      registry: { assets: [entry] },
      asset,
      entry,
    };
  }

  it('aplica el grant solo a recursos integrados y lo revoca al cambiar archivo o estado', () => {
    const f = fixture();
    const currentHashes = () =>
      new Map([
        [
          'test-rights',
          createHash('sha256').update(readFileSync(f.fullPath)).digest('hex'),
        ],
      ]);
    try {
      expect(validateOwnerRightsAuthorizationsShape(f.record)).toEqual([]);
      expect(
        syncOwnerRightsAuthorization({
          manifest: f.manifest,
          registry: f.registry,
          root: f.root,
          record: f.record,
          actualHashes: currentHashes(),
        }),
      ).toEqual([]);
      expect(f.asset.licenseStatus).toBe('rights-cleared');
      expect(f.entry.licenseStatus).toBe('rights-cleared');
      expect(f.asset.status).toBe('approved');
      expect(f.asset.distributionReady).toBe(true);
      expect(f.asset.licenseEvidence.schema).toBe('nemesis.asset-rights-evidence/1');
      expect(f.entry.licenseEvidence).toEqual(f.asset.licenseEvidence);

      f.asset.integrationStatus = 'not-integrated';
      f.entry.integrationStatus = 'not-integrated';
      const revoked = syncOwnerRightsAuthorization({
        manifest: f.manifest,
        registry: f.registry,
        root: f.root,
        record: f.record,
        actualHashes: currentHashes(),
      });
      expect(revoked.some((warning) => warning.includes('no está integrado'))).toBe(true);
      expect(f.asset.licenseStatus).toBe('owner-review-required');
      expect(f.asset.licenseEvidence).toBe(null);

      f.asset.integrationStatus = 'integrated';
      f.entry.integrationStatus = 'integrated';
      writeFileSync(f.fullPath, Buffer.from('changed'));
      const changed = syncOwnerRightsAuthorization({
        manifest: f.manifest,
        registry: f.registry,
        root: f.root,
        record: f.record,
        actualHashes: currentHashes(),
      });
      expect(changed.some((warning) => warning.includes('SHA-256 real cambió'))).toBe(true);
      expect(f.asset.licenseStatus).toBe('owner-review-required');
      expect(f.entry.licenseStatus).toBe('owner-review-required');
      expect(f.asset.distributionReady).toBe(false);
    } finally {
      rmSync(f.root, { recursive: true, force: true });
    }
  });

  it('rechaza grants parciales, fuentes no canónicas y hashes inválidos', () => {
    const f = fixture();
    try {
      const partial = structuredClone(f.record);
      partial.assets[0].integrationStatus = 'partially-integrated';
      expect(validateOwnerRightsAuthorizationsShape(partial)).toContain(
        'owner-rights: test-rights no está integrado',
      );
      const badSource = structuredClone(f.record);
      badSource.authorizationSource.url = 'https://example.com/comment';
      expect(validateOwnerRightsAuthorizationsShape(badSource)).toContain(
        'owner-rights: fuente de autorización GitHub inválida',
      );
      const badHash = structuredClone(f.record);
      badHash.assets[0].sha256 = 'abc';
      expect(validateOwnerRightsAuthorizationsShape(badHash)).toContain(
        'owner-rights: test-rights con SHA-256 inválido',
      );
    } finally {
      rmSync(f.root, { recursive: true, force: true });
    }
  });
});
