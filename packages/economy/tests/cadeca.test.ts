import { describe, expect, it } from 'vitest';
import {
  CADECA_FORBIDDEN_ROUTES,
  CadecaRateView,
  EconomyError,
  assertNoReversePath,
  assertQuoteFresh,
  assertRateWithinBand,
  quoteCadeca,
  remainingDailyAllowance,
} from '../src/index.js';

const RATE: CadecaRateView = {
  rateVersion: 1,
  rateMinor: 12_000,
  spreadBp: 300,
  bandBp: 500,
  minNem: 1,
  maxNem: 100,
  dailyCapNem: 200,
  quoteTtlMs: 60_000,
};

describe('CADECA NEM→CUP-R', () => {
  it('cita correctamente con spread publicado', () => {
    const quote = quoteCadeca(10, RATE, 1_000);
    // bruto = 10 NEM * 120,00 CUP-R = 1200,00 → 120000 minor
    expect(quote.grossCuprMinor).toBe(120_000);
    expect(quote.feeCuprMinor).toBe(3_600);
    expect(quote.netCuprMinor).toBe(116_400);
    expect(quote.expiresAtMs).toBe(61_000);
  });

  it('respeta mínimos y máximos por operación', () => {
    expect(() => quoteCadeca(0, RATE, 0)).toThrowError(EconomyError);
    expect(() => quoteCadeca(101, RATE, 0)).toThrowError(EconomyError);
    expect(quoteCadeca(1, RATE, 0).nemMinor).toBe(1);
    expect(quoteCadeca(100, RATE, 0).nemMinor).toBe(100);
  });

  it('no existe ruta inversa ni ruta hacia CUP', () => {
    for (const route of CADECA_FORBIDDEN_ROUTES) {
      const [from, to] = route.split('->');
      expect(() => assertNoReversePath(from, to)).toThrowError(EconomyError);
    }
    // La única ruta permitida
    expect(() => assertNoReversePath('NEM', 'CUP-R')).not.toThrowError();
  });

  it('una cotización vencida no se puede ejecutar', () => {
    const quote = quoteCadeca(5, RATE, 1_000);
    expect(() => assertQuoteFresh(quote, 61_001)).toThrowError(EconomyError);
    expect(() => assertQuoteFresh(quote, 60_999)).not.toThrowError();
  });

  it('el tope diario se descuenta con las conversiones ya hechas', () => {
    expect(remainingDailyAllowance(0, RATE)).toBe(200);
    expect(remainingDailyAllowance(150, RATE)).toBe(50);
    expect(remainingDailyAllowance(500, RATE)).toBe(0);
    expect(remainingDailyAllowance(-3, RATE)).toBe(200);
  });

  it('la tasa respeta la banda de variación entre revisiones', () => {
    expect(() => assertRateWithinBand(12_000, 12_500, 500)).not.toThrowError();
    expect(() => assertRateWithinBand(12_000, 12_600, 500)).not.toThrowError();
    expect(() => assertRateWithinBand(12_000, 12_700, 500)).toThrowError(EconomyError);
    expect(() => assertRateWithinBand(12_000, 11_500, 500)).not.toThrowError();
    expect(() => assertRateWithinBand(12_000, 11_300, 500)).toThrowError(EconomyError);
  });

  it('el spread nunca puede ser negativo ni producir neto cero', () => {
    const fullSpread = { ...RATE, spreadBp: 10_000 };
    expect(() => quoteCadeca(10, fullSpread, 0)).toThrowError(EconomyError);
    expect(() => quoteCadeca(10, { ...RATE, spreadBp: -1 }, 0)).toThrowError(EconomyError);
  });

  it('no se puede generar CUP arbitrando: ninguna cotización toca CUP', () => {
    const quote = quoteCadeca(50, RATE, 0);
    const fields = Object.keys(quote) as (keyof typeof quote)[];
    expect(fields.some((f) => f.includes('Cup') && !f.includes('Cupr'))).toBe(false);
    expect(fields.every((f) => !f.toLowerCase().includes('cup_'))).toBe(true);
  });
});
