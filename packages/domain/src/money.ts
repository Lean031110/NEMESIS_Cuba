/**
 * Dinero del dominio: únicamente enteros en unidades menores (centavos).
 * Nunca coma flotante (AGENT_GUIDE §6; doc 48 §7).
 *
 * El ledger autoritativo vive en el servidor (Fase C); este módulo define los
 * tipos y utilidades puras que ese ledger y la UI comparten. Nada aquí decide
 * saldos: solo representación y validación de forma.
 */

export type CurrencyCode = 'CUP' | 'NEM' | 'CUP-R';

export const CURRENCIES: readonly CurrencyCode[] = ['CUP', 'NEM', 'CUP-R'];

/** Importe en unidades menores, marcado nominalmente para no mezclarlo con números libres. */
export type MinorUnits = number & { readonly __minorUnits: unique symbol };

/** Devuelve el importe solo si es un entero seguro; en caso contrario null. */
export function asMinorUnits(value: number): MinorUnits | null {
  return Number.isSafeInteger(value) ? (value as MinorUnits) : null;
}

/** Formatea un importe entero con signo, dos decimales y moneda. Sin aritmética flotante. */
export function formatMinorUnits(value: number, currency: CurrencyCode): string {
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  const whole = Math.floor(abs / 100);
  const cents = (abs % 100).toString().padStart(2, '0');

  return `${sign}${whole},${cents} ${currency}`;
}

/** Suma importes menores con control de enteros seguros; null si el total deja de ser seguro. */
export function sumMinorUnits(values: number[]): number | null {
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
