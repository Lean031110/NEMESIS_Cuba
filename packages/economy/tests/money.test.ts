import { describe, expect, it } from 'vitest';
import { EconomyError, mulBp, ratioBp } from '../src/index.js';

describe('economy — aritmética monetaria exacta', () => {
  it('multiplica bp sin pérdida de precisión en importes grandes', () => {
    expect(mulBp(1_000_000_000_000, 3_333)).toBe(333_300_000_000);
    expect(mulBp(999_999_999_999, 9_999)).toBe(999_899_999_999);
  });

  it('aplica floor, ceil y round de forma consistente', () => {
    expect(mulBp(5, 5_000, 'floor')).toBe(2);
    expect(mulBp(5, 5_000, 'ceil')).toBe(3);
    expect(mulBp(5, 5_000, 'round')).toBe(3);
    expect(mulBp(-5, 5_000, 'floor')).toBe(-3);
    expect(mulBp(-5, 5_000, 'ceil')).toBe(-2);
    expect(mulBp(-5, 5_000, 'round')).toBe(-3);
  });

  it('calcula variaciones bp con redondeo al entero', () => {
    expect(ratioBp(1, 3)).toBe(3_333);
    expect(ratioBp(-1, 3)).toBe(3_333);
    expect(ratioBp(2, 3)).toBe(6_667);
  });

  it('rechaza bp fuera de rango e importes no enteros', () => {
    for (const bp of [-1, 1.5]) {
      expect(() => mulBp(100, bp)).toThrow(EconomyError);
    }
    expect(() => mulBp(1.5, 100)).toThrow(EconomyError);
    expect(() => ratioBp(1, 0)).toThrow(EconomyError);
  });

  it('rechaza resultados que salen del entero seguro en vez de redondear mal', () => {
    expect(() => mulBp(Number.MAX_SAFE_INTEGER, 20_000)).toThrow(EconomyError);
  });
});
