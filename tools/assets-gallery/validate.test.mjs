import assert from 'node:assert/strict';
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
      assets: [{
        assetId: 'sample-asset',
        kind: 'sprite-sheet',
        author: 'Lean031110',
        originUrl: 'https://github.com/Lean031110/NEMESIS_Cuba',
        license,
        file: 'assets/generated/sample.png',
        sha256: null,
        status: 'draft',
      }],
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
      assets: [{
        assetId: 'sample-asset',
        kind: 'sprite-sheet',
        author: 'Lean031110',
        originUrl: 'https://github.com/Lean031110/NEMESIS_Cuba',
        license,
        file: 'assets/generated/sample.png',
        sha256: null,
        status: 'draft',
      }],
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
