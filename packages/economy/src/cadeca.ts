/**
 * CADECA: conversión NEM→CUP-R (doc 25 §3, §6).
 *
 * Dirección **única**: NEM → CUP-R. No existe ruta hacia CUP, no existe
 * conversión inversa y CUP-R no circula P2P. Esto es una decisión canónica
 * del producto (NC-090): la misión original de economía describía cambio
 * CUP↔NEM, pero los documentos aprobados (25, 41, 44) lo impiden para
 * evitar pay-to-win indirecto.
 *
 * Fórmula visible: CUP-R recibido = NEM convertidos × tasa vigente − spread
 * publicado. La tasa NO es un tipo de cambio con el CUP cubano real.
 */

import type { CurrencyCode } from './currencies.js';

/** Cota de la tasa: revisión automática dentro de banda (doc 25 §3). */
export interface CadecaRateBand {
  readonly minMinorPerNem: number;
  readonly maxMinorPerNem: number;
}

export interface CadecaRate {
  /** Tasa vigente en unidades menores de CUP-R por 1 NEM. */
  readonly minorCuprPerNem: number;
  /** Spread publicado en unidades menores de CUP-R, cobrado por conversión. */
  readonly spreadMinor: number;
  readonly band: CadecaRateBand;
}

/** Límites por cuenta y periodo (doc 25 §3). */
export interface CadecaLimits {
  /** NEM máximos por conversión. */
  readonly maxNemPerConversion: number;
  /** NEM máximos acumulados por periodo (p. ej. mes del mundo). */
  readonly maxNemPerPeriod: number;
}

export interface CadecaQuote {
  readonly quoteId: string;
  readonly nemAmount: number;
  readonly rate: CadecaRate;
  /** Resultado exacto de la fórmula publicada. */
  readonly cuprReceived: number;
  /** Ms del servidor en que la cotización caduca (TTL). */
  readonly expiresAtMs: number;
}

export type CadecaQuoteResult =
  | { readonly kind: 'quoted'; readonly quote: CadecaQuote }
  | { readonly kind: 'rejected'; readonly reason: CadecaRejection };

export type CadecaRejection =
  | 'invalid_nem_amount'
  | 'invalid_spread'
  | 'rate_outside_band'
  | 'exceeds_per_conversion_limit'
  | 'exceeds_period_limit'
  | 'quote_expired'
  | 'quote_mismatch';

export interface CadecaConversionInput {
  readonly nemAmount: number;
  readonly rate: CadecaRate;
  readonly limits: CadecaLimits;
  readonly nowMs: number;
  readonly quoteTtlMs: number;
  readonly nemConvertedInPeriod: number;
  readonly quoteId: string;
}

/** Cota una conversión sin ejecutarla. Puro; el store confirma la reserva. */
export function quoteCadeca(input: CadecaConversionInput): CadecaQuoteResult {
  if (!Number.isSafeInteger(input.nemAmount) || input.nemAmount <= 0) {
    return { kind: 'rejected', reason: 'invalid_nem_amount' };
  }
  if (!Number.isSafeInteger(input.rate.spreadMinor) || input.rate.spreadMinor < 0) {
    return { kind: 'rejected', reason: 'invalid_spread' };
  }
  const { minMinorPerNem, maxMinorPerNem } = input.rate.band;
  if (input.rate.minorCuprPerNem < minMinorPerNem || input.rate.minorCuprPerNem > maxMinorPerNem) {
    return { kind: 'rejected', reason: 'rate_outside_band' };
  }
  if (input.nemAmount > input.limits.maxNemPerConversion) {
    return { kind: 'rejected', reason: 'exceeds_per_conversion_limit' };
  }
  if (input.nemConvertedInPeriod + input.nemAmount > input.limits.maxNemPerPeriod) {
    return { kind: 'rejected', reason: 'exceeds_period_limit' };
  }
  // Fórmula publicada, en enteros: floor del producto menos spread, sin
  // quedar por debajo de 0.
  const gross = input.nemAmount * input.rate.minorCuprPerNem;
  if (!Number.isSafeInteger(gross)) {
    return { kind: 'rejected', reason: 'invalid_nem_amount' };
  }
  const cuprReceived = Math.max(0, gross - input.rate.spreadMinor);
  return {
    kind: 'quoted',
    quote: {
      quoteId: input.quoteId,
      nemAmount: input.nemAmount,
      rate: input.rate,
      cuprReceived,
      expiresAtMs: input.nowMs + input.quoteTtlMs,
    },
  };
}

export interface CadecaExecuteInput {
  readonly quote: CadecaQuote;
  readonly nowMs: number;
}

export type CadecaExecution =
  | { readonly kind: 'converted'; readonly nemAmount: number; readonly cuprReceived: number }
  | { readonly kind: 'rejected'; readonly reason: CadecaRejection };

/** Ejecuta una cotización validada: TTL y coherencia de importes. */
export function executeCadecaQuote(input: CadecaExecuteInput): CadecaExecution {
  if (input.nowMs > input.quote.expiresAtMs) {
    return { kind: 'rejected', reason: 'quote_expired' };
  }
  if (input.quote.nemAmount <= 0 || input.quote.cuprReceived < 0) {
    return { kind: 'rejected', reason: 'quote_mismatch' };
  }
  return {
    kind: 'converted',
    nemAmount: input.quote.nemAmount,
    cuprReceived: input.quote.cuprReceived,
  };
}

/**
 * Revisión de la tasa: deriva acotada hacia el objetivo dentro de la banda.
 * Es deliberadamente conservadora (paso máximo `maxStepMinor`) porque el
 * índice de cesta completo está pendiente (doc 84, limitaciones).
 */
export interface RateReviewInput {
  readonly currentRate: CadecaRate;
  /** Objetivo sugerido por la observación del mercado (índice parcial). */
  readonly targetMinorPerNem: number;
  /** Paso máximo por revisión. */
  readonly maxStepMinor: number;
}

export function reviewCadecaRate(input: RateReviewInput): CadecaRate {
  const { band } = input.currentRate;
  const target = Math.min(
    Math.max(input.targetMinorPerNem, band.minMinorPerNem),
    band.maxMinorPerNem,
  );
  const current = input.currentRate.minorCuprPerNem;
  const delta = target - current;
  const step = Math.min(Math.abs(delta), input.maxStepMinor);
  const next = current + Math.sign(delta) * step;
  return {
    ...input.currentRate,
    minorCuprPerNem: Math.min(Math.max(next, band.minMinorPerNem), band.maxMinorPerNem),
  };
}

/** Divisas que CADECA acepta como entrada y salida (solo esta pareja). */
export const CADECA_SOURCE: CurrencyCode = 'NEM';
export const CADECA_TARGET: CurrencyCode = 'CUP-R';
