import test from 'node:test';
import assert from 'node:assert/strict';
import {
  featurePoints,
  inflate,
  pointInsideRect,
  rectContains,
  rectInsideRect,
  rectOverlap,
  shapeCenter,
} from '../src/validator.mjs';
import { findingCodes, fixturePath, loadValidated, CATALOG_DIR } from './helpers.mjs';

test('pointInsideRect includes the boundary and rejects outside points', () => {
  const rect = { x: 10, y: 10, width: 20, height: 20 };
  assert.equal(pointInsideRect({ x: 10, y: 10 }, rect), true);
  assert.equal(pointInsideRect({ x: 30, y: 30 }, rect), true);
  assert.equal(pointInsideRect({ x: 30.001, y: 20 }, rect), false);
  assert.equal(pointInsideRect({ x: 5, y: 20 }, rect), false);
});

test('rect containment and overlap are exact at the edges', () => {
  const outer = { x: 0, y: 0, width: 100, height: 100 };
  const inner = { x: 10, y: 10, width: 20, height: 20 };
  assert.equal(rectInsideRect(inner, outer), true);
  assert.equal(rectInsideRect(outer, inner), false);
  assert.equal(rectContains(outer, inner), true);
  assert.equal(rectOverlap(inner, { x: 20, y: 20, width: 10, height: 10 }), 100);
  assert.equal(rectOverlap(inner, { x: 30, y: 0, width: 5, height: 5 }), 0, 'touching is not overlap');
});

test('feature points and centres handle rects and polylines', () => {
  const rectPoints = featurePoints({ x: 0, y: 0, width: 10, height: 4 });
  assert.equal(rectPoints.length, 4);
  assert.deepEqual(shapeCenter({ x: 0, y: 0, width: 10, height: 4 }), { x: 5, y: 2 });
  assert.deepEqual(featurePoints([{ x: 1, y: 1 }, { x: 2, y: 2 }]), [{ x: 1, y: 1 }, { x: 2, y: 2 }]);
  assert.equal(featurePoints({ nope: true }).length, 0);
  assert.deepEqual(inflate({ x: 5, y: 5, width: 1, height: 1 }, 1), { x: 4, y: 4, width: 3, height: 3 });
});

test('coordinates outside the scene are blocking errors', async () => {
  const { validation } = await loadValidated(fixturePath('out-of-bounds-coordinates'));
  assert.ok(findingCodes(validation.findings, 'error').includes('COORDINATES_OUTSIDE_SCENE'));
});

test('footprints that escape the scene are blocking errors', async () => {
  const { validation } = await loadValidated(fixturePath('bounds-outside-scene'));
  const codes = findingCodes(validation.findings, 'error');
  assert.ok(codes.includes('BOUNDS_OUTSIDE_SCENE'));
});

test('negative dimensions are rejected by both layers', async () => {
  const { validation } = await loadValidated(fixturePath('negative-dimensions'));
  const codes = findingCodes(validation.findings, 'error');
  assert.ok(codes.includes('SCHEMA'));
  assert.ok(codes.includes('NON_POSITIVE_DIMENSION'));
});

test('demo scene features stay inside their scene', async () => {
  const { loaded, validation } = await loadValidated(CATALOG_DIR);
  const codes = findingCodes(validation.findings, 'error');
  assert.ok(!codes.includes('FEATURE_OUTSIDE_SCENE'));
  assert.equal(loaded.bundle.scenes.length, 3);
  for (const scene of loaded.bundle.scenes) {
    for (const layer of scene.layers) {
      for (const feature of layer.features) {
        for (const point of featurePoints(feature.shape)) {
          assert.ok(
            pointInsideRect(point, scene.bounds),
            `${feature.id} escapes ${scene.id} with point ${JSON.stringify(point)}`,
          );
        }
      }
    }
  }
});
