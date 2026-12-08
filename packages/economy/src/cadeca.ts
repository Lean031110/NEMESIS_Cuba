/**
 * CADECA: conversión NEM→CUP-R (doc 25 §3, doc 41 §12).
 *
 * Tres barreras anti pay-to-win/anti-arbitraje:
 * 1. Ruta única NEM→CUP-R. No existe conversión CUP-R→CUP, CUP-R→NEM ni
 *    NEM→CUP: el tipo solo acepta esos sentidos y `assertNoReversePath`
 *    rechaza cualquier otro.
 * 2. CUP-R solo compra el catálogo restringido (se valida en el marketplace
 *    premium, no aquí).
 * 3. Tasa administrada con banda, spread publicado, mínimos/máximos por
 *    operación y tope diario por personaje.
 *
 * La conversión ocurre en libros separados: NEM sale del libro NEM del BCN y
 * entra CUP-R del libro de la Tesorería. Ninguna cuenta CUP participa.
 */

import { EconomyError } from './errors.js';
import { mulBp, ratioBp } from './money.js';
import type { CadecaRules } from './ruleSet.js';

export interface CadecaRateView {
  readonly rateVersion: number;
  readonly rateMinor: number;
  readonly spreadBp: number;
  readonly bandBp: number;
  readonly minNem: number;
  readonly maxNem: number;
  readonly dailyCapNem: number;
  readonly quoteTtlMs: number;
}

export interface CadecaQuote {
  readonly rateVersion: number;
  readonly rateMinor: number;
  readonly spreadBp: number;
  readonly nemMinor: number;
  readonly grossCuprMinor: number;
  readonly feeCuprMinor: number;
  readonly netCuprMinor: number;
  readonly expiresAtMs: number;
}

/** Divisas aceptadas por CADECA. `CUP` no aparece: no hay ruta hacia CUP. */
export const CADECA_SOURCE_CURRENCY = 'NEM' as const;
export const CADECA_TARGET_CURRENCY = 'CUP-R' as const;

/** Rutas de conversión prohibidas explícitamente. */
export const CADECA_FORBIDDEN_ROUTES: readonly string[] = [
  'CUP-R->CUP',
  'CUP-R->NEM',
  'NEM->CUP',
  'CUP->NEM',
  'CUP->CUP-R',
];

export function assertNoReversePath(from: string, to: string): void {
  const route = `${from}->${to}`;
  if (route !== `${CADECA_SOURCE_CURRENCY}->${CADECA_TARGET_CURRENCY}`) {
    throw new EconomyError('cadeca_no_reverse_path', `ruta ${route} no existe; solo NEM->CUP-R`);
  }
}

function assertAmount(nemMinor: number, rate: CadecaRateView): void {
  if (!Number.isSafeInteger(nemMinor) || nemMinor <= 0) {
    throw new EconomyError('invalid_amount', 'cantidad NEM inválida');
  }
  if (nemMinor < rate.minNem || nemMinor > rate.maxNem) {
    throw new EconomyError(
      'cadeca_amount_out_of_range',
      `cantidad ${nemMinor} fuera de [${rate.minNem}, ${rate.maxNem}]`,
    );
  }
}

/**
 * Cotización con TTL. NEM se maneja en unidades enteras (aquí `nemMinor` es
 * la cantidad entera de NEM; no hay céntimos de NEM).
 */
export function quoteCadeca(nem: number, rate: CadecaRateView, nowMs: number): CadecaQuote {
  assertNoReversePath(CADECA_SOURCE_CURRENCY, CADECA_TARGET_CURRENCY);
  assertAmount(nem, rate);
  if (rate.spreadBp < 0 || rate.spreadBp > 10_000) {
    throw new EconomyError('invalid_price', 'spread inválido');
  }
  const gross = nem * rate.rateMinor;
  if (!Number.isSafeInteger(gross)) {
    throw new EconomyError('invalid_amount', 'desbordamiento en conversión');
  }
  const fee = mulBp(gross, rate.spreadBp, 'floor');
  const net = gross - fee;
  if (net <= 0) {
    throw new EconomyError('invalid_price', 'spread consume todo el bruto');
  }
  return {
    rateVersion: rate.rateVersion,
    rateMinor: rate.rateMinor,
    spreadBp: rate.spreadBp,
    nemMinor: nem,
    grossCuprMinor: gross,
    feeCuprMinor: fee,
    netCuprMinor: net,
    expiresAtMs: nowMs + rate.quoteTtlMs,
  };
}

/** Comprueba que una cotización sigue vigente al ejecutar la conversión. */
export function assertQuoteFresh(quote: CadecaQuote, nowMs: number): void {
  if (nowMs > quote.expiresAtMs) {
    throw new EconomyError('cadeca_rate_expired', `cotización vencida en ${quote.expiresAtMs}`);
  }
}

/** Límite diario restante de NEM tras las conversiones ya realizadas. */
export function remainingDailyAllowance(convertedTodayNem: number, rate: CadecaRateView): number {
  const used =
    Number.isSafeInteger(convertedTodayNem) && convertedTodayNem > 0 ? convertedTodayNem : 0;
  return Math.max(0, rate.dailyCapNem - used);
}

/**
 * Comprueba que una nueva tasa respeta la banda de variación respecto a la
 * tasa anterior. Un salto fuera de banda se rechaza: la tasa es de política,
 * no de mercado libre.
 */
export function assertRateWithinBand(
  previousMinor: number,
  nextMinor: number,
  bandBp: number,
): void {
  if (!Number.isSafeInteger(previousMinor) || previousMinor <= 0) {
    throw new EconomyError('invalid_price', 'tasa previa inválida');
  }
  if (!Number.isSafeInteger(nextMinor) || nextMinor <= 0) {
    throw new EconomyError('invalid_price', 'tasa nueva inválida');
  }
  const changeBp = ratioBp(nextMinor - previousMinor, previousMinor);
  if (changeBp > bandBp) {
    throw new EconomyError(
      'invalid_price',
      `cambio de ${changeBp} bp supera la banda de ${bandBp} bp`,
    );
  }
}

/** Vista de tasa desde la regla (tasa inicial de arranque del mundo). */
export function rateViewFromRules(rules: CadecaRules, rateVersion: number): CadecaRateView {
  return {
    rateVersion,
    rateMinor: rules.rateMinor,
    spreadBp: rules.spreadBp,
    bandBp: rules.bandBp,
    minNem: rules.minNem,
    maxNem: rules.maxNem,
    dailyCapNem: rules.dailyCapNem,
    quoteTtlMs: rules.quoteTtlMs,
  };
}

/** Comisión genérica en puntos básicos, con suelo entero. Sumidero auditable. */
export function feeFromBp(grossMinor: number, bp: number): number {
  if (!Number.isSafeInteger(grossMinor) || grossMinor < 0) {
    throw new EconomyError('invalid_amount', 'bruto inválido');
  }
  if (!Number.isSafeInteger(bp) || bp < 0 || bp > 10_000) {
    throw new EconomyError('invalid_price', 'comisión inválida');
  }
  return mulBp(grossMinor, bp, 'floor');
}
