import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyzePng, summarizeFindings } from '../src/analyze.mjs';
import { createImage, encodePng, fillRect, setPixel } from '../src/png.mjs';

function pngOf(image) {
  return encodePng(image);
}

function cleanSprite(width = 16, height = 16) {
  const image = createImage(width, height);
  fillRect(image, 4, 4, width - 8, height - 8, [63, 163, 173, 255]);
  return image;
}

function codes(result) {
  return result.findings.map((entry) => entry.code);
}

test('un sprite limpio y alineado no produce errores', () => {
  const result = analyzePng(pngOf(cleanSprite()), { category: 'prop' });
  assert.equal(result.ok, true);
  assert.deepEqual(summarizeFindings(result.findings).errors, []);
  assert.deepEqual(result.stats.alphaBounds, { x: 4, y: 4, width: 8, height: 8 });
  assert.equal(result.stats.transparentPixels, 256 - 64);
  assert.equal(result.stats.dHash.length, 16);
  assert.match(result.stats.sha256, /^[0-9a-f]{64}$/);
});

test('un fondo opaco bloquea recursos que exigen transparencia', () => {
  const opaque = createImage(16, 16, [240, 240, 240, 255]);
  fillRect(opaque, 4, 4, 8, 8, [208, 106, 90, 255]);
  const result = analyzePng(pngOf(opaque), { category: 'character' });
  assert.equal(result.ok, false);
  assert.ok(codes(result).includes('MISSING_TRANSPARENCY'));
  assert.ok(codes(result).includes('OPAQUE_BACKGROUND'));
});

test('el terreno puede ser opaco', () => {
  const ground = createImage(16, 16, [63, 163, 173, 255]);
  const result = analyzePng(pngOf(ground), { category: 'terrain' });
  assert.equal(result.ok, true);
});

test('una imagen vacía es un error', () => {
  const result = analyzePng(pngOf(createImage(16, 16)), { category: 'prop' });
  assert.equal(result.ok, false);
  assert.ok(codes(result).includes('EMPTY_IMAGE'));
});

test('detecta margen excesivo, borde y desalineación', () => {
  const image = createImage(70, 48);
  fillRect(image, 20, 12, 12, 10, [168, 201, 107, 255]);
  setPixel(image, 0, 0, [168, 201, 107, 255]);
  const result = analyzePng(pngOf(image), {
    category: 'prop',
    maxTransparentMarginPx: 1,
    tilePx: 16,
  });
  assert.ok(codes(result).includes('EXCESS_MARGIN'));
  assert.ok(codes(result).includes('SPRITE_TOUCHES_EDGE'));
  assert.ok(codes(result).includes('NOT_TILE_ALIGNED'));
});

test('detecta paleta fuera del contrato provisional y muchos colores', () => {
  const image = createImage(64, 64);
  for (let y = 0; y < 32; y += 1) {
    for (let x = 0; x < 32; x += 1) {
      setPixel(image, x, y, [x * 8, y * 8, (x + y) * 4, 255]);
    }
  }
  const result = analyzePng(pngOf(image), { category: 'terrain' });
  assert.ok(codes(result).includes('EXCESSIVE_PALETTE'));
  assert.ok(codes(result).includes('OFF_PALETTE'));
  assert.equal(result.stats.palette.checked, true);
});

test('un PNG corrupto se rechaza con código de error', () => {
  const buffer = pngOf(cleanSprite());
  buffer[40] ^= 0xff;
  const result = analyzePng(buffer, { category: 'prop' });
  assert.equal(result.ok, false);
  assert.equal(result.findings[0].code, 'INVALID_PNG_CRC');
  assert.equal(result.stats, null);
});
