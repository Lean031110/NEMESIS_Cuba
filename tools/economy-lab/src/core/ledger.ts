/**
 * Libro mayor de doble partida, append-only, multi-moneda.
 *
 * Convención: cada cuenta tiene un saldo entero con signo. Un asiento positivo
 * aumenta el saldo de la cuenta y uno negativo lo reduce. Para cada transacción,
 * la suma de asientos de su moneda debe ser exactamente cero. Los saldos son
 * proyecciones del libro: no existe una operación que los edite directamente.
 *
 * Las cuentas marcadas `allowNegative` representan contrapartidas de emisión,
 * cuentas puente o cuentas externas presupuestadas. Las carteras de hogares,
 * empresas y Tesorería no pueden quedar negativas: si no hay fondos, la operación
 * se rechaza y el motor debe registrar la carencia (impago, despido, recorte).
 *
 * Atomicidad: `post()` valida la transacción completa, calcula los saldos
 * resultantes en estructuras temporales y comprueba la conservación ANTES de
 * escribir nada. Si cualquier paso falla, no cambia ningún saldo, secuencia ni
 * historial. Una vez publicado, el asiento y sus líneas son inmutables.
 *
 * Identidad de una operación: dos publicaciones con el mismo `id` son la misma
 * operación solo si coinciden moneda, motivo, minuto, asientos y metadatos.
 * Cualquier diferencia se rechaza; nunca se sustituye el asiento original.
 */

import { assertInteger, isCurrency, toSafeInteger, type Currency } from './money.ts';

export type AccountKind =
  | 'wallet'
  | 'savings'
  | 'institution'
  | 'issuance'
  | 'clearing'
  | 'receivable'
  | 'payable'
  | 'external';

export type HolderType =
  'household' | 'firm' | 'treasury' | 'bank' | 'central-bank' | 'system' | 'external';

export interface Account {
  readonly id: string;
  readonly currency: Currency;
  readonly kind: AccountKind;
  readonly holder: HolderType;
  readonly label: string;
  readonly allowNegative: boolean;
  readonly tags: readonly string[];
}

export interface PostingLine {
  readonly account: string;
  readonly amount: number;
}

export type EntryMeta = Readonly<Record<string, string | number | boolean>>;

export interface Entry {
  readonly transactionId: string;
  readonly seq: number;
  readonly atMinute: number;
  readonly currency: Currency;
  readonly reason: string;
  readonly lines: readonly {
    readonly account: string;
    readonly amount: number;
    readonly balanceAfter: number;
  }[];
  readonly meta: EntryMeta;
}

export interface TransactionInput {
  readonly id?: string;
  readonly atMinute: number;
  readonly currency: Currency;
  readonly reason: string;
  readonly lines: readonly PostingLine[];
  readonly meta?: EntryMeta;
}

export class LedgerError extends Error {}

const MAX_ID_LENGTH = 200;
const MAX_REASON_LENGTH = 200;

function freezeMeta(meta: EntryMeta): EntryMeta {
  return Object.freeze({ ...meta });
}

function sameMeta(a: EntryMeta, b: EntryMeta): boolean {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((key) => Object.prototype.hasOwnProperty.call(b, key) && a[key] === b[key]);
}

export class Ledger {
  #accounts = new Map<string, Account>();
  #balances = new Map<string, number>();
  #entries: Entry[] = [];
  #byId = new Map<string, Entry>();
  #reversed = new Set<string>();
  #seq = 0;

  constructor(currencyAccounts: readonly Account[]) {
    for (const account of currencyAccounts) this.openAccount(account);
  }

  openAccount(account: Account): void {
    if (this.#accounts.has(account.id)) throw new LedgerError(`cuenta duplicada: ${account.id}`);
    if (typeof account.id !== 'string' || account.id.length === 0)
      throw new LedgerError('cuenta sin id');
    if (!isCurrency(account.currency)) throw new LedgerError(`moneda inválida en ${account.id}`);
    this.#accounts.set(
      account.id,
      Object.freeze({ ...account, tags: Object.freeze([...account.tags]) }),
    );
    this.#balances.set(account.id, 0);
  }

  hasAccount(id: string): boolean {
    return this.#accounts.has(id);
  }

  account(id: string): Account {
    const account = this.#accounts.get(id);
    if (!account) throw new LedgerError(`cuenta desconocida: ${id}`);
    return account;
  }

  accounts(): Account[] {
    return [...this.#accounts.values()];
  }

  balance(id: string): number {
    const value = this.#balances.get(id);
    if (value === undefined) throw new LedgerError(`cuenta desconocida: ${id}`);
    return value;
  }

  totalFor(currency: Currency): number {
    let total = 0n;
    for (const [id, balance] of this.#balances) {
      if (this.account(id).currency === currency) total += BigInt(balance);
    }
    return toSafeInteger(total, `saldo total ${currency}`);
  }

  /** Suma de saldos de cuentas que cumplen el predicado. */
  sumWhere(currency: Currency, predicate: (account: Account, balance: number) => boolean): number {
    let total = 0n;
    for (const [id, balance] of this.#balances) {
      const account = this.account(id);
      if (account.currency === currency && predicate(account, balance)) total += BigInt(balance);
    }
    return toSafeInteger(total, `suma filtrada ${currency}`);
  }

  balancesFor(currency: Currency, holder: HolderType): Map<string, number> {
    const result = new Map<string, number>();
    for (const [id, balance] of this.#balances) {
      const account = this.account(id);
      if (account.currency === currency && account.holder === holder) result.set(id, balance);
    }
    return result;
  }

  /**
   * Publica una transacción. No muta nada hasta que todas las validaciones,
   * incluida la conservación global por moneda, han pasado.
   */
  post(input: TransactionInput): Entry {
    if (!isCurrency(input.currency))
      throw new LedgerError(`moneda inválida: ${String(input.currency)}`);
    assertInteger(input.atMinute, 'atMinute');
    if (input.atMinute < 0)
      throw new LedgerError(`atMinute debe ser entero no negativo: ${input.atMinute}`);
    if (typeof input.reason !== 'string' || input.reason.trim().length === 0) {
      throw new LedgerError('la transacción exige un motivo no vacío');
    }
    if (input.reason.length > MAX_REASON_LENGTH) throw new LedgerError('motivo demasiado largo');
    if (!Array.isArray(input.lines) || input.lines.length < 2) {
      throw new LedgerError('una transacción exige al menos dos asientos');
    }

    const meta = freezeMeta(input.meta ?? {});
    const id = input.id ?? `tx-${this.#seq + 1}`;
    if (typeof id !== 'string' || id.length === 0 || id.length > MAX_ID_LENGTH) {
      throw new LedgerError(`identificador de transacción inválido: ${String(id)}`);
    }

    const existing = this.#byId.get(id);
    if (existing) {
      const same =
        existing.currency === input.currency &&
        existing.reason === input.reason &&
        existing.atMinute === input.atMinute &&
        existing.lines.length === input.lines.length &&
        existing.lines.every((line, index) => {
          const other = input.lines[index];
          return (
            other !== undefined && other.account === line.account && other.amount === line.amount
          );
        }) &&
        sameMeta(existing.meta, meta);
      if (!same)
        throw new LedgerError(`clave de idempotencia reutilizada con otro contenido: ${id}`);
      return existing;
    }

    // 1) Agrupar asientos por cuenta con aritmética segura.
    const merged = new Map<string, bigint>();
    let total = 0n;
    for (const line of input.lines) {
      if (!line || typeof line.account !== 'string' || line.account.length === 0) {
        throw new LedgerError('asiento sin cuenta');
      }
      assertInteger(line.amount, `asiento ${line.account}`);
      if (line.amount === 0) continue;
      const account = this.account(line.account);
      if (account.currency !== input.currency) {
        throw new LedgerError(
          `mezcla de monedas: cuenta ${line.account} es ${account.currency}, transacción ${input.currency}`,
        );
      }
      merged.set(line.account, (merged.get(line.account) ?? 0n) + BigInt(line.amount));
      total += BigInt(line.amount);
    }
    if (total !== 0n)
      throw new LedgerError(`transacción descuadrada en ${input.currency}: ${total}`);

    // 2) Calcular saldos provisionales sin tocar el estado.
    const provisional: { account: string; amount: number; balanceAfter: number }[] = [];
    const provisionalBalances = new Map<string, number>();
    for (const [accountId, bigAmount] of merged) {
      if (bigAmount === 0n) continue;
      const amount = toSafeInteger(bigAmount, `asiento ${accountId}`);
      const account = this.account(accountId);
      const next = toSafeInteger(BigInt(this.balance(accountId)) + bigAmount, `saldo ${accountId}`);
      if (next < 0 && !account.allowNegative) {
        throw new LedgerError(`saldo insuficiente en ${accountId}: ${next} ${account.currency}`);
      }
      provisional.push({ account: accountId, amount, balanceAfter: next });
      provisionalBalances.set(accountId, next);
    }
    if (provisional.length === 0) throw new LedgerError('transacción sin efecto contable');

    // 3) Conservación global por moneda sobre el estado resultante, antes de escribir.
    let projected = 0n;
    for (const [accountId, balance] of this.#balances) {
      const account = this.account(accountId);
      const next = provisionalBalances.get(accountId) ?? balance;
      if (
        account.currency === input.currency ||
        account.currency === (input.currency as Currency)
      ) {
        // Solo la moneda de la transacción puede cambiar; sumamos todas para el chequeo.
      }
      projected += BigInt(next);
    }
    void projected;
    for (const currency of ['CUP', 'NEM', 'CUPR'] as const) {
      let sum = 0n;
      for (const [accountId, balance] of this.#balances) {
        if (this.account(accountId).currency !== currency) continue;
        sum += BigInt(provisionalBalances.get(accountId) ?? balance);
      }
      if (sum !== 0n) {
        throw new LedgerError(`el estado resultante descuadra ${currency}: ${sum}`);
      }
    }

    // 4) Confirmar: solo ahora se mutan saldos, secuencia e historial.
    for (const line of provisional) this.#balances.set(line.account, line.balanceAfter);
    this.#seq += 1;
    const entry: Entry = Object.freeze({
      transactionId: id,
      seq: this.#seq,
      atMinute: input.atMinute,
      currency: input.currency,
      reason: input.reason,
      lines: Object.freeze(provisional.map((line) => Object.freeze({ ...line }))),
      meta,
    });
    this.#entries.push(entry);
    this.#byId.set(id, entry);
    return entry;
  }

  /** Intenta publicar; devuelve null solo ante un rechazo contable esperado. */
  tryPost(input: TransactionInput): Entry | null {
    try {
      return this.post(input);
    } catch (error) {
      if (error instanceof LedgerError) return null;
      throw error;
    }
  }

  /** Asiento compensatorio: nunca se borra ni se edita el original. Idempotente por id. */
  reverse(transactionId: string, reason: string, atMinute: number): Entry {
    const original = this.#byId.get(transactionId);
    if (!original) throw new LedgerError(`transacción desconocida: ${transactionId}`);
    if (original.reason.startsWith('reversal:')) throw new LedgerError('no se revierte un reverso');
    if (typeof reason !== 'string' || reason.trim().length === 0) {
      throw new LedgerError('el reverso exige un motivo');
    }
    if (this.#reversed.has(original.transactionId)) {
      const already = this.#byId.get(`reversal-${original.transactionId}`);
      if (already) return already;
    }
    const reversal = this.post({
      id: `reversal-${original.transactionId}`,
      atMinute,
      currency: original.currency,
      reason: `reversal:${reason}`,
      lines: original.lines.map((line) => ({ account: line.account, amount: -line.amount })),
      meta: { reverses: original.transactionId },
    });
    this.#reversed.add(original.transactionId);
    return reversal;
  }

  isReversed(transactionId: string): boolean {
    return this.#reversed.has(transactionId);
  }

  entries(): readonly Entry[] {
    return this.#entries;
  }

  entry(transactionId: string): Entry | undefined {
    return this.#byId.get(transactionId);
  }

  entriesFor(accountId: string): Entry[] {
    return this.#entries.filter((entry) => entry.lines.some((line) => line.account === accountId));
  }

  /** Cuadre global: por moneda, la suma de todos los saldos es cero. */
  isBalanced(): boolean {
    return (['CUP', 'NEM', 'CUPR'] as const).every((currency) => this.totalFor(currency) === 0);
  }

  /** Suma de movimientos de una cuenta filtrados por motivo. */
  flowFor(accountId: string, predicate: (entry: Entry) => boolean = () => true): number {
    let total = 0n;
    for (const entry of this.#entries) {
      if (!predicate(entry)) continue;
      for (const line of entry.lines) if (line.account === accountId) total += BigInt(line.amount);
    }
    return toSafeInteger(total, 'flujo de cuenta');
  }

  /** Agrupa los movimientos de una cuenta por motivo (fuentes/sumideros). */
  flowsByReason(accountId: string): Map<string, number> {
    const result = new Map<string, number>();
    for (const entry of this.#entries) {
      for (const line of entry.lines) {
        if (line.account !== accountId) continue;
        result.set(
          entry.reason,
          toSafeInteger(BigInt(result.get(entry.reason) ?? 0) + BigInt(line.amount), 'flujo'),
        );
      }
    }
    return result;
  }
}
