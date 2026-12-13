import { describe, expect, it } from 'vitest';
import {
  AccountView,
  EconomyError,
  JournalDraft,
  PostingLine,
  moneySupply,
  sumPostings,
  validateJournal,
} from '../src/index.js';

function account(overrides: Partial<AccountView> = {}): AccountView {
  return { id: 'a-1', currency: 'CUP', balanceMinor: 1_000, allowNegative: false, ...overrides };
}

function draft(lines: readonly PostingLine[], operation = 'economy.transfer'): JournalDraft {
  return {
    operation,
    ruleSet: 'economy-v0',
    actorId: 'character-1',
    idempotencyKey: 'test-key-0001',
    lines,
  };
}

describe('libro mayor de doble partida', () => {
  it('acepta un diario cuadrado y calcula los saldos resultantes', () => {
    const from = account({ id: 'from', balanceMinor: 1_000 });
    const to = account({ id: 'to', balanceMinor: 50 });
    const result = validateJournal(
      draft([
        { accountId: 'from', amountMinor: -200 },
        { accountId: 'to', amountMinor: 200 },
      ]),
      new Map([
        ['from', from],
        ['to', to],
      ]),
    );

    expect(result.currency).toBe('CUP');
    expect(result.lines).toHaveLength(2);
    expect(result.lines[0]?.lineNo).toBe(1);
    expect(result.resultingBalances.get('from')).toBe(800);
    expect(result.resultingBalances.get('to')).toBe(250);
  });

  it('rechaza un diario desbalanceado sin efectos parciales', () => {
    expect(() =>
      validateJournal(
        draft([
          { accountId: 'from', amountMinor: -200 },
          { accountId: 'to', amountMinor: 199 },
        ]),
        new Map([
          ['from', account({ id: 'from' })],
          ['to', account({ id: 'to' })],
        ]),
      ),
    ).toThrowError(EconomyError);
  });

  it('rechaza fondos insuficientes aunque el diario cuadre', () => {
    expect(() =>
      validateJournal(
        draft([
          { accountId: 'from', amountMinor: -5_000 },
          { accountId: 'to', amountMinor: 5_000 },
        ]),
        new Map([
          ['from', account({ id: 'from', balanceMinor: 100 })],
          ['to', account({ id: 'to' })],
        ]),
      ),
    ).toThrowError(/insufficient|fondos|quedaría/i);
  });

  it('rechaza mezclar divisas en un diario', () => {
    expect(() =>
      validateJournal(
        draft([
          { accountId: 'cup', amountMinor: -100 },
          { accountId: 'nem', amountMinor: 100 },
        ]),
        new Map([
          ['cup', account({ id: 'cup', currency: 'CUP' })],
          ['nem', account({ id: 'nem', currency: 'NEM' })],
        ]),
      ),
    ).toThrowError(expect.objectContaining({ code: 'journal_mixed_currency' }));
  });

  it('rechaza diarios vacíos, importes cero y cuentas inexistentes', () => {
    expect(() => validateJournal(draft([]), new Map())).toThrowError(EconomyError);
    expect(() =>
      validateJournal(draft([{ accountId: 'a', amountMinor: 0 }]), new Map([['a', account()]])),
    ).toThrowError(EconomyError);
    expect(() =>
      validateJournal(draft([{ accountId: 'missing', amountMinor: 1 }]), new Map()),
    ).toThrowError(EconomyError);
  });

  it('permite negativo solo en cuentas de emisión', () => {
    const issuer = account({ id: 'issuer', allowNegative: true, balanceMinor: -1_000 });
    const player = account({ id: 'player' });
    const result = validateJournal(
      draft(
        [
          { accountId: 'issuer', amountMinor: -500 },
          { accountId: 'player', amountMinor: 500 },
        ],
        'economy.grant',
      ),
      new Map([
        ['issuer', issuer],
        ['player', player],
      ]),
    );
    expect(result.resultingBalances.get('issuer')).toBe(-1_500);
  });

  it('la oferta monetaria global siempre suma cero con emisión', () => {
    const issuer = -9_000;
    const wallets = [3_000, 2_500, 2_000, 1_500];
    expect(moneySupply([issuer, ...wallets])).toBe(0);
    expect(sumPostings([{ accountId: 'x', amountMinor: 5 }])).toBe(5);
  });
});
