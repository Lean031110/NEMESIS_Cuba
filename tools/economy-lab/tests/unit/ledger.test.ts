import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Ledger, LedgerError, type Account } from '../../src/core/ledger.ts';

function account(id: string, currency: Account['currency'], allowNegative = false): Account {
  return { id, currency, kind: 'wallet', holder: 'household', label: id, allowNegative, tags: [] };
}

function makeLedger(): Ledger {
  return new Ledger([
    account('a', 'CUP'),
    account('b', 'CUP'),
    account('issue', 'CUP', true),
    account('nem', 'NEM'),
    account('nem-issue', 'NEM', true),
    account('cupr', 'CUPR'),
    account('cupr-issue', 'CUPR', true),
  ]);
}

test('una transacción descuadrada se rechaza', () => {
  const ledger = makeLedger();
  assert.throws(
    () =>
      ledger.post({
        id: 't1',
        atMinute: 0,
        currency: 'CUP',
        reason: 'test',
        lines: [
          { account: 'a', amount: 10 },
          { account: 'b', amount: -9 },
        ],
      }),
    LedgerError,
  );
});

test('no se permite sobregiro en carteras normales', () => {
  const ledger = makeLedger();
  ledger.post({
    id: 't1',
    atMinute: 0,
    currency: 'CUP',
    reason: 'test',
    lines: [
      { account: 'a', amount: 10 },
      { account: 'issue', amount: -10 },
    ],
  });
  assert.throws(
    () =>
      ledger.post({
        id: 't2',
        atMinute: 1,
        currency: 'CUP',
        reason: 'test',
        lines: [
          { account: 'a', amount: -20 },
          { account: 'b', amount: 20 },
        ],
      }),
    /saldo insuficiente/,
  );
});

test('las monedas nunca se mezclan', () => {
  const ledger = makeLedger();
  assert.throws(
    () =>
      ledger.post({
        id: 'mix',
        atMinute: 0,
        currency: 'CUP',
        reason: 'test',
        lines: [
          { account: 'a', amount: 10 },
          { account: 'nem', amount: -10 },
        ],
      }),
    /mezcla de monedas/,
  );
});

test('idempotencia: repetir la misma clave no duplica y cambiarla falla', () => {
  const ledger = makeLedger();
  const input = {
    id: 'same',
    atMinute: 0,
    currency: 'CUP' as const,
    reason: 'test',
    lines: [
      { account: 'a', amount: 10 },
      { account: 'issue', amount: -10 },
    ],
  };
  ledger.post(input);
  ledger.post(input);
  assert.equal(ledger.balance('a'), 10);
  assert.throws(
    () =>
      ledger.post({
        ...input,
        lines: [
          { account: 'a', amount: 20 },
          { account: 'issue', amount: -20 },
        ],
      }),
    /idempotencia/,
  );
});

test('reverso compensatorio conserva el original y devuelve el saldo', () => {
  const ledger = makeLedger();
  ledger.post({
    id: 't1',
    atMinute: 0,
    currency: 'CUP',
    reason: 'pay',
    lines: [
      { account: 'a', amount: 100 },
      { account: 'issue', amount: -100 },
    ],
  });
  ledger.reverse('t1', 'error', 5);
  assert.equal(ledger.balance('a'), 0);
  assert.equal(ledger.entries().length, 2);
  assert.equal(ledger.entries()[0]?.reason, 'pay');
  assert.throws(() => ledger.reverse('reversal-t1', 'x', 6));
});

test('el libro siempre cuadra por moneda', () => {
  const ledger = makeLedger();
  ledger.post({
    id: 'c1',
    atMinute: 0,
    currency: 'CUP',
    reason: 'x',
    lines: [
      { account: 'a', amount: 500 },
      { account: 'issue', amount: -500 },
    ],
  });
  ledger.post({
    id: 'n1',
    atMinute: 0,
    currency: 'NEM',
    reason: 'x',
    lines: [
      { account: 'nem', amount: 20 },
      { account: 'nem-issue', amount: -20 },
    ],
  });
  ledger.post({
    id: 'r1',
    atMinute: 0,
    currency: 'CUPR',
    reason: 'x',
    lines: [
      { account: 'cupr', amount: 30 },
      { account: 'cupr-issue', amount: -30 },
    ],
  });
  assert.equal(ledger.isBalanced(), true);
  assert.equal(ledger.totalFor('CUP'), 0);
  assert.equal(ledger.totalFor('NEM'), 0);
  assert.equal(ledger.totalFor('CUPR'), 0);
});

test('fuentes y sumideros se reconstruyen por motivo', () => {
  const ledger = makeLedger();
  ledger.post({
    id: 's1',
    atMinute: 0,
    currency: 'CUP',
    reason: 'issue',
    lines: [
      { account: 'a', amount: 100 },
      { account: 'issue', amount: -100 },
    ],
  });
  ledger.post({
    id: 's2',
    atMinute: 1,
    currency: 'CUP',
    reason: 'issue',
    lines: [
      { account: 'b', amount: 50 },
      { account: 'issue', amount: -50 },
    ],
  });
  assert.equal(ledger.flowFor('issue'), -150);
  assert.equal(ledger.flowsByReason('issue').get('issue'), -150);
});
