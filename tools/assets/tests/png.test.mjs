import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  PngError,
  alphaBounds,
  createImage,
  cropImage,
  dHash,
  decodePng,
  encodePng,
  getPixel,
  hammingDistance,
  readHeader,
  scaleNearest,
  setPixel,
  sha256,
} from '../src/png.mjs';

function sprite(width = 16, height = 16) {
  const image = createImage(width, height);
  for (let y = 4; y < 12; y += 1) {
    for (let x = 4; x < 12; x += 1) setPixel(image, x, y, [220, 150, 90, 255]);
  }
  return image;
}

test('codificar y decodificar conserva píxeles y cabecera', () => {
  const image = sprite();
  const buffer = encodePng(image);
  const decoded = decodePng(buffer);
  assert.equal(decoded.width, 16);
  assert.equal(decoded.height, 16);
  assert.deepEqual(getPixel(decoded.image, 6, 6), [220, 150, 90, 255]);
  assert.deepEqual(getPixel(decoded.image, 0, 0), [0, 0, 0, 0]);
  assert.equal(decoded.header.colorType, 6);
});

test('readHeader devuelve dimensiones sin decodificar', () => {
  const header = readHeader(encodePng(createImage(8, 4, [1, 2, 3, 255])));
  assert.equal(header.width, 8);
  assert.equal(header.height, 4);
  assert.equal(header.bitDepth, 8);
});

test('detecta firma ausente y CRC corrupto', () => {
  assert.throws(
    () => decodePng(Buffer.from('no es un png')),
    (error) => {
      assert.ok(error instanceof PngError);
      assert.equal(error.code, 'INVALID_PNG_SIGNATURE');
      return true;
    },
  );
  const buffer = encodePng(sprite());
  const corrupted = Buffer.from(buffer);
  corrupted[40] = corrupted[40] ^ 0xff;
  assert.throws(
    () => decodePng(corrupted),
    (error) => {
      assert.ok(error instanceof PngError);
      assert.equal(error.code, 'INVALID_PNG_CRC');
      return true;
    },
  );
});

test('alphaBounds localiza el contenido y detecta imágenes vacías', () => {
  assert.deepEqual(alphaBounds(sprite()), { x: 4, y: 4, width: 8, height: 8 });
  assert.equal(alphaBounds(createImage(4, 4)), null);
});

test('cropImage recorta sin remuestrear', () => {
  const cropped = cropImage(sprite(), { x: 4, y: 4, width: 8, height: 8 });
  assert.equal(cropped.width, 8);
  assert.deepEqual(getPixel(cropped, 0, 0), [220, 150, 90, 255]);
  assert.deepEqual(getPixel(cropped, 7, 7), [220, 150, 90, 255]);
});

test('scaleNearest exige factor entero y replica píxeles', () => {
  const scaled = scaleNearest(sprite(), 2);
  assert.equal(scaled.width, 32);
  assert.deepEqual(getPixel(scaled, 8, 8), [220, 150, 90, 255]);
  assert.throws(() => scaleNearest(sprite(), 1.5), /entero/);
  assert.throws(() => scaleNearest(sprite(), 0), /entero/);
});

test('dHash es estable y la distancia de Hamming discrimina', () => {
  const first = encodePng(sprite());
  const second = encodePng(sprite());
  assert.equal(dHash(decodePng(first).image), dHash(decodePng(second).image));

  const stripes = createImage(16, 16);
  for (let y = 0; y < 16; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      const bright = x < 8;
      setPixel(stripes, x, y, bright ? [240, 240, 240, 255] : [16, 16, 16, 255]);
    }
  }
  const gradient = createImage(16, 16);
  for (let y = 0; y < 16; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      const level = Math.round((x / 15) * 255);
      setPixel(gradient, x, y, [level, level, level, 255]);
    }
  }
  const distance = hammingDistance(dHash(stripes), dHash(gradient));
  assert.ok(distance > 6, `distancia esperada > 6, recibida ${distance}`);
  assert.equal(hammingDistance('00', '00'), 0);
  assert.equal(hammingDistance('00', '0f'), 4);
  assert.equal(hammingDistance('00', '000'), Number.POSITIVE_INFINITY);
});

test('sha256 identifica el contenido exacto', () => {
  assert.equal(sha256(Buffer.from('a')), sha256(Buffer.from('a')));
  assert.notEqual(sha256(Buffer.from('a')), sha256(Buffer.from('b')));
});
