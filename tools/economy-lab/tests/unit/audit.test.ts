/**
 * Pruebas de auditoría: reproducen los defectos encontrados en la revisión del
 * laboratorio y verifican que las correcciones conservan las invariantes.
 *
 * Cada grupo ataca un mecanismo concreto:
 * - atomicidad e inmutabilidad del libro;
 * - precisión monetaria cerca del límite entero seguro;
 * - liquidación exacta NEM → CUP-R y tope por ciclo;
 * - convención temporal de choques;
 * - idempotencia de remesas por ciclo;
 * - ciclo de vida del préstamo (mora, impago, castigo);
 * - métricas de alimentos y fuerza laboral;
 * - validación de configuración.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Ledger, LedgerError, type Account } from '../../src/core/ledger.ts';
import { allocate, applyRate, midpoint, mulBp, simpleInterest } from '../../src/core/money.ts';
import { settleCuprSpend, settlePremiumConversion } from '../../src/monetary/exchange.ts';
import {
  claimRemittance,
  claimWindows,
  createRemittances,
  remittanceKey,
} from '../../src/monetary/remittances.ts';
import {
  accrueLoanInterest,
  createBank,
  createLoan,
  portfolioAtRiskBp,
  settleLoan,
  writeOffLoan,
} from '../../src/banking/bank.ts';
import { transition, restoreTransitions, exportTransitions } from '../../src/businesses/firms.ts';
import { createSimulation } from '../../src/engine/simulation.ts';
import { getScenario } from '../../src/scenarios/catalog.ts';
import { runScenarioWithSeed } from '../../src/scenarios/suite.ts';
import { BASE_CONFIG, assertConfig, mergeConfig } from '../../src/config.ts';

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
  ]);
}

test('libro: un rechazo no deja saldos, secuencia ni historial alterados', () => {
  const ledger = makeLedger();
  ledger.post({
    id: 'seed',
    atMinute: 0,
    currency: 'CUP',
    reason: 'seed',
    lines: [
      { account: 'a', amount: 100 },
      { account: 'issue', amount: -100 },
    ],
  });
  const before = [ledger.balance('a'), ledger.balance('b'), ledger.balance('issue')];
  const entriesBefore = ledger.entries().length;
  assert.throws(
    () =>
      ledger.post({
        atMinute: 1,
        currency: 'CUP',
        reason: 'bad',
        lines: [
          { account: 'a', amount: -200 },
          { account: 'b', amount: 200 },
        ],
      }),
    /saldo insuficiente/,
  );
  assert.deepEqual([ledger.balance('a'), ledger.balance('b'), ledger.balance('issue')], before);
  assert.equal(ledger.entries().length, entriesBefore);
  // La secuencia no avanzó: la siguiente transacción implícita usa tx-2.
  const next = ledger.post({
    atMinute: 2,
    currency: 'CUP',
    reason: 'ok',
    lines: [
      { account: 'b', amount: 1 },
      { account: 'issue', amount: -1 },
    ],
  });
  assert.equal(next.transactionId, 'tx-2');
});

test('libro: la identidad incluye minuto y metadatos, no solo motivo y asientos', () => {
  const ledger = makeLedger();
  const base = {
    id: 'same',
    atMinute: 0,
    currency: 'CUP' as const,
    reason: 'pay',
    lines: [
      { account: 'a', amount: 10 },
      { account: 'issue', amount: -10 },
    ],
    meta: { batch: 'x' },
  };
  ledger.post(base);
  assert.throws(() => ledger.post({ ...base, atMinute: 1 }), LedgerError);
  assert.throws(() => ledger.post({ ...base, meta: { batch: 'y' } }), LedgerError);
  assert.throws(() => ledger.post({ ...base, meta: { batch: 'x', extra: 1 } }), LedgerError);
  // Misma operación exacta: no se duplica.
  ledger.post(base);
  assert.equal(ledger.balance('a'), 10);
});

test('libro: asientos y metadatos son inmutables para los consumidores', () => {
  const ledger = makeLedger();
  const entry = ledger.post({
    id: 'frozen',
    atMinute: 0,
    currency: 'CUP',
    reason: 'pay',
    lines: [
      { account: 'a', amount: 10 },
      { account: 'issue', amount: -10 },
    ],
    meta: { batch: 'x' },
  });
  assert.equal(Object.isFrozen(entry), true);
  assert.equal(Object.isFrozen(entry.lines), true);
  assert.equal(Object.isFrozen(entry.lines[0]), true);
  assert.equal(Object.isFrozen(entry.meta), true);
  assert.throws(() => {
    (entry as unknown as { reason: string }).reason = 'tampered';
  }, TypeError);
  assert.throws(() => {
    (entry.lines[0] as unknown as { amount: number }).amount = 999;
  }, TypeError);
});

test('libro: el reverso es idempotente y conserva el original', () => {
  const ledger = makeLedger();
  ledger.post({
    id: 'p',
    atMinute: 0,
    currency: 'CUP',
    reason: 'pay',
    lines: [
      { account: 'a', amount: 50 },
      { account: 'issue', amount: -50 },
    ],
  });
  const first = ledger.reverse('p', 'error', 1);
  const second = ledger.reverse('p', 'error', 5);
  assert.equal(first.transactionId, second.transactionId);
  assert.equal(ledger.entries().length, 2);
  assert.equal(ledger.balance('a'), 0);
  assert.equal(ledger.isReversed('p'), true);
});

test('libro: suma fusionada y asiento individual fuera de rango se rechazan sin mutar', () => {
  const ledger = makeLedger();
  const huge = Number.MAX_SAFE_INTEGER;
  assert.throws(
    () =>
      ledger.post({
        atMinute: 0,
        currency: 'CUP',
        reason: 'overflow',
        lines: [
          { account: 'a', amount: huge },
          { account: 'a', amount: huge },
          { account: 'issue', amount: -2 * huge },
        ],
      }),
    /entero seguro|desbordamiento/,
  );
  assert.equal(ledger.balance('a'), 0);
  assert.equal(ledger.entries().length, 0);
  assert.throws(
    () =>
      ledger.post({
        atMinute: 0,
        currency: 'CUP',
        reason: 'x',
        lines: [
          { account: 'nope', amount: 1 },
          { account: 'issue', amount: -1 },
        ],
      }),
    /cuenta desconocida/,
  );
  assert.throws(
    () =>
      ledger.post({
        atMinute: -1,
        currency: 'CUP',
        reason: 'x',
        lines: [
          { account: 'a', amount: 1 },
          { account: 'issue', amount: -1 },
        ],
      }),
    /no negativo/,
  );
  assert.throws(
    () =>
      ledger.post({
        atMinute: 0,
        currency: 'CUP',
        reason: '   ',
        lines: [
          { account: 'a', amount: 1 },
          { account: 'issue', amount: -1 },
        ],
      }),
    /motivo/,
  );
});

test('dinero: los productos intermedios usan BigInt sin perder precisión', () => {
  const max = Number.MAX_SAFE_INTEGER;
  assert.equal(mulBp(max, 10_000), max);
  assert.equal(mulBp(max, 5_000), Math.floor(max / 2));
  assert.equal(applyRate(max, 10_000), max);
  assert.equal(simpleInterest(1_000_000, 1_200, 30), applyRate(1_000_000, 36_000));
  assert.equal(midpoint(max, max), max);
  assert.equal(midpoint(-max, -max), -max);
  assert.equal(midpoint(max, max - 3), max - 2);
  assert.throws(() => mulBp(max, 20_000), /desbordamiento/);
});

test('dinero: allocate reparte exacto con 1, 2, 3, 7 y 101 pesos', () => {
  for (const size of [1, 2, 3, 7, 101]) {
    for (const amount of [0, 1, 7, 1_000_003, 999_999_937]) {
      const weights = Array.from({ length: size }, (_, index) => ((index * 37) % 11) + 1);
      const parts = allocate(amount, weights);
      assert.equal(
        parts.reduce((acc, value) => acc + value, 0),
        amount,
        `size=${size} amount=${amount}`,
      );
      assert.ok(parts.every((value) => value >= 0));
    }
  }
});

test('premium: NEM destruido y CUP-R emitido coinciden exactamente con lo repartido', () => {
  for (const size of [1, 2, 3, 7, 101]) {
    const nems = Array.from({ length: size }, (_, index) => 70 + ((index * 13) % 97));
    const settlement = settlePremiumConversion({
      nems,
      rateCup: 10_000,
      spreadBp: 500,
      perCycleCapCupr: 0,
      shareBp: 1_000,
    });
    assert.equal(
      settlement.nemDebits.reduce((acc, value) => acc + value, 0),
      settlement.nemSpent,
      `n=${size}`,
    );
    assert.equal(
      settlement.cuprCredits.reduce((acc, value) => acc + value, 0),
      settlement.netCupr,
      `n=${size}`,
    );
    assert.ok(settlement.nemDebits.every((value, index) => value <= (nems[index] ?? 0)));
    assert.equal(settlement.netCupr, settlement.grossCupr - settlement.feeCupr);
    assert.ok(settlement.nemSpent > 0);
  }
});

test('premium: el tope por ciclo se aplica de verdad y el gasto cosmético no crea unidades', () => {
  const capped = settlePremiumConversion({
    nems: [1_000, 1_000, 1_000],
    rateCup: 10_000,
    spreadBp: 500,
    perCycleCapCupr: 1_500,
    shareBp: 10_000,
  });
  assert.equal(capped.capped, true);
  assert.ok(capped.netCupr <= 1_500, `neto=${capped.netCupr}`);
  const spend = settleCuprSpend(capped.cuprCredits, 1_000);
  assert.equal(
    spend.debits.reduce((acc, value) => acc + value, 0),
    spend.spent,
  );
  assert.ok(spend.spent <= capped.netCupr);
  const oneAgent = settlePremiumConversion({
    nems: [3],
    rateCup: 10_000,
    spreadBp: 0,
    perCycleCapCupr: 50_000,
    shareBp: 10_000,
  });
  assert.equal(oneAgent.netCupr, 30_000);
  assert.deepEqual([...oneAgent.nemDebits], [3]);
});

test('eventos: un choque de 1, 2 y 30 días afecta exactamente a sus días', () => {
  const coverageFor = (durationDays: number, days = 12): number[] => {
    const result = createSimulation({
      days,
      household: { households: 100 },
      seed: 5,
      scenarioId: `event-${durationDays}`,
      shocks: { startDay: 5, durationDays, energyGenerationBp: 0 },
    }).run();
    return result.series.map((snapshot) => snapshot.minEnergyCoverageBp);
  };
  const one = coverageFor(1);
  assert.deepEqual(one.slice(4, 7), [10_000, 0, 10_000]);
  const two = coverageFor(2);
  assert.deepEqual(two.slice(4, 8), [10_000, 0, 0, 10_000]);
  const thirty = coverageFor(30, 40);
  assert.equal(thirty[4], 10_000);
  assert.ok(thirty.slice(5, 35).every((value) => value === 0));
  assert.equal(thirty[35], 10_000);
});

test('eventos: el fallo de empresa ocurre en el día programado, no antes', () => {
  const result = createSimulation({
    days: 12,
    household: { households: 300 },
    seed: 9,
    scenarioId: 'failure-day',
    shocks: { startDay: 6, employerFailure: true },
  }).run();
  const bankruptDays = result.series
    .filter((snapshot) => snapshot.firmBankrupt > 0)
    .map((snapshot) => snapshot.day);
  assert.equal(bankruptDays[0], 6);
});

test('remesas: ventanas semiabiertas y varias por día, sin reinicio', () => {
  const windows = claimWindows(0, 1440, 180, 30);
  assert.equal(windows.length, 8);
  assert.deepEqual(windows[0], { cycle: 0, startMinute: 0, endMinute: 30, claimMinute: 29 });
  assert.deepEqual(windows[7], {
    cycle: 7,
    startMinute: 1_260,
    endMinute: 1_290,
    claimMinute: 1_289,
  });
  const state = createRemittances(10_000);
  state.issuedAtMinute = 180;
  state.expiresAtMinute = 210;
  const within = claimRemittance({
    state,
    minute: 209,
    windowMinutes: 30,
    amount: 500,
    householdLastCycle: -1,
    currentCycle: 1,
    budgetAvailable: 10_000,
    active: true,
  });
  assert.equal(within.granted, true);
  const atEnd = claimRemittance({
    state,
    minute: 210,
    windowMinutes: 30,
    amount: 500,
    householdLastCycle: -1,
    currentCycle: 1,
    budgetAvailable: 10_000,
    active: true,
  });
  assert.equal(atEnd.granted, false);
  assert.equal(atEnd.reason, 'outside_window');
  const duplicate = claimRemittance({
    state,
    minute: 205,
    windowMinutes: 30,
    amount: 500,
    householdLastCycle: 1,
    currentCycle: 1,
    budgetAvailable: 10_000,
    active: true,
  });
  assert.equal(duplicate.reason, 'duplicate_cycle');
  assert.equal(remittanceKey(7, 3), '7:3');
});

test('banco: mora, pago parcial, impago y castigo con cartera en riesgo medible', () => {
  const bank = createBank();
  const loan = createLoan({
    firmId: 'f',
    principal: 12_000,
    rateBpYear: 3_650,
    termDays: 120,
    atMinute: 0,
  });
  bank.loans.set('f', loan);
  // Sin caja durante tres días: aparecen atrasos y mora.
  for (let day = 0; day < 3; day += 1) {
    accrueLoanInterest(loan);
    const settlement = settleLoan(loan, 0);
    assert.equal(settlement.paid, 0);
    assert.ok(settlement.shortfall > 0);
  }
  assert.equal(loan.status, 'delinquent');
  assert.ok(loan.arrears > 0);
  assert.ok(portfolioAtRiskBp(bank) > 0);
  // Pago parcial: reduce atrasos pero no cancela.
  accrueLoanInterest(loan);
  const partial = settleLoan(loan, 1_000);
  assert.ok(partial.paid > 0 && partial.paid <= 1_000);
  assert.ok(loan.outstanding > 0);
  // Impago: los atrasos superan la mitad del saldo.
  for (let day = 0; day < 120; day += 1) {
    accrueLoanInterest(loan);
    settleLoan(loan, 0);
  }
  assert.equal(loan.status, 'defaulted');
  const before = portfolioAtRiskBp(bank);
  assert.equal(before, 10_000);
  const lost = writeOffLoan(loan, bank);
  assert.ok(lost > 0);
  assert.equal(loan.status, 'written_off');
  assert.equal(loan.outstanding, 0);
  assert.equal(bank.writeOffs, lost);
  // Con la cartera viva vacía no hay exposición; el castigo se informa aparte.
  assert.equal(portfolioAtRiskBp(bank), 0);
});

test('banco integrado: credit-default produce impagos reales y concilia la cartera', () => {
  const simulation = createSimulation({
    days: 365,
    household: { households: 3_000 },
    firm: { initialCapitalCup: 400_000 },
    treasury: { initialCashCup: 20_000_000 },
    bank: { loansEnabled: true, loanRateBpYear: 4_500, loanTermDays: 45, maxLoanCup: 1_500_000 },
    shocks: { startDay: 60, durationDays: 250, demandBp: 3_000, layoffBp: 4_000 },
    scenarioId: 'audit-credit',
  });
  const result = simulation.run();
  assert.equal(result.summary.reconciles, true, result.invariantFailures.join(' | '));
  assert.ok(simulation.bank.writeOffs > 0, 'el escenario debe castigar al menos un préstamo');
  assert.ok(
    result.series.some((snapshot) => snapshot.bankNplBp > 0),
    'la cartera en riesgo debe ser observable antes del castigo',
  );
  const loanMirrors = simulation.firmWorld.firms.reduce((acc, firm) => acc + firm.loanPrincipal, 0);
  const book = [...simulation.bank.loans.values()]
    .filter((loan) => loan.status !== 'repaid' && loan.status !== 'written_off')
    .reduce((acc, loan) => acc + loan.outstanding, 0);
  assert.equal(loanMirrors, book);
  assert.equal(result.summary.bankWriteOffs, simulation.bank.writeOffs);
});

test('premium integrado: NEM y CUP-R de agentes concilian con el libro y respetan el tope', () => {
  const simulation = createSimulation({
    days: 90,
    household: { households: 300, premiumHouseholdsBp: 2_000 },
    exchange: { perCycleCapCupr: 50_000 },
    scenarioId: 'audit-premium',
  });
  const result = simulation.run();
  assert.equal(result.summary.reconciles, true, result.invariantFailures.join(' | '));
  assert.ok(simulation.agents.sumNem() >= 0);
  let nemPool = 0;
  let cuprPool = 0;
  let cuprIssued = 0;
  for (const account of simulation.ledger.accounts()) {
    if (account.currency === 'NEM' && account.kind === 'wallet')
      nemPool += simulation.ledger.balance(account.id);
    if (account.currency === 'CUPR' && account.kind === 'wallet')
      cuprPool += simulation.ledger.balance(account.id);
    if (account.id === 'sys:cupr:issued') cuprIssued += -simulation.ledger.balance(account.id);
  }
  assert.equal(simulation.agents.sumNem(), nemPool);
  assert.equal(simulation.agents.sumCupr(), cuprPool);
  assert.ok(result.summary.premiumCuprConverted > 0);
  // Cada ciclo de 30 días convierte como máximo el tope global.
  assert.ok(
    result.summary.premiumCuprConverted <= 50_000 * 4,
    `convertido=${result.summary.premiumCuprConverted}`,
  );
  assert.ok(cuprIssued >= result.summary.premiumCuprConverted);
});

test('alimentos: la necesidad no cubierta se mide después de comprar, en unidades', () => {
  const result = createSimulation({
    days: 40,
    household: { households: 300 },
    seed: 11,
    scenarioId: 'food-audit',
    shocks: { startDay: 5, durationDays: 30, demandBp: 20_000, energyGenerationBp: 2_000 },
  }).run();
  const last = result.series[result.series.length - 1];
  assert.ok(last !== undefined);
  assert.ok(last.foodMissedUnits > 0, 'la escasez debe producir necesidad no cubierta');
  assert.ok(
    last.unmetFoodUnits <= last.foodMissedUnits,
    'las unidades sin existencias no pueden superar la necesidad total',
  );
  assert.equal(result.summary.reconciles, true);
});

test('fuerza laboral: la inactividad no se cuenta como desempleo', () => {
  const simulation = createSimulation({
    days: 1,
    household: { households: 500 },
    seed: 4,
    scenarioId: 'labour-audit',
  });
  let eligible = 0;
  for (let i = 0; i < simulation.agents.count; i += 1)
    if (simulation.agents.isWorkingAge(i)) eligible += 1;
  const laborForce = simulation.agents.laborForceCount();
  const inactive = simulation.agents.inactiveCount();
  assert.ok(laborForce < eligible, 'la participación debe excluir a parte de los adultos');
  assert.equal(laborForce + inactive, eligible, 'cada adulto es fuerza laboral o inactivo');
  const result = simulation.run();
  const snapshot = result.series[0];
  assert.equal(snapshot?.laborForce, laborForce);
  assert.ok(
    snapshot !== undefined && snapshot.unemploymentBp >= 0 && snapshot.unemploymentBp <= 10_000,
  );
});

test('configuración: rechaza ticks no diarios, rangos y BANK-001 activado', () => {
  assert.throws(() => assertConfig(mergeConfig(BASE_CONFIG, { tickMinutes: 720 })), /tickMinutes/);
  assert.throws(() => assertConfig(mergeConfig(BASE_CONFIG, { days: 0 })), /days/);
  assert.throws(
    () => assertConfig(mergeConfig(BASE_CONFIG, { household: { premiumHouseholdsBp: 12_000 } })),
    /premiumHouseholdsBp/,
  );
  assert.throws(
    () =>
      assertConfig(
        mergeConfig(BASE_CONFIG, {
          bank: { savingsInterestEnabled: true, savingsInterestBpYear: 500 },
        }),
      ),
    /BANK-001/,
  );
  assert.throws(
    () => assertConfig(mergeConfig(BASE_CONFIG, { market: { salesTaxBp: -1 } })),
    /salesTaxBp/,
  );
  assert.throws(
    () => assertConfig(mergeConfig(BASE_CONFIG, { startIso: 'no-es-fecha' })),
    /startIso/,
  );
});

test('suite: acortar el horizonte desactiva los choques que quedan fuera, sin rechazar la ejecución', () => {
  const definition = getScenario('long-5y');
  const run = runScenarioWithSeed(definition, 3, { days: 5 });
  assert.equal(run.result.summary.days, 5);
  assert.equal(run.result.summary.reconciles, true);
  const withShock = getScenario('blackouts');
  const short = runScenarioWithSeed(withShock, 3, { days: 5 });
  assert.equal(short.result.summary.reconciles, true);
  assert.ok(short.result.series.length >= 5);
  assert.equal(short.result.series.at(-1)?.reconciles, true);
});

test('fuerza laboral: el desempleo nunca es negativo en horizontes largos', () => {
  const simulation = createSimulation(mergeConfig(BASE_CONFIG, { days: 800, seed: 11 }));
  const result = simulation.run();
  for (const snapshot of result.series) {
    assert.ok(snapshot.unemploymentBp >= 0, `desempleo negativo en el día ${snapshot.day}`);
    assert.ok(snapshot.laborForce >= 0);
    assert.ok(snapshot.unemploymentBp <= 10_000);
  }
});

test('préstamos: los atrasos crecen de forma lineal, no exponencial', () => {
  const loan = createLoan({
    firmId: 'f-1',
    principal: 100_000,
    rateBpYear: 3_650,
    termDays: 100,
    atMinute: 0,
  });
  for (let day = 0; day < 20; day += 1) {
    accrueLoanInterest(loan);
    settleLoan(loan, 0);
  }
  // 20 días sin pagar: principal programado 20.000 + interés simple acotado.
  assert.ok(loan.arrears > 0, 'debe haber atrasos');
  assert.ok(loan.arrears < 60_000, `atrasos desbordados: ${loan.arrears}`);
  assert.ok(loan.outstanding + loan.arrears < 200_000, 'la deuda no puede duplicarse en 20 días');
});

test('ECON-106: el cierre inmoviliza existencias e insumos y conserva atrasos', () => {
  const sim = createSimulation({
    days: 12,
    household: { households: 300 },
    seed: 9,
    scenarioId: 'conservar-empresa',
    shocks: { startDay: 6, employerFailure: true },
  });
  for (let i = 0; i < 6; i++) sim.stepDay();
  const target = sim.firmWorld.firms
    .filter((f) => f.active && f.workers > 0)
    .sort((a, b) => b.workers - a.workers || a.id.localeCompare(b.id))[0];
  assert.ok(target);
  target.inventory = 417;
  target.inputStock = 29;
  target.arrears = 301;
  for (let day = 6; day < 12; day++) {
    sim.stepDay();
    assert.equal(target.active, false);
    assert.equal(target.bankruptDay, 6);
    assert.deepEqual([target.inventory, target.inputStock, target.arrears], [417, 29, 301]);
    assert.equal(target.salesToday, 0);
    assert.equal(target.productionToday, 0);
  }
});

test('ECON-106: recuperación por etapas y reimportación sin reescribir la empresa', () => {
  const firm = createSimulation({ seed: 9 }).firmWorld.firms[0];
  assert.ok(firm);
  firm.arrears = 70;
  firm.inventory = 49;
  firm.inputStock = 2;
  firm.loanPrincipal = 99;
  const initial = structuredClone(firm);
  for (const [day, phase] of (['illiquid', 'default', 'suspended', 'insolvent'] as const).entries())
    transition(firm, { phase, day, reason: 'tensión' });
  assert.equal(firm.active, false);
  const before = exportTransitions(firm);
  assert.throws(() => transition(firm, { phase: 'operating', day: 4, reason: 'atajo' }));
  assert.throws(() => transition(firm, { phase: 'restructuring', day: 1, reason: 'retroceso' }));
  assert.throws(() => restoreTransitions(firm, before.replace('TEST_ONLY', 'live')));
  assert.equal(exportTransitions(firm), before);
  transition(firm, { phase: 'restructuring', day: 5, reason: 'plan de pagos' });
  assert.equal(firm.active, false);
  transition(firm, { phase: 'recovered', day: 6, reason: 'ensayo de reapertura' });
  const text = exportTransitions(firm);
  assert.throws(() => restoreTransitions(firm, before));
  restoreTransitions(initial, text);
  restoreTransitions(initial, text);
  assert.deepEqual(initial, firm);
  assert.equal(initial.active, true);
  assert.equal(initial.bankruptDay, 3);
  assert.deepEqual(
    [initial.arrears, initial.inventory, initial.inputStock, initial.loanPrincipal],
    [70, 49, 2, 99],
  );
});

test('ECON-104: cada exportación interregional consume la capacidad común del importador', () => {
  const sim = createSimulation({
    seed: 9,
    days: 2,
    household: { households: 500 },
    shocks: { startDay: 0, transportCapacityBp: 1000 },
  });
  const buyer = sim.firmWorld.firms.find((f) => f.sector === 'goods');
  assert.ok(buyer);
  for (const firm of sim.firmWorld.firms) {
    firm.workers = firm === buyer ? 10 : 0;
    if (firm.sector === 'materials')
      firm.inventory = firm.regionIndex === buyer.regionIndex ? 0 : 100;
  }
  sim.stepDay();
  const shipments = sim.ledger
    .entries()
    .filter((e) => e.reason === 'logistics:import' && e.meta.buyer === buyer.id);
  assert.ok(shipments.length > 0);
  assert.equal(
    shipments.reduce((sum, e) => sum + Number(e.meta.units), 0),
    10,
  );
  for (const e of shipments) {
    const seller = sim.firmWorld.firms.find((f) => f.id === e.meta.seller);
    assert.ok(seller);
    assert.equal(seller.inventory + Number(e.meta.units), 100);
    assert.equal(
      e.lines.reduce((sum, line) => sum + line.amount, 0),
      0,
    );
  }
});
