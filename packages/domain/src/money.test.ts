import { describe, expect, it } from 'vitest';
import { asMinorUnits, formatMinorUnits, sumMinorUnits } from './money.js';

describe('packages/domain — dinero entero', () => {
  it('acepta enteros seguros y rechaza el resto', () => {
    expect(asMinorUnits(12345)).toBe(12345);
    expect(asMinorUnits(0)).toBe(0);
    expect(asMinorUnits(-7)).toBe(-7);
    expect(asMinorUnits(1.5)).toBeNull();
    expect(asMinorUnits(Number.MAX_SAFE_INTEGER)).not.toBeNull();
    expect(asMinorUnits(2 ** 53)).toBeNull();
    expect(asMinorUnits(Number.POSITIVE_INFINITY)).toBeNull();
    expect(asMinorUnits(Number.NaN)).toBeNull();
  });

  it('formatea sin aritmética flotante', () => {
    expect(formatMinorUnits(12345, 'CUP')).toBe('123,45 CUP');
    expect(formatMinorUnits(5, 'CUP')).toBe('0,05 CUP');
    expect(formatMinorUnits(0, 'CUP')).toBe('0,00 CUP');
    expect(formatMinorUnits(-120000, 'CUP-R')).toBe('-1200,00 CUP-R');
  });

  it('suma con control de enteros seguros', () => {
    expect(sumMinorUnits([1, 2, 3])).toBe(6);
    expect(sumMinorUnits([])).toBe(0);
    expect(sumMinorUnits([1.5, 1])).toBeNull();
    expect(sumMinorUnits([Number.MAX_SAFE_INTEGER, 1])).toBeNull();
  });
});
