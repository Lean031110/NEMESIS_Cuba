/**
 * Libro mayor de doble partida: reglas puras de validación de diarios.
 *
 * Convención idéntica a la del laboratorio económico 1.1.0 (verificado con 66
 * pruebas y 36 escenarios): importes con signo, la suma de las líneas de un
 * diario debe ser exactamente 0 y los saldos son proyección de los asientos.
 * La base de datos repite las invariantes (trigger diferido y claves
 * foráneas); esta validación permite rechazar antes de abrir transacción.
 */

import type { CurrencyCode } from '@nemesis/domain';
import { EconomyError } from './errors.js';

export interface PostingLine {
  readonly accountId: string;
  readonly amountMinor: number;
  readonly memo?: string;
}

export interface JournalDraft {
  readonly operation: string;
  readonly ruleSet: string;
  readonly actorId: string;
  readonly idempotencyKey: string;
  readonly memo?: string;
  readonly lines: readonly PostingLine[];
}

export interface AccountView {
  readonly id: string;
  readonly currency: CurrencyCode;
  readonly balanceMinor: number;
  readonly allowNegative: boolean;
}

export interface NumberedLine extends PostingLine {
  readonly lineNo: number;
}

export interface ValidatedJournal {
  readonly draft: JournalDraft;
  readonly lines: readonly NumberedLine[];
  /** Divisa única del diario. */
  readonly currency: CurrencyCode;
  /** Saldos resultantes de las cuentas tocadas, si el diario se aplica. */
  readonly resultingBalances: ReadonlyMap<string, number>;
}

function isSafeNonZeroInteger(value: number): boolean {
  return Number.isSafeInteger(value) && value !== 0;
}

/**
 * Valida un diario contra las cuentas que toca.
 *
 * Lanza `EconomyError` tipado; nunca valida parcialmente: si lanza, el diario
 * no se puede publicar y ningún saldo cambia.
 */
export function validateJournal(
  draft: JournalDraft,
  accounts: ReadonlyMap<string, AccountView>,
): ValidatedJournal {
  if (draft.lines.length === 0) {
    throw new EconomyError('journal_empty', 'diario sin líneas');
  }
  if (draft.operation.length < 3 || draft.operation.length > 64) {
    throw new EconomyError('invalid_amount', `operación inválida: ${draft.operation}`);
  }
  if (draft.idempotencyKey.length < 8 || draft.idempotencyKey.length > 128) {
    throw new EconomyError('invalid_amount', 'clave de idempotencia fuera de rango');
  }

  const lines: NumberedLine[] = [];
  const balances = new Map<string, number>();
  let currency: CurrencyCode | null = null;
  let total = 0;

  for (let index = 0; index < draft.lines.length; index += 1) {
    const line: PostingLine | undefined = draft.lines[index];
    if (line === undefined) {
      throw new EconomyError('invalid_amount', `línea ${index + 1} ausente`);
    }
    if (!isSafeNonZeroInteger(line.amountMinor)) {
      throw new EconomyError('invalid_amount', `línea ${index + 1}: importe inválido`);
    }
    const account = accounts.get(line.accountId);
    if (account === undefined) {
      throw new EconomyError('account_not_found', `cuenta ${line.accountId} no existe`);
    }
    if (currency === null) {
      currency = account.currency;
    } else if (account.currency !== currency) {
      throw new EconomyError(
        'journal_mixed_currency',
        `línea ${index + 1}: mezcla de divisas ${currency}/${account.currency}`,
      );
    }
    if (account.currency !== currency) {
      throw new EconomyError('currency_mismatch', `línea ${index + 1}: divisa distinta`);
    }

    const current = balances.get(account.id) ?? account.balanceMinor;
    const next = current + line.amountMinor;
    if (!Number.isSafeInteger(next)) {
      throw new EconomyError('invalid_amount', `línea ${index + 1}: desbordamiento`);
    }
    if (next < 0 && !account.allowNegative) {
      throw new EconomyError('insufficient_funds', `cuenta ${account.id} quedaría en ${next}`);
    }
    balances.set(account.id, next);
    total += line.amountMinor;
    lines.push({ ...line, lineNo: index + 1 });
  }

  if (total !== 0) {
    throw new EconomyError('journal_not_balanced', `diario desbalanceado en ${total}`);
  }

  if (currency === null) {
    throw new EconomyError('journal_empty', 'diario sin divisa');
  }

  return { draft, lines, currency, resultingBalances: balances };
}

/** Suma segura de importes con signo; null si deja de ser entero seguro. */
export function sumPostings(lines: readonly PostingLine[]): number | null {
  let total = 0;
  for (const line of lines) {
    if (!Number.isSafeInteger(line.amountMinor) || !Number.isSafeInteger(total)) {
      return null;
    }
    total += line.amountMinor;
    if (!Number.isSafeInteger(total)) {
      return null;
    }
  }
  return total;
}

/**
 * Comprueba la conservación global: la suma de los saldos de TODAS las
 * cuentas de una divisa debe ser 0 (las cuentas de emisión absorben la masa
 * monetaria en circulación con signo contrario).
 */
export function moneySupply(totalBalances: readonly number[]): number | null {
  return sumPostings(totalBalances.map((amountMinor) => ({ accountId: 'sum', amountMinor })));
}
