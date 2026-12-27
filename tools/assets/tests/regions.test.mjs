import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  REGION_FORMAT,
  cellForPoint,
  cellKey,
  cellsInBounds,
  expandBounds,
  orderForLoading,
  planBytes,
  planRegions,
  textureBytes,
  visibleCellBounds,
  withinBudget,
} from '../src/regions.mjs';

const viewport = { width: 960, height: 640 };

test('una cámara en el origen ve las celdas que toca, no una de más', () => {
  const bounds = visibleCellBounds({
    cameraX: 0,
    cameraY: 0,
    viewportWidth: 960,
    viewportHeight: 640,
    cellPx: 512,
  });
  assert.deepEqual(bounds, { minCol: 0, maxCol: 1, minRow: 0, maxRow: 1 });
  assert.deepEqual(cellsInBounds(bounds), ['0:0', '1:0', '0:1', '1:1']);
});

test('el zoom reduce el mundo visible y por tanto las celdas necesarias', () => {
  const near = visibleCellBounds({
    cameraX: 512,
    cameraY: 512,
    viewportWidth: 960,
    viewportHeight: 640,
    zoom: 1,
    cellPx: 512,
  });
  const far = visibleCellBounds({
    cameraX: 512,
    cameraY: 512,
    viewportWidth: 960,
    viewportHeight: 640,
    zoom: 4,
    cellPx: 512,
  });
  assert.ok(far.maxCol <= near.maxCol && far.maxRow <= near.maxRow);
  assert.deepEqual(far, { minCol: 1, maxCol: 1, minRow: 1, maxRow: 1 });
});

test('las coordenadas negativas se redondean hacia abajo', () => {
  assert.deepEqual(cellForPoint(-1, -513, 512), { col: -1, row: -2 });
  assert.equal(cellKey(-1, -2), '-1:-2');
});

test('el anillo añade una corona alrededor de lo visible', () => {
  const bounds = { minCol: 0, maxCol: 1, minRow: 0, maxRow: 1 };
  assert.deepEqual(expandBounds(bounds, 1), { minCol: -1, maxCol: 2, minRow: -1, maxRow: 2 });
  assert.deepEqual(expandBounds(bounds, 0), bounds);
});

test('el plan carga solo lo que falta, cerca primero y respetando el límite por fotograma', () => {
  const plan = planRegions({
    camera: { x: 0, y: 0 },
    viewport,
    ring: 1,
    cellPx: 512,
    maxLoadsPerTick: 3,
  });
  assert.equal(plan.format, REGION_FORMAT);
  assert.equal(plan.keep.length, 16);
  assert.equal(plan.visible.length, 4);
  assert.equal(plan.load.length, 3);
  assert.equal(plan.deferred.length, 13);
  assert.deepEqual(plan.load, orderForLoading(plan.keep, { x: 0, y: 0 }, 512).slice(0, 3));
  assert.deepEqual(plan.unload, []);
});

test('el plan descarga lo que sale del anillo y conserva lo residente', () => {
  const first = planRegions({ camera: { x: 0, y: 0 }, viewport, ring: 1, maxLoadsPerTick: 100 });
  const second = planRegions({
    camera: { x: 4096, y: 0 },
    viewport,
    ring: 1,
    loaded: first.keep,
    maxLoadsPerTick: 100,
  });
  assert.equal(second.load.length, second.keep.length);
  assert.deepEqual(second.unload.sort(), [...first.keep].sort());
  const overlap = first.keep.filter((key) => second.keep.includes(key));
  assert.equal(overlap.length, 0);
  assert.deepEqual(second.deferred, []);
});

test('un plan es determinista para la misma cámara', () => {
  const options = {
    camera: { x: 700, y: 900 },
    viewport,
    ring: 2,
    cellPx: 256,
    loaded: ['3:3'],
    maxLoadsPerTick: 5,
  };
  assert.deepEqual(planRegions(options), planRegions(options));
});

test('la memoria se calcula sin comprimir y se compara con el presupuesto', () => {
  assert.equal(textureBytes(16, 16), 1024);
  const plan = planRegions({
    camera: { x: 0, y: 0 },
    viewport,
    ring: 0,
    cellPx: 512,
    maxLoadsPerTick: 100,
  });
  assert.equal(planBytes(plan.keep, 1024), 4096);
  assert.deepEqual(withinBudget(plan, { bytesPerCell: 1024, budgetBytes: 4096 }), {
    ok: true,
    bytes: 4096,
    budgetBytes: 4096,
    cells: 4,
  });
  assert.equal(withinBudget(plan, { bytesPerCell: 1024, budgetBytes: 1023 }).ok, false);
});

test('rechaza parámetros inválidos en lugar de adivinar', () => {
  assert.throws(
    () => planRegions({ camera: { x: 0, y: 0 }, viewport, maxLoadsPerTick: 0 }),
    /maxLoadsPerTick/,
  );
  assert.throws(() => planRegions({ camera: { x: 0, y: 0 } }), /viewport/);
  assert.throws(() => planRegions({ camera: { x: 0, y: 0 }, viewport, cellPx: 0 }), /cellPx/);
  assert.throws(() => visibleCellBounds({ viewportWidth: 0, viewportHeight: 10 }), /viewportWidth/);
  assert.throws(() => expandBounds({ minCol: 0, maxCol: 0, minRow: 0, maxRow: 0 }, -1), /ring/);
  assert.throws(() => textureBytes(0, 10), /width/);
});

test('un viewport que cabe exacto en N celdas no carga la N+1', () => {
  const bounds = visibleCellBounds({
    cameraX: 0,
    cameraY: 0,
    viewportWidth: 960,
    viewportHeight: 640,
    cellPx: 320,
  });
  assert.deepEqual(bounds, { minCol: 0, maxCol: 2, minRow: 0, maxRow: 1 });
});

test('la cámara negativa no pierde la celda que ocupa el borde', () => {
  const bounds = visibleCellBounds({
    cameraX: -100,
    cameraY: -100,
    viewportWidth: 960,
    viewportHeight: 640,
    cellPx: 320,
  });
  assert.deepEqual(bounds, { minCol: -1, maxCol: 2, minRow: -1, maxRow: 1 });
});

test('el plan no repite descargas ni deja celdas visibles fuera de keep', () => {
  const plan = planRegions({
    camera: { x: 0, y: 0 },
    viewport: { width: 960, height: 640 },
    cellPx: 512,
    ring: 1,
    loaded: ['0:0', '0:0', '9:9', '9:9'],
  });
  assert.deepEqual(plan.unload, ['9:9']);
  for (const cell of plan.visible) assert.ok(plan.keep.includes(cell));
});

test('un anillo negativo o fraccionario se rechaza', () => {
  const base = { camera: { x: 0, y: 0 }, viewport: { width: 100, height: 100 } };
  assert.throws(() => planRegions({ ...base, ring: -1 }), /ring/);
  assert.throws(() => planRegions({ ...base, ring: 1.5 }), /ring/);
});
