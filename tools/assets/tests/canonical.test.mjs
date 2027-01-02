import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canonicalJson, contentHash } from '../src/canonical.mjs';

test('el orden de las claves no cambia el JSON canónico ni el hash', () => {
  const first = { b: 2, a: [1, { d: 4, c: 3 }] };
  const second = { a: [1, { c: 3, d: 4 }], b: 2 };

  assert.equal(canonicalJson(first), '{"a":[1,{"c":3,"d":4}],"b":2}');
  assert.equal(canonicalJson(first), canonicalJson(second));
  assert.equal(contentHash(first), contentHash(second));
});

test('el hash de contenido es estable y no depende del proceso', () => {
  const value = { b: 2, a: [1, { d: 4, c: 3 }] };
  assert.equal(
    contentHash(value),
    'b90ecf34c980b7ce791e11520e8f83c0c20ddbc78be1ff95bd85fb7708edb05a',
  );
  assert.equal(contentHash(value), contentHash(value));
});

test('las propiedades undefined se omiten y los valores nulos se conservan', () => {
  assert.equal(canonicalJson({ a: undefined, b: null, c: 0 }), '{"b":null,"c":0}');
});

test('cambiar un valor cambia el hash', () => {
  assert.notEqual(contentHash({ a: 1 }), contentHash({ a: 2 }));
});
