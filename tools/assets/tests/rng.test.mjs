import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRng, fbm, hashString, mixSeed, valueNoise } from '../src/rng.mjs';

test('la misma semilla produce exactamente la misma secuencia', () => {
  const first = createRng('nemesis-terrain');
  const second = createRng('nemesis-terrain');
  const sequenceA = Array.from({ length: 12 }, () => first.next());
  const sequenceB = Array.from({ length: 12 }, () => second.next());
  assert.deepEqual(sequenceA, sequenceB);
});

test('semillas distintas producen resultados distintos', () => {
  const a = createRng(1).next();
  const b = createRng(2).next();
  assert.notEqual(a, b);
});

test('hashString y mixSeed son estables y combinan partes', () => {
  assert.equal(hashString('a'), hashString('a'));
  assert.notEqual(hashString('a'), hashString('b'));
  assert.equal(mixSeed('a', 'b'), mixSeed('a', 'b'));
  assert.notEqual(mixSeed('a', 'b'), mixSeed('b', 'a'));
});

test('int, range y chance respetan sus límites', () => {
  const rng = createRng('limits');
  for (let index = 0; index < 500; index += 1) {
    const value = rng.int(4);
    assert.ok(Number.isInteger(value) && value >= 0 && value < 4);
    const ranged = rng.range(3, 7);
    assert.ok(ranged >= 3 && ranged <= 7);
    assert.equal(typeof rng.chance(0.5), 'boolean');
  }
  assert.equal(rng.chance(0), false);
  assert.equal(rng.chance(1), true);
});

test('shuffle es determinista y conserva los elementos', () => {
  const list = ['a', 'b', 'c', 'd', 'e'];
  const shuffledA = createRng('shuffle').shuffle(list);
  const shuffledB = createRng('shuffle').shuffle(list);
  assert.deepEqual(shuffledA, shuffledB);
  assert.deepEqual([...shuffledA].sort(), [...list].sort());
});

test('fork deriva una corriente independiente y reproducible', () => {
  const base = createRng('tree');
  assert.equal(base.fork('branch').next(), createRng('tree').fork('branch').next());
});

test('el ruido se mantiene en [0,1] y es determinista', () => {
  for (let index = 0; index < 100; index += 1) {
    const value = valueNoise(index * 0.37, index * 0.11, 42);
    assert.ok(value >= 0 && value <= 1);
    assert.equal(value, valueNoise(index * 0.37, index * 0.11, 42));
  }
  const fractal = fbm(1.25, 0.75, 7, 3);
  assert.ok(fractal >= 0 && fractal <= 1);
  assert.equal(fractal, fbm(1.25, 0.75, 7, 3));
});
