/**
 * Aritmética monetaria exacta. Los importes son enteros en unidades menores;
 * nunca se convierten a punto flotante para calcular comisiones, impuestos o
 * conversiones. BigInt evita el desbordamiento silencioso de `number * bp`.
 */
import { EconomyError } from './errors.js';

export type BpRounding = 'floor' | 'ceil' | 'round';

function assertSafe(value: number, label: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new EconomyError('invalid_amount', `${label} no es un entero seguro`);
  }
}

/** Multiplica un importe entero por puntos básicos (10 000 = 100 %; una banda puede superar 10 000). */
export function mulBp(valueMinor: number, bp: number, rounding: BpRounding = 'floor'): number {
  assertSafe(valueMinor, 'importe');
  if (!Number.isSafeInteger(bp) || bp < 0) {
    throw new EconomyError('invalid_amount', `bp inválido: ${bp}`);
  }
  const numerator = BigInt(valueMinor) * BigInt(bp);
  const denominator = 10_000n;
  let quotient = numerator / denominator;
  const remainder = numerator % denominator;
  if (remainder !== 0n) {
    if (rounding === 'ceil' && valueMinor >= 0) {
      quotient += 1n;
    } else if (rounding === 'floor' && valueMinor < 0) {
      quotient -= 1n;
    } else if (rounding === 'round') {
      const twice = (remainder < 0n ? -remainder : remainder) * 2n;
      if (twice >= denominator) {
        quotient += valueMinor >= 0 ? 1n : -1n;
      }
    }
  }
  if (quotient > BigInt(Number.MAX_SAFE_INTEGER) || quotient < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new EconomyError('invalid_amount', 'resultado fuera del rango entero seguro');
  }
  return Number(quotient);
}

/** Variación en bp entre dos importes, redondeada al entero más cercano. */
export function ratioBp(deltaMinor: number, baseMinor: number): number {
  assertSafe(deltaMinor, 'delta');
  assertSafe(baseMinor, 'base');
  if (baseMinor === 0) {
    throw new EconomyError('invalid_amount', 'base cero en el cálculo de bp');
  }
  const absolute = BigInt(deltaMinor < 0 ? -deltaMinor : deltaMinor);
  const denominator = BigInt(baseMinor < 0 ? -baseMinor : baseMinor);
  const numerator = absolute * 10_000n;
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  const rounded = remainder * 2n >= denominator ? quotient + 1n : quotient;
  if (rounded > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new EconomyError('invalid_amount', 'variación bp fuera del rango entero seguro');
  }
  return Number(rounded);
}
