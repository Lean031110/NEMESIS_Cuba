import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  allocate,
  applyRate,
  formatCup,
  formatCupr,
  formatNem,
  mulBp,
  parseCup,
  simpleInterest,
} from '../../src/core/money.ts';

test('el dinero se formatea con separador de miles y dos decimales', () => {
  assert.equal(formatCup(123_456), '1.234,56 CUP');
  assert.equal(formatCup(-100), '-1,00 CUP');
  assert.equal(formatCup(5), '0,05 CUP');
  assert.equal(formatNem(1_234), '1.234 NEM');
  assert.equal(formatCupr(9_900), '99,00 CUP-R');
});

test('parseCup acepta coma decimal y puntos de miles y rechaza tres decimales', () => {
  assert.equal(parseCup('1.234,56 CUP'), 123_456);
  assert.equal(parseCup('0,05'), 5);
  assert.equal(parseCup('-12,3'), -1_230);
  assert.throws(() => parseCup('1,234'));
  assert.throws(() => parseCup('abc'));
});

test('allocate conserva el total exacto y reparte el resto de forma determinista', () => {
  assert.deepEqual(allocate(10, [1, 1, 1]), [4, 3, 3]);
  const parts = allocate(1_000, [3, 5, 2]);
  assert.equal(
    parts.reduce((a, b) => a + b, 0),
    1_000,
  );
  assert.deepEqual(allocate(0, [1, 2]), [0, 0]);
  assert.throws(() => allocate(10, [0, 0]));
});

test('tasas y puntos básicos usan aritmética entera', () => {
  assert.equal(mulBp(10_000, 800), 800);
  assert.equal(applyRate(999, 500), 50);
  assert.equal(simpleInterest(100_000, 1_200, 30), applyRate(100_000, 36_000));
  assert.throws(() => applyRate(-1, 100));
});

test('rechaza importes no enteros y desbordamientos', () => {
  assert.throws(() => formatCup(1.5));
  assert.throws(() => mulBp(Number.MAX_SAFE_INTEGER, 20_000));
  // El producto intermedio desborda `number`, pero el resultado es representable:
  // se calcula con BigInt en lugar de perder precisión.
  assert.equal(mulBp(Number.MAX_SAFE_INTEGER, 10_000), Number.MAX_SAFE_INTEGER);
  assert.equal(mulBp(Number.MAX_SAFE_INTEGER, 5_000), Math.floor(Number.MAX_SAFE_INTEGER / 2));
  assert.equal(applyRate(Number.MAX_SAFE_INTEGER, 10_000), Number.MAX_SAFE_INTEGER);
  assert.throws(() => allocate(Number.MAX_SAFE_INTEGER, [Number.MAX_SAFE_INTEGER, 1]));
});
