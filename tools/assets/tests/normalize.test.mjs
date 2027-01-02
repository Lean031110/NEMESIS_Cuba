import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildContactSheet,
  makeThumbnail,
  normalizeToContent,
  planNormalization,
  remapAnchor,
  renderContactSheetHtml,
} from '../src/normalize.mjs';
import { analyzePng } from '../src/analyze.mjs';
import { alphaBounds, createImage, encodePng, fillRect, getPixel } from '../src/png.mjs';

function analyze(image) {
  return analyzePng(encodePng(image), { category: 'prop' });
}

test('el recorte conserva píxeles y publica el desplazamiento', () => {
  const image = createImage(32, 32);
  fillRect(image, 10, 6, 8, 12, [208, 106, 90, 255]);
  const analysis = analyze(image);
  const plan = planNormalization(analysis);
  assert.equal(plan.applicable, true);
  assert.equal(plan.alreadyTight, false);
  assert.deepEqual(plan.crop, { x: 10, y: 6, width: 8, height: 12 });

  const result = normalizeToContent(analysis.image, { alphaBounds: alphaBounds(analysis.image) });
  assert.equal(result.image.width, 8);
  assert.equal(result.image.height, 12);
  assert.deepEqual(result.cropOffset, { x: 10, y: 6 });
  assert.deepEqual(getPixel(result.image, 0, 0), [208, 106, 90, 255]);
});

test('el recorte con pad añade margen transparente simétrico', () => {
  const image = createImage(32, 32);
  fillRect(image, 10, 6, 8, 12, [208, 106, 90, 255]);
  const analysis = analyze(image);
  const result = normalizeToContent(analysis.image, {
    alphaBounds: alphaBounds(analysis.image),
    padPixels: 2,
  });
  assert.equal(result.image.width, 12);
  assert.equal(result.image.height, 16);
  assert.deepEqual(result.cropOffset, { x: 8, y: 4 });
});

test('una imagen ya recortada no necesita normalización', () => {
  const image = createImage(16, 16);
  fillRect(image, 0, 0, 16, 16, [63, 163, 173, 255]);
  const analysis = analyze(image);
  const plan = planNormalization(analysis);
  assert.equal(plan.alreadyTight, true);
  assert.deepEqual(
    plan.findings.map((entry) => entry.code),
    ['NORMALIZE_NOT_NEEDED'],
  );
});

test('el ancla se reasigna al espacio recortado', () => {
  assert.deepEqual(remapAnchor([16, 32], { x: 8, y: 4 }), [8, 28]);
  assert.equal(remapAnchor(null, { x: 0, y: 0 }), null);
});

test('la miniatura nunca amplía y respeta el máximo', () => {
  const small = createImage(16, 16, [1, 2, 3, 255]);
  assert.equal(makeThumbnail(small, 256).width, 16);
  const large = createImage(100, 60, [1, 2, 3, 255]);
  const thumb = makeThumbnail(large, 40);
  assert.equal(thumb.width, 33);
  assert.equal(thumb.height, 20);
  assert.equal(makeThumbnail(createImage(1000, 500), 100).width, 100);
  assert.equal(makeThumbnail(createImage(1000, 500), 100).height, 50);
});

test('la hoja de contacto es determinista y acumula todas las celdas', () => {
  const entries = Array.from({ length: 7 }, (_, index) => ({
    assetId: `asset-${index}`,
    name: `Recurso ${index}`,
    category: 'prop',
    status: 'pending_review',
    image: createImage(16, 16, [80 + index, 100, 120, 255]),
  }));
  const sheetA = buildContactSheet(entries, { columns: 3, cell: 64, gap: 4 });
  const sheetB = buildContactSheet(entries, { columns: 3, cell: 64, gap: 4 });
  assert.equal(sheetA.width, 3 * 64 + 4 * 4);
  assert.equal(sheetA.height, 3 * 64 + 4 * 4);
  assert.deepEqual(Buffer.from(sheetA.data), Buffer.from(sheetB.data));
});

test('el índice HTML escapa contenido no confiable', () => {
  const html = renderContactSheetHtml(
    [{ assetId: '<script>x</script>', name: 'a & b', category: 'ui', status: 'approved' }],
    { title: 'Prueba' },
  );
  assert.ok(!html.includes('<script>x</script>'));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('a &amp; b'));
});
