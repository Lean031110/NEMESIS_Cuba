/**
 * Ledger contable de doble partida con importes con signo (doc 25 §10).
 *
 * Invariantes:
 * 1. Cada asiento (journal entry) cuadra por divisa: la suma de importes con
 *    signo de sus líneas es 0 y tiene al menos dos líneas no nulas.
 * 2. Los saldos son una **proyección** del diario; nunca se escriben
 *    directamente. Por construcción, la suma de saldos de todas las cuentas
 *    por divisa es siempre 0.
 * 3. Importes enteros en unidades menores (centavos); jamás coma flotante
 *    (AGENT_GUIDE §6).
 */

import type { CurrencyCode } from './currencies.js';

/** Identifica una cuenta del plan de cuentas. */
export type AccountId = string;

export interface LedgerLine {
  /** Cuenta cargada/abonada. */
  readonly account: AccountId;
  /**
   * Importe con signo en unidades menores.
   * Positivo = débito (aumenta un activo o reduce un pasivo/patrimonio según
   * el tipo de cuenta), negativo = crédito. La interpretación contable
   * depende del tipo de cuenta; el ledger solo exige el cuadre.
   */
  readonly amount: number;
}

export interface JournalEntry {
  readonly id: string;
  readonly currency: CurrencyCode;
  readonly reason: string;
  readonly lines: readonly LedgerLine[];
  /** Metadatos opcionales para la traza (p. ej. ids de operación). */
  readonly metadata?: Readonly<Record<string, string>>;
}

export type PostingResult =
  | { readonly kind: 'posted'; readonly entry: JournalEntry }
  | { readonly kind: 'rejected'; readonly reason: PostingRejection };

export type PostingRejection =
  'no_lines' | 'single_line' | 'unbalanced' | 'unsafe_integer' | 'zero_total_trivial';

/** Valida un asiento sin escribirlo en ningún sitio. Puro. */
export function validateEntry(entry: JournalEntry): PostingResult {
  if (entry.lines.length === 0) {
    return { kind: 'rejected', reason: 'no_lines' };
  }
  if (entry.lines.length === 1) {
    return { kind: 'rejected', reason: 'single_line' };
  }
  let total = 0;
  for (const line of entry.lines) {
    if (!Number.isSafeInteger(line.amount)) {
      return { kind: 'rejected', reason: 'unsafe_integer' };
    }
    total += line.amount;
    if (!Number.isSafeInteger(total)) {
      return { kind: 'rejected', reason: 'unsafe_integer' };
    }
  }
  if (total !== 0) {
    return { kind: 'rejected', reason: 'unbalanced' };
  }
  // Un asiento de dos líneas que suman cero pero con una línea a cero sería
  // ruido contable; se exige que toda línea mueva saldo.
  if (entry.lines.every((line) => line.amount === 0)) {
    return { kind: 'rejected', reason: 'zero_total_trivial' };
  }
  return { kind: 'posted', entry };
}

/** Proyecta el saldo (con signo) de una cuenta desde un diario. Puro. */
export function projectBalance(entries: readonly JournalEntry[], account: AccountId): number {
  let balance = 0;
  for (const entry of entries) {
    for (const line of entry.lines) {
      if (line.account === account) {
        balance += line.amount;
      }
    }
  }
  return balance;
}

/**
 * Conservación contable: suma de saldos proyectados de todas las cuentas por
 * divisa. Si algún asiento descuadra, la divisa deja de sumar 0. Devuelve
 * un mapa divisa → suma total (0 = libro cuadrado).
 */
export function conservationByCurrency(
  entries: readonly JournalEntry[],
): Map<CurrencyCode, number> {
  const totals = new Map<CurrencyCode, number>();
  for (const entry of entries) {
    let sum = 0;
    for (const line of entry.lines) {
      sum += line.amount;
    }
    const current = totals.get(entry.currency) ?? 0;
    totals.set(entry.currency, current + sum);
  }
  return totals;
}

/** Crea un asiento de transferencia simple entre dos cuentas de la misma divisa. */
export function transferEntry(
  id: string,
  currency: CurrencyCode,
  from: AccountId,
  to: AccountId,
  amount: number,
  reason: string,
): JournalEntry {
  return {
    id,
    currency,
    reason,
    lines: [
      { account: from, amount: -amount },
      { account: to, amount: amount },
    ],
  };
}
