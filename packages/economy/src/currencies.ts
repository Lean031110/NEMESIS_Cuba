/**
 * Divisas del juego (doc 25 §1) y unidades menores.
 *
 * - CUP: moneda económica general (trabajo, producción, contratos).
 * - NEM: saldo premium comprado con aprobación; solo catálogo premium y
 *   conversión CADECA. Nunca P2P ni retiro.
 * - CUP-R: saldo denominado en CUP, restringido por categoría; proviene
 *   únicamente de la conversión NEM→CUP-R. Nunca P2P ni retiro.
 */

export type CurrencyCode = 'CUP' | 'NEM' | 'CUP-R';

export const CURRENCIES: readonly CurrencyCode[] = ['CUP', 'NEM', 'CUP-R'];

export function isCurrencyCode(value: string): value is CurrencyCode {
  return (CURRENCIES as readonly string[]).includes(value);
}

/**
 * Importe en unidades menores (centavos), marcado nominalmente para no
 * mezclarlo con números libres.
 */
export type MinorUnits = number & { readonly __minorUnits: unique symbol };

export function asMinorUnits(value: number): MinorUnits | null {
  return Number.isSafeInteger(value) ? (value as MinorUnits) : null;
}

/** Suma importes menores con control de enteros seguros; null si desborda. */
export function sumMinorUnits(values: readonly number[]): number | null {
  let total = 0;
  for (const value of values) {
    if (!Number.isSafeInteger(value) || !Number.isSafeInteger(total)) {
      return null;
    }
    total += value;
    if (!Number.isSafeInteger(total)) {
      return null;
    }
  }
  return total;
}
