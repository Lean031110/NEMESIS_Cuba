import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  VEGETATION_KINDS,
  generateVegetation,
  generateVegetationVariants,
  inspectionFor,
} from '../src/vegetation.mjs';
import { encodePng } from '../src/png.mjs';
import { analyzePng } from '../src/analyze.mjs';

test('todos los tipos generan sprites con transparencia y ancla en la base', () => {
  for (const kind of VEGETATION_KINDS) {
    const sprite = generateVegetation({ kind, variant: 0 });
    const analysis = analyzePng(encodePng(sprite.image), { category: 'vegetation' });
    assert.equal(analysis.ok, true, `${kind}: ${analysis.findings.map((f) => f.code)}`);
    assert.equal(sprite.anchor[1], sprite.image.height);
    assert.equal(sprite.anchor[0], Math.floor(sprite.image.width / 2));
    const inspection = inspectionFor(sprite);
    assert.ok(inspection.visiblePixels > 0, `${kind} no dibuja nada`);
    assert.equal(inspection.anchorAtBase, true);
  }
});

test('la misma semilla produce el mismo sprite', () => {
  const a = generateVegetation({ kind: 'palm', variant: 2, seed: 'costa' });
  const b = generateVegetation({ kind: 'palm', variant: 2, seed: 'costa' });
  assert.deepEqual(Buffer.from(encodePng(a.image)), Buffer.from(encodePng(b.image)));
});

test('las variantes de un tipo comparten lienzo y ancla pero no dibujo', () => {
  const variants = generateVegetationVariants({ kind: 'tree', variants: 4, seed: 'parque' });
  const sizes = new Set(variants.map((entry) => `${entry.image.width}x${entry.image.height}`));
  assert.equal(sizes.size, 1);
  const anchors = new Set(variants.map((entry) => entry.anchor.join(',')));
  assert.equal(anchors.size, 1);
  const pixels = new Set(
    variants.map((entry) => Buffer.from(encodePng(entry.image)).toString('base64')),
  );
  assert.equal(pixels.size, 4);
});

test('rechaza tipos desconocidos', () => {
  assert.throws(() => generateVegetation({ kind: 'dragon' }), /desconocido/);
});

test('los colores de vegetación salen de la paleta provisional', () => {
  const analysis = analyzePng(encodePng(generateVegetation({ kind: 'tree' }).image), {
    category: 'vegetation',
  });
  assert.equal(analysis.stats.palette.checked, true);
  assert.ok(
    analysis.stats.palette.offPalette === 0,
    `${analysis.stats.palette.offPalette} fuera de paleta`,
  );
});
