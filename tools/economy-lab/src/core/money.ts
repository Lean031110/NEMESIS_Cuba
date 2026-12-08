/**
 * Dinero entero en unidades menores.
 *
 * CUP y CUP-R se expresan en centavos (1 CUP = 100). NEM se expresa en unidades
 * enteras de NEM (sin subdivisiones) para impedir fracciones de la moneda premium.
 * Ninguna cantidad monetaria usa float: todas las operaciones son enteras.
 *
 * Los productos intermedios pueden superar `Number.MAX_SAFE_INTEGER` aunque el
 * resultado final no lo haga. Por eso `mulBp`, `applyRate`, `simpleInterest`,
 * `allocate` y `midpoint` calculan con BigInt cuando el producto de `number` no
 * es seguro, y validan el resultado antes de devolverlo como `number`.
 */

export type Currency = 'CUP' | 'NEM' | 'CUPR';

export const CURRENCIES: readonly Currency[] = ['CUP', 'NEM', 'CUPR'];

const BP_DENOMINATOR = 10_000n;

export function isCurrency(value: unknown): value is Currency {
  return value === 'CUP' || value === 'NEM' || value === 'CUPR';
}

export function assertInteger(value: number, label = 'valor'): number {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${label} debe ser un entero seguro; recibido ${value}`);
  }
  return value;
}

export function assertNonNegative(value: number, label = 'valor'): number {
  assertInteger(value, label);
  if (value < 0) throw new RangeError(`${label} no puede ser negativo; recibido ${value}`);
  return value;
}

/** Convierte un BigInt al rango entero seguro o falla explícitamente. */
export function toSafeInteger(value: bigint, label = 'resultado'): number {
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new RangeError(`desbordamiento: ${label} fuera del rango entero seguro`);
  }
  return Number(value);
}

export function add(a: number, b: number): number {
  return toSafeInteger(BigInt(assertInteger(a)) + BigInt(assertInteger(b)), 'suma');
}

export function sub(a: number, b: number): number {
  return toSafeInteger(BigInt(assertInteger(a)) - BigInt(assertInteger(b)), 'resta');
}

export function clamp(value: number, min: number, max: number): number {
  assertInteger(min, 'mínimo');
  assertInteger(max, 'máximo');
  if (min > max) throw new RangeError(`rango inválido: ${min} > ${max}`);
  return Math.min(max, Math.max(min, assertInteger(value)));
}

/** Redondeo de un cociente BigInt hacia abajo para denominadores positivos. */
function floorDiv(numerator: bigint, denominator: bigint): bigint {
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  if (remainder !== 0n && numerator < 0n) return quotient - 1n;
  return quotient;
}

/** Multiplica una cantidad entera por puntos básicos (1 bp = 0,01 %) y trunca. */
export function mulBp(amount: number, basisPoints: number): number {
  assertInteger(amount, 'importe');
  assertInteger(basisPoints, 'puntos básicos');
  const product = amount * basisPoints;
  if (Number.isSafeInteger(product)) return Math.trunc(product / 10_000);
  return toSafeInteger(floorDiv(BigInt(amount) * BigInt(basisPoints), BP_DENOMINATOR), 'mulBp');
}

/** Aplica una tasa en puntos básicos con redondeo medio hacia arriba. */
export function applyRate(amount: number, basisPoints: number): number {
  assertInteger(amount, 'importe');
  assertInteger(basisPoints, 'puntos básicos');
  if (amount < 0 || basisPoints < 0) throw new RangeError('applyRate exige valores no negativos');
  const product = amount * basisPoints;
  if (Number.isSafeInteger(product)) return Math.floor((product + 5_000) / 10_000);
  return toSafeInteger(
    (BigInt(amount) * BigInt(basisPoints) + 5_000n) / BP_DENOMINATOR,
    'applyRate',
  );
}

/**
 * Interés simple sobre saldo, en puntos básicos por periodo.
 * `basisPointsPerPeriod * periods` se calcula en BigInt para no desbordar.
 */
export function simpleInterest(
  principal: number,
  basisPointsPerPeriod: number,
  periods: number,
): number {
  assertInteger(principal, 'principal');
  assertInteger(basisPointsPerPeriod, 'tasa');
  assertInteger(periods, 'periodos');
  if (principal < 0 || basisPointsPerPeriod < 0 || periods < 0) {
    throw new RangeError('simpleInterest exige valores no negativos');
  }
  const totalBp = BigInt(basisPointsPerPeriod) * BigInt(periods);
  const scaled = BigInt(principal) * totalBp;
  return toSafeInteger((scaled + 5_000n) / BP_DENOMINATOR, 'simpleInterest');
}

/**
 * Reparte un importe entero entre pesos enteros sin perder ni crear unidades.
 * Método del resto mayor: determinista y con sesgo acotado a 1 unidad menor.
 * El numerador se calcula con BigInt, de modo que importes y pesos grandes no
 * pierden precisión silenciosamente.
 */
export function allocate(amount: number, weights: readonly number[]): number[] {
  assertInteger(amount, 'importe');
  if (amount < 0) throw new RangeError('allocate exige un importe no negativo');
  if (weights.length === 0) throw new RangeError('allocate exige al menos un peso');
  for (const weight of weights) {
    if (!Number.isSafeInteger(weight) || weight < 0) {
      throw new RangeError('los pesos deben ser enteros no negativos');
    }
  }
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);
  if (!Number.isSafeInteger(totalWeight))
    throw new RangeError('desbordamiento en la suma de pesos');
  if (totalWeight === 0) throw new RangeError('allocate exige peso total positivo');

  const bigAmount = BigInt(amount);
  const bigTotal = BigInt(totalWeight);
  const base: number[] = [];
  const remainders: { index: number; remainder: number }[] = [];
  let assigned = 0;
  for (let i = 0; i < weights.length; i += 1) {
    const weight = weights[i] ?? 0;
    const numerator = bigAmount * BigInt(weight);
    const share = numerator / bigTotal;
    base.push(toSafeInteger(share, 'cuota'));
    assigned = toSafeInteger(BigInt(assigned) + share, 'cuota acumulada');
    remainders.push({ index: i, remainder: toSafeInteger(numerator % bigTotal, 'resto') });
  }
  remainders.sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  let leftover = amount - assigned;
  for (const entry of remainders) {
    if (leftover <= 0) break;
    base[entry.index] = (base[entry.index] ?? 0) + 1;
    leftover -= 1;
  }
  return base;
}

/** Formatea centavos de CUP como "1.234,56 CUP". */
export function formatCup(minor: number): string {
  assertInteger(minor, 'importe');
  const sign = minor < 0 ? '-' : '';
  const abs = Math.abs(minor);
  const whole = Math.trunc(abs / 100);
  const cents = abs % 100;
  const grouped = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}${grouped},${cents.toString().padStart(2, '0')} CUP`;
}

/** Formatea NEM entero como "12 NEM". */
export function formatNem(amount: number): string {
  assertInteger(amount, 'NEM');
  return `${amount.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')} NEM`;
}

/** Formatea CUP-R como "1.234,56 CUP-R". */
export function formatCupr(minor: number): string {
  return `${formatCup(minor).replace(/ CUP$/, '')} CUP-R`;
}

export function formatMoney(currency: Currency, amount: number): string {
  if (currency === 'CUP') return formatCup(amount);
  if (currency === 'NEM') return formatNem(amount);
  return formatCupr(amount);
}

/** Convierte "1234,56" o "1.234,56" a centavos. Rechaza más de dos decimales. */
export function parseCup(text: string): number {
  const normalized = text
    .trim()
    .replace(/\s|CUP/gi, '')
    .replace(/\./g, '')
    .replace(',', '.');
  if (!/^-?\d+(\.\d{1,2})?$/.test(normalized)) {
    throw new Error(`importe CUP inválido: ${text}`);
  }
  const negative = normalized.startsWith('-');
  const [whole = '0', fraction = ''] = normalized.replace('-', '').split('.');
  const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0') || '0');
  const result = negative ? -cents : cents;
  return toSafeInteger(result, 'importe CUP');
}

export function sum(values: readonly number[]): number {
  let total = 0n;
  for (const value of values) total += BigInt(assertInteger(value));
  return toSafeInteger(total, 'suma');
}

export function maxOf(values: readonly number[]): number {
  if (values.length === 0) throw new RangeError('maxOf exige valores');
  let max = values[0] ?? 0;
  for (const value of values) if (value > max) max = value;
  return max;
}

export function minOf(values: readonly number[]): number {
  if (values.length === 0) throw new RangeError('minOf exige valores');
  let min = values[0] ?? 0;
  for (const value of values) if (value < min) min = value;
  return min;
}

/** Punto medio entero, sin float y sin desbordar `a + b`. */
export function midpoint(a: number, b: number): number {
  assertInteger(a);
  assertInteger(b);
  return toSafeInteger((BigInt(a) + BigInt(b)) / 2n, 'punto medio');
}
