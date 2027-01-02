import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  TERRAIN_MATERIALS,
  buildTerrainSet,
  generateTerrainTile,
  generateTerrainVariants,
  generateTransition,
  maskFromNeighbors,
} from '../src/terrain.mjs';
import { encodePng, alphaBounds, getPixel } from '../src/png.mjs';
import { analyzePng } from '../src/analyze.mjs';

function png(image) {
  return encodePng(image);
}

test('la misma semilla genera exactamente el mismo tile', () => {
  const a = generateTerrainTile({ material: 'grass', variant: 2, seed: 'barrio' });
  const b = generateTerrainTile({ material: 'grass', variant: 2, seed: 'barrio' });
  assert.deepEqual(Buffer.from(png(a)), Buffer.from(png(b)));
});

test('semilla o variante distintas cambian el resultado', () => {
  const base = png(generateTerrainTile({ material: 'dirt', variant: 0, seed: 's1' }));
  assert.notDeepEqual(base, png(generateTerrainTile({ material: 'dirt', variant: 1, seed: 's1' })));
  assert.notDeepEqual(base, png(generateTerrainTile({ material: 'dirt', variant: 0, seed: 's2' })));
});

test('todos los materiales generan tiles opacos y válidos', () => {
  for (const material of TERRAIN_MATERIALS) {
    const image = generateTerrainTile({ material, tilePx: 16 });
    assert.equal(image.width, 16);
    assert.equal(image.height, 16);
    const analysis = analyzePng(png(image), { category: 'terrain' });
    assert.equal(analysis.ok, true, `${material}: ${analysis.findings.map((f) => f.code)}`);
    assert.equal(analysis.stats.transparentPixels, 0);
    assert.deepEqual(alphaBounds(image), { x: 0, y: 0, width: 16, height: 16 });
    assert.ok(analysis.stats.uniqueColors >= 2, `${material} debe tener textura`);
  }
});

test('las cuatro variantes son distintas entre sí', () => {
  const variants = generateTerrainVariants({ material: 'grass', variants: 4, tilePx: 16 });
  const hashes = variants.map((entry) => Buffer.from(png(entry.image)).toString('base64'));
  assert.equal(new Set(hashes).size, 4);
});

test('tilePx admite 32 sin romper la cuadrícula', () => {
  const image = generateTerrainTile({ material: 'pavement', tilePx: 32, variant: 1 });
  assert.equal(image.width, 32);
  const analysis = analyzePng(png(image), { category: 'terrain', tilePx: 32 });
  assert.equal(analysis.ok, true);
});

test('la máscara de vecinos codifica los cuatro lados', () => {
  assert.equal(maskFromNeighbors({}), 0);
  assert.equal(maskFromNeighbors({ north: true }), 1);
  assert.equal(maskFromNeighbors({ east: true }), 2);
  assert.equal(maskFromNeighbors({ south: true }), 4);
  assert.equal(maskFromNeighbors({ west: true }), 8);
  assert.equal(maskFromNeighbors({ north: true, east: true, south: true, west: true }), 15);
});

test('las transiciones son capas transparentes con borde en los lados conectados', () => {
  const north = generateTransition({ from: 'grass', to: 'dirt', mask: 1, tilePx: 16 });
  const bounds = alphaBounds(north);
  assert.ok(bounds !== null);
  assert.equal(bounds.x, 0);
  assert.equal(bounds.width, 16);
  assert.ok(bounds.y === 0, 'el borde norte empieza en la primera fila');
  assert.ok(bounds.height <= 8, 'el borde no cubre el tile entero');

  const empty = generateTransition({ from: 'grass', to: 'dirt', mask: 0, tilePx: 16 });
  assert.equal(alphaBounds(empty), null);

  const all = generateTransition({ from: 'grass', to: 'dirt', mask: 15, tilePx: 16 });
  assert.deepEqual(alphaBounds(all), { x: 0, y: 0, width: 16, height: 16 });
});

test('el tramado usa alfa binario, sin semitransparencia', () => {
  const transition = generateTransition({ from: 'sand', to: 'grass', mask: 15, tilePx: 16 });
  for (let y = 0; y < 16; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      const alpha = getPixel(transition, x, y)[3];
      assert.ok(alpha === 0 || alpha === 255, `alfa ${alpha} en ${x},${y}`);
    }
  }
});

test('el conjunto de terreno es determinista y describe el atlas', () => {
  const first = buildTerrainSet({
    materials: ['grass', 'dirt'],
    variants: 2,
    tilePx: 16,
    seed: 'x',
  });
  const second = buildTerrainSet({
    materials: ['grass', 'dirt'],
    variants: 2,
    tilePx: 16,
    seed: 'x',
  });
  assert.equal(first.tiles.length, 4);
  assert.equal(first.transitions.length, 2 * 1 * 16);
  assert.deepEqual(first.tileset, second.tileset);
  assert.deepEqual(
    first.tiles.map((entry) => Buffer.from(png(entry.image)).toString('base64')),
    second.tiles.map((entry) => Buffer.from(png(entry.image)).toString('base64')),
  );
});
