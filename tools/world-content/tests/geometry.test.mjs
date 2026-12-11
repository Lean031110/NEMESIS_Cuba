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

const rect = { x: 10, y: 20, width: 100, height: 50 };

test('pointInsideRect includes the border and rejects outside points', () => {
  assert.equal(pointInsideRect({ x: 10, y: 20 }, rect), true);
  assert.equal(pointInsideRect({ x: 110, y: 70 }, rect), true);
  assert.equal(pointInsideRect({ x: 9.999, y: 20 }, rect), false);
  assert.equal(pointInsideRect({ x: 10, y: 70.001 }, rect), false);
});

test('rectInsideRect and rectContains agree', () => {
  const inner = { x: 20, y: 30, width: 10, height: 10 };
  assert.equal(rectInsideRect(inner, rect), true);
  assert.equal(rectContains(rect, inner), true);
  assert.equal(rectInsideRect(rect, inner), false);
  assert.equal(rectInsideRect({ x: 5, y: 20, width: 10, height: 10 }, rect), false);
});

test('rectOverlap returns the shared area and zero for touching rectangles', () => {
  assert.equal(rectOverlap(rect, rect), 100 * 50);
  assert.equal(rectOverlap({ x: 60, y: 20, width: 100, height: 50 }, rect), 50 * 50);
  assert.equal(
    rectOverlap({ x: 110, y: 20, width: 10, height: 10 }, rect),
    0,
    'touching edges do not overlap',
  );
  assert.equal(rectOverlap({ x: 0, y: 0, width: 5, height: 5 }, rect), 0);
});

test('inflate grows both representations of a shape', () => {
  assert.deepEqual(inflate(rect, 1), { x: 9, y: 19, width: 102, height: 52 });
  assert.deepEqual(
    inflate(
      [
        { x: 0, y: 0 },
        { x: 10, y: 20 },
      ],
      1,
    ),
    { x: -1, y: -1, width: 12, height: 22 },
  );
});

test('shapeCenter handles polygons and rectangles', () => {
  assert.deepEqual(shapeCenter(rect), { x: 60, y: 45 });
  assert.deepEqual(
    shapeCenter([
      { x: 0, y: 0 },
      { x: 10, y: 20 },
    ]),
    { x: 5, y: 10 },
  );
});

test('featurePoints expands rectangles to corners and keeps polygons', () => {
  assert.equal(featurePoints(rect).length, 4);
  assert.deepEqual(
    featurePoints([
      { x: 1, y: 2 },
      { x: 3, y: 4 },
    ]),
    [
      { x: 1, y: 2 },
      { x: 3, y: 4 },
    ],
  );
  assert.deepEqual(featurePoints(null), []);
});
