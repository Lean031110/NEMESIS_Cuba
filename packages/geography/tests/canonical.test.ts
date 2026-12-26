import { describe, expect, it } from 'vitest';
import { canonicalize, contentHash, sha256Hex } from '../src/index.js';

describe('serialización canónica y hash', () => {
  it('calcula SHA-256 de vectores conocidos', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(sha256Hex('NÉMESIS CUBA')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('ordena claves y produce la misma forma para el mismo contenido', () => {
    const a = canonicalize({ b: 1, a: { d: [1, 2], c: true } });
    const b = canonicalize({ a: { c: true, d: [1, 2] }, b: 1 });
    expect(a).toBe(b);
    expect(a).toBe('{"a":{"c":true,"d":[1,2]},"b":1}');
  });

  it('ignora propiedades indefinidas', () => {
    expect(canonicalize({ a: 1, b: undefined })).toBe('{"a":1}');
  });

  it('rechaza números no finitos', () => {
    expect(() => canonicalize({ a: Number.NaN })).toThrow(TypeError);
    expect(() => canonicalize({ a: Infinity })).toThrow(TypeError);
  });

  it('cambia el hash cuando cambia el contenido', () => {
    expect(contentHash({ a: 1 })).not.toBe(contentHash({ a: 2 }));
    expect(contentHash({ a: 1 })).toBe(contentHash({ a: 1 }));
  });
});
