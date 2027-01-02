import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createImage } from '../src/png.mjs';
import {
  SHOWCASE_FORMAT,
  SHOWCASE_SIZE,
  buildShowcase,
  compositeAmbient,
} from '../src/showcase.mjs';

test('la composición reúne terreno, edificios y vegetación', () => {
  const showcase = buildShowcase({ seed: 'test-showcase' });
  assert.equal(showcase.format, SHOWCASE_FORMAT);
  assert.deepEqual(showcase.size, { ...SHOWCASE_SIZE });
  assert.equal(showcase.image.width, SHOWCASE_SIZE.width);
  const categories = new Set(showcase.placements.map((entry) => entry.category));
  assert.deepEqual([...categories].sort(), ['building', 'vegetation']);
  assert.equal(showcase.placements.filter((entry) => entry.category === 'building').length, 3);
});

test('la composición es determinista y ordena por profundidad de pie', () => {
  const first = buildShowcase({ seed: 'test-showcase' });
  const second = buildShowcase({ seed: 'test-showcase' });
  assert.deepEqual(first.placements, second.placements);
  assert.deepEqual(Buffer.from(first.image.data), Buffer.from(second.image.data));
  const depths = first.placements.map((entry) => entry.depth);
  assert.deepEqual(
    depths,
    [...depths].sort((left, right) => left - right),
  );
});

test('cada recurso queda dentro del lienzo y no tapa el suelo por completo', () => {
  const showcase = buildShowcase({ seed: 'test-showcase' });
  for (const entry of showcase.placements) {
    assert.ok(entry.x >= 0 && entry.y >= 0, `${entry.id} sale por arriba o izquierda`);
    assert.ok(entry.x + entry.width <= SHOWCASE_SIZE.width, `${entry.id} sale por la derecha`);
    assert.ok(entry.y + entry.height <= SHOWCASE_SIZE.height, `${entry.id} sale por abajo`);
  }
});

test('el tinte ambiental compone como el rectángulo de Phaser', () => {
  const image = createImage(1, 1, [200, 100, 50, 255]);
  const night = compositeAmbient(image, { color: '#141d33', alpha: 0.5 });
  assert.deepEqual([...night.data], [110, 65, 51, 255]);
  assert.deepEqual(
    [...compositeAmbient(image, { color: '#141d33', alpha: 0 }).data],
    [200, 100, 50, 255],
  );
  const transparent = createImage(1, 1);
  assert.equal(compositeAmbient(transparent, { color: '#141d33', alpha: 0.5 }).data[3], 0);
  assert.throws(() => compositeAmbient(image, { color: 'rojo', alpha: 0.5 }), /color/);
  assert.throws(() => compositeAmbient(image, { color: '#141d33', alpha: 2 }), /alpha/);
});

test('sin muestra ambiental no se inventa una imagen nocturna', () => {
  const showcase = buildShowcase({ seed: 'test-showcase' });
  assert.equal(showcase.nightImage, null);
});

test('la noche usa la muestra real y oscurece la composición', () => {
  const showcase = buildShowcase({
    seed: 'test-showcase',
    ambient: { color: '#1f2b4a', alpha: 0.5 },
  });
  const brightness = (buffer) => {
    let total = 0;
    for (let index = 0; index < buffer.length; index += 4) {
      total += buffer[index] + buffer[index + 1] + buffer[index + 2];
    }
    return total;
  };
  assert.ok(brightness(showcase.nightImage.data) < brightness(showcase.image.data));
});

test('los edificios se apoyan en la acera, no dentro del asfalto', () => {
  const showcase = buildShowcase({ seed: 'test-showcase' });
  const asphaltTop = 8 * 16;
  for (const entry of showcase.placements.filter((item) => item.category === 'building')) {
    assert.equal(entry.y + entry.height, asphaltTop, `${entry.id} no está en el borde de la acera`);
  }
});
