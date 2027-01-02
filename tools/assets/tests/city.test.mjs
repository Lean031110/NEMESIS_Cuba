import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DIRECTION_BITS,
  blockingCityFindings,
  directionsForMask,
  maskForDirections,
  pieceForMask,
  planCity,
  renderCityPreview,
  validateCityPlan,
} from '../src/city.mjs';

function codes(plan) {
  return validateCityPlan(plan).map((entry) => entry.code);
}

test('las 16 máscaras seleccionan la pieza correcta', () => {
  assert.equal(pieceForMask(0).piece, 'isolated');
  assert.equal(pieceForMask(DIRECTION_BITS.north).piece, 'dead_end');
  assert.equal(pieceForMask(DIRECTION_BITS.north | DIRECTION_BITS.south).piece, 'straight');
  assert.equal(pieceForMask(DIRECTION_BITS.east | DIRECTION_BITS.west).piece, 'straight');
  assert.equal(pieceForMask(DIRECTION_BITS.north | DIRECTION_BITS.east).piece, 'corner');
  assert.equal(
    pieceForMask(DIRECTION_BITS.north | DIRECTION_BITS.east | DIRECTION_BITS.south).piece,
    't_junction',
  );
  assert.equal(pieceForMask(15).piece, 'cross');
  for (let mask = 0; mask < 16; mask += 1) {
    assert.equal(pieceForMask(mask).autotile, mask);
    assert.equal(maskForDirections(directionsForMask(mask)), mask);
  }
  assert.throws(() => pieceForMask(16), /entre 0 y 15/);
});

test('un plan por defecto es válido y está conectado', () => {
  const plan = planCity({ seed: 'primer-encuentro', prune: 2 });
  const findings = validateCityPlan(plan);
  assert.deepEqual(
    findings.filter((entry) => entry.severity === 'error'),
    [],
  );
  assert.ok(plan.stats.segments > 0);
  assert.ok(plan.stats.blocks > 0);
  assert.ok(plan.stats.parcels >= plan.stats.blocks);
  assert.ok(plan.stats.roundabouts >= 1);
});

test('el plan es determinista por semilla', () => {
  const a = planCity({ seed: 'reproducible' });
  const b = planCity({ seed: 'reproducible' });
  assert.deepEqual(a, b);
  const c = planCity({ seed: 'otra' });
  assert.notDeepEqual(a.segments, c.segments);
});

test('cada nodo conoce la pieza derivada de sus conexiones', () => {
  const plan = planCity({ seed: 'piezas', prune: 3 });
  for (const node of plan.nodes) {
    const directions = [];
    const byId = new Map(plan.nodes.map((entry) => [entry.id, entry]));
    for (const segment of plan.segments) {
      if (segment.from !== node.id && segment.to !== node.id) continue;
      const other = byId.get(segment.from === node.id ? segment.to : segment.from);
      if (other.x === node.x && other.y < node.y) directions.push('north');
      else if (other.x === node.x && other.y > node.y) directions.push('south');
      else if (other.y === node.y && other.x > node.x) directions.push('east');
      else directions.push('west');
    }
    assert.equal(node.mask, maskForDirections(directions));
    const expected = pieceForMask(node.mask).piece;
    assert.equal(node.piece === 'roundabout' ? 'cross' : node.piece, expected);
  }
});

test('detecta tramos duplicados, diagonales y rotondas imposibles', () => {
  const plan = planCity({ seed: 'defectos' });
  const broken = structuredClone(plan);
  broken.segments.push({ ...broken.segments[0] });
  assert.ok(codes(broken).includes('DUPLICATE_SEGMENT'));

  const diagonal = structuredClone(plan);
  diagonal.segments[0].to = diagonal.nodes.find(
    (node) => node.x !== diagonal.nodes[0].x && node.y !== diagonal.nodes[0].y,
  ).id;
  assert.ok(codes(diagonal).includes('DIAGONAL_SEGMENT'));

  const badRoundabout = structuredClone(plan);
  const corner = badRoundabout.nodes.find((node) => node.column === 0 && node.row === 0);
  corner.piece = 'roundabout';
  assert.ok(codes(badRoundabout).includes('INVALID_ROUNDABOUT'));
});

test('detecta redes desconectadas y nodos aislados', () => {
  const plan = planCity({ seed: 'red' });

  const isolated = structuredClone(plan);
  isolated.segments = isolated.segments.filter(
    (segment) => !segment.from.startsWith('node-0-0') && !segment.to.startsWith('node-0-0'),
  );
  assert.ok(codes(isolated).includes('ISOLATED_NODE'));

  const disconnected = structuredClone(plan);
  disconnected.segments = disconnected.segments.filter(
    (segment) => !/^segment-node-0-\d+-node-1-\d+$/.test(segment.id),
  );
  assert.ok(codes(disconnected).includes('DISCONNECTED_NETWORK'));
});

test('detecta manzanas solapadas y parcelas fuera de manzana', () => {
  const plan = planCity({ seed: 'manzanas' });
  const broken = structuredClone(plan);
  broken.blocks[1].x = broken.blocks[0].x;
  broken.blocks[1].y = broken.blocks[0].y;
  assert.ok(codes(broken).includes('OVERLAPPING_BLOCKS'));

  const parcel = structuredClone(plan);
  parcel.blocks[0].parcels[0].width += 999;
  assert.ok(codes(parcel).includes('PARCEL_OUTSIDE_BLOCK'));
});

test('los puentes solo existen donde cruzan agua', () => {
  const plan = planCity({ seed: 'rio', river: true });
  assert.ok(plan.stats.bridges > 0);
  for (const segment of plan.segments) {
    if (!segment.bridge) continue;
    assert.equal(segment.orientation, 'vertical');
  }
  const broken = structuredClone(plan);
  broken.water = null;
  assert.ok(codes(broken).includes('BRIDGE_OUTSIDE_WATER'));
});

test('los conflictos de uso industrial se avisan sin bloquear', () => {
  const plan = planCity({ seed: 'usos', columns: 4, rows: 4 });
  const findings = validateCityPlan(plan);
  assert.deepEqual(blockingCityFindings(findings), []);
});

test('la vista previa dibuja un lienzo mayor que cero', () => {
  const plan = planCity({ seed: 'preview' });
  const preview = renderCityPreview(plan, { cellPx: 3 });
  assert.ok(preview.width > 100);
  assert.ok(preview.height > 100);
});

test('un spacing insuficiente se rechaza antes de generar geometría imposible', () => {
  assert.throws(() => planCity({ spacing: 10, streetWidth: 8, sidewalkWidth: 3 }), /spacing/);
});
