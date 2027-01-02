import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  BUILDING_PARTS,
  buildBuilding,
  isBuildable,
  validateBuildingConfig,
} from '../src/building.mjs';
import { encodePng } from '../src/png.mjs';
import { analyzePng } from '../src/analyze.mjs';

function baseConfig(overrides = {}) {
  return {
    building_type: 'residential',
    class: 'FAMILY',
    architecture: 'cuban_colonial',
    floors: 2,
    roof: 'red_tiles',
    balcony: true,
    columns: true,
    wall_palette: 'warm_cuban',
    terrace: false,
    stairs: false,
    chimney: true,
    door: 'wood',
    windows: 'colonial_shutters',
    decor: ['plants'],
    ...overrides,
  };
}

function codes(config) {
  return validateBuildingConfig(config).map((entry) => entry.code);
}

test('una configuración coherente genera un edificio válido', () => {
  const result = buildBuilding(baseConfig());
  assert.equal(result.ok, true);
  assert.deepEqual(result.findings, []);
  assert.ok(result.image.width > 0);
  assert.deepEqual(result.anchor, [Math.floor(result.image.width / 2), result.image.height]);
  const analysis = analyzePng(encodePng(result.image), { category: 'building' });
  assert.equal(analysis.ok, true, `${analysis.findings.map((entry) => entry.code)}`);
  assert.ok(analysis.stats.uniqueColors > 4);
});

test('la generación es determinista para la misma configuración y semilla', () => {
  const a = buildBuilding(baseConfig(), { seed: 'habana' });
  const b = buildBuilding(baseConfig(), { seed: 'habana' });
  assert.deepEqual(Buffer.from(encodePng(a.image)), Buffer.from(encodePng(b.image)));
  const c = buildBuilding(baseConfig({ wall_palette: 'ocres' }), { seed: 'habana' });
  assert.notDeepEqual(Buffer.from(encodePng(a.image)), Buffer.from(encodePng(c.image)));
});

test('declara los módulos usados según la configuración', () => {
  const result = buildBuilding(baseConfig({ terrace: false }));
  for (const part of [
    'facade',
    'wall',
    'roof',
    'window',
    'door',
    'balcony',
    'columns',
    'chimney',
    'decoration',
  ]) {
    assert.ok(result.parts.includes(part), `falta ${part}`);
  }
  assert.ok(!result.parts.includes('stairs'));
  for (const part of result.parts) assert.ok(BUILDING_PARTS.includes(part));
});

test('rechaza combinaciones arquitectónicamente absurdas', () => {
  assert.ok(
    codes(baseConfig({ balcony: true, floors: 1 })).includes('BALCONY_WITHOUT_UPPER_FLOOR'),
  );
  assert.ok(
    codes(baseConfig({ terrace: true, roof: 'red_tiles' })).includes('TERRACE_WITHOUT_FLAT_ROOF'),
  );
  assert.ok(
    codes(baseConfig({ chimney: true, roof: 'flat_terrace' })).includes('CHIMNEY_ON_FLAT_ROOF'),
  );
  assert.ok(
    codes(baseConfig({ columns: true, architecture: 'rural_bungalow' })).includes(
      'COLUMNS_ON_BUNGALOW',
    ),
  );
  assert.ok(codes(baseConfig({ class: 'ECONOMY', floors: 2 })).includes('ECONOMY_WITH_TWO_FLOORS'));
  assert.ok(
    codes(baseConfig({ building_type: 'institutional', balcony: true })).includes(
      'INSTITUTION_WITH_BALCONY',
    ),
  );
  assert.equal(isBuildable(baseConfig({ balcony: false, floors: 1, columns: false })), true);
});

test('un edificio inválido no devuelve imagen ni ancla', () => {
  const result = buildBuilding(baseConfig({ floors: 9 }));
  assert.equal(result.ok, false);
  assert.equal(result.image, null);
  assert.equal(result.anchor, null);
  assert.equal(result.parts.length, 0);
});

test('los avisos no bloquean', () => {
  const config = baseConfig({ columns: false });
  const findings = validateBuildingConfig(config);
  assert.ok(findings.some((entry) => entry.code === 'COLONIAL_PORTAL_MISSING_COLUMNS'));
  assert.ok(findings.every((entry) => entry.severity === 'warning'));
  assert.equal(isBuildable(config), true);
});

test('las variantes de techo cambian la silueta', () => {
  const tiles = encodePng(
    buildBuilding(baseConfig({ roof: 'red_tiles', chimney: true, terrace: false })).image,
  );
  const terrace = encodePng(
    buildBuilding(
      baseConfig({ roof: 'flat_terrace', chimney: false, terrace: true, balcony: true }),
    ).image,
  );
  const zinc = encodePng(
    buildBuilding(baseConfig({ roof: 'zinc_sheet', chimney: true, architecture: 'cuban_modern' }))
      .image,
  );
  assert.notDeepEqual(tiles, terrace);
  assert.notDeepEqual(tiles, zinc);
  assert.notDeepEqual(terrace, zinc);
});
