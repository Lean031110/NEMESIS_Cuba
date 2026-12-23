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
    const license = {
      id: 'LicenseRef-Nemesis-Cuba-Assets-1.0',
      version: '1.0',
      commercialUse: true,
      modification: true,
      redistribution: false,
      attribution: false,
      file: 'LICENSES/NEMESIS-CUBA-ASSET-LICENSE-1.0.md',
      scope: 'nemesis-cuba-game-only',
      embeddedDistribution: true,
      standaloneRedistribution: false,
      thirdPartyReuse: false,
      aiTraining: false,
    };
    const findings = validateAssetRegistry({
      assets: [
        {
          assetId: 'sample-asset',
          kind: 'sprite-sheet',
          author: 'Lean031110',
          originUrl: 'https://github.com/Lean031110/NEMESIS_Cuba',
          license,
          file: 'assets/generated/sample.png',
          sha256: null,
          status: 'draft',
        },
      ],
    });
    expect(findings.filter((finding) => finding.severity === 'error')).toEqual([]);
  });

  it('rechaza permitir redistribución independiente en la licencia propietaria', () => {
    const license = {
      id: 'LicenseRef-Nemesis-Cuba-Assets-1.0',
      version: '1.0',
      commercialUse: true,
      modification: true,
      redistribution: false,
      attribution: false,
      file: 'LICENSES/NEMESIS-CUBA-ASSET-LICENSE-1.0.md',
      scope: 'nemesis-cuba-game-only',
      embeddedDistribution: true,
      standaloneRedistribution: true,
      thirdPartyReuse: false,
      aiTraining: false,
    };
    const findings = validateAssetRegistry({
      assets: [
        {
          assetId: 'sample-asset',
          kind: 'sprite-sheet',
          author: 'Lean031110',
          originUrl: 'https://github.com/Lean031110/NEMESIS_Cuba',
          license,
          file: 'assets/generated/sample.png',
          sha256: null,
          status: 'draft',
        },
      ],
    });
    expect(findings.some((finding) => finding.code === 'PROJECT_ASSET_LICENSE_MISMATCH')).toBe(
      true,
    );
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
  redistribution: false,
  attribution: false,
  file: 'LICENSES/NEMESIS-CUBA-ASSET-LICENSE-1.0.md',
  scope: 'nemesis-cuba-game-only',
  embeddedDistribution: true,
  standaloneRedistribution: false,
  thirdPartyReuse: false,
  aiTraining: false,
});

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
  const pngBytes = fixturePng();
  const sha256 = createHash('sha256').update(pngBytes).digest('hex');
  const metadata = {
    schema: 'nemesis.asset-atlas/1',
    assetId: 'sample-asset',
    license: { id: LICENSE.id, version: LICENSE.version, file: LICENSE.file },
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
    provider: 'procedural-png',
    provenance: 'Arte original de prueba sin terceros.',
    sha256,
    bytes: pngBytes.length,
    licenseId: LICENSE.id,
    licenseFile: LICENSE.file,
    redistributionAllowed: false,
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
  writeFileSync(join(root, asset.metadataPath), JSON.stringify(metadata));
  writeFileSync(join(root, 'tools/assets-gallery/manifest.json'), JSON.stringify(manifest));
  writeFileSync(
    join(root, 'tools/world-content/content/assets/registry.json'),
    JSON.stringify(registry),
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
