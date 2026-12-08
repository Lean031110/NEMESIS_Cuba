import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Rng, deriveSeed } from '../../src/core/rng.ts';
import { gini, hhiNormalized, median, quantile } from '../../src/core/stats.ts';
import { claimBodega, createBodega } from '../../src/markets/market.ts';
import {
  claimRemittance,
  createRemittances,
  effectiveRemittance,
  openCycle,
} from '../../src/monetary/remittances.ts';
import {
  assertCuprPurchaseAllowed,
  auditPremiumItem,
  CuprPolicyError,
  isAllowedCuprCategory,
  quoteExchange,
  rejectCuprToCup,
} from '../../src/monetary/exchange.ts';
import { SimClock } from '../../src/core/clock.ts';

test('el PRNG es determinista y los flujos son independientes', () => {
  const a = new Rng(42, 'x');
  const b = new Rng(42, 'x');
  const c = new Rng(42, 'y');
  const seqA = Array.from({ length: 20 }, () => a.nextUint32());
  const seqB = Array.from({ length: 20 }, () => b.nextUint32());
  assert.deepEqual(seqA, seqB);
  const seqC = Array.from({ length: 20 }, () => c.nextUint32());
  assert.notDeepEqual(seqA, seqC);
  assert.equal(deriveSeed('a', 1), deriveSeed('a', 1));
});

test('el PRNG no sale de rango', () => {
  const rng = new Rng(7, 'range');
  for (let i = 0; i < 500; i += 1) {
    const value = rng.nextInt(-5, 5);
    assert.ok(value >= -5 && value <= 5);
    const f = rng.nextFloat();
    assert.ok(f >= 0 && f < 1);
  }
  assert.throws(() => rng.nextInt(5, 1));
});

test('Gini y HHI tienen casos límite correctos', () => {
  assert.equal(gini([10, 10, 10]), 0);
  assert.equal(gini([0, 0]), null);
  assert.ok((gini([0, 0, 100]) ?? 0) > 0.6);
  assert.equal(hhiNormalized([1, 1, 1]), 0);
  assert.equal(hhiNormalized([100]), 0);
  assert.ok((hhiNormalized([100, 0, 0, 0]) ?? 0) > 0.9);
  assert.equal(median([1, 2, 3]), 2);
  assert.equal(quantile([0, 10], 0.1), 1);
});

test('bodega: una entrega por hogar y semana y stock finito', () => {
  const bodega = createBodega();
  bodega.stockFoodUnits = 30;
  assert.equal(claimBodega(bodega, { householdId: 1, week: 4, units: 20 }).granted, true);
  assert.equal(claimBodega(bodega, { householdId: 1, week: 4, units: 20 }).granted, false);
  assert.equal(bodega.rejectedDuplicates, 1);
  assert.equal(claimBodega(bodega, { householdId: 2, week: 4, units: 20 }).granted, false);
  assert.equal(bodega.rejectedNoStock, 1);
  assert.equal(claimBodega(bodega, { householdId: 1, week: 5, units: 10 }).granted, true);
});

test('remesa: ventana absoluta, sin acumulación y con presupuesto', () => {
  const state = createRemittances(1_000);
  openCycle(state, 3, 540, 30);
  const base = {
    state,
    minute: 550,
    windowMinutes: 30,
    amount: 300,
    householdLastCycle: -1,
    currentCycle: 3,
    budgetAvailable: 1_000,
    active: true,
  };
  assert.equal(claimRemittance(base).granted, true);
  assert.equal(claimRemittance({ ...base, householdLastCycle: 3 }).reason, 'duplicate_cycle');
  assert.equal(claimRemittance({ ...base, minute: 600 }).reason, 'outside_window');
  assert.equal(claimRemittance({ ...base, budgetAvailable: 100 }).reason, 'budget_exhausted');
  assert.equal(claimRemittance({ ...base, active: false }).reason, 'inactive');
  assert.equal(effectiveRemittance(300, 20_000, 1_000), 600);
  assert.equal(effectiveRemittance(300, 20_000, 100), 100);
});

test('CADECA: cotización, categorías y rechazo de CUP-R → CUP', () => {
  const quote = quoteExchange(10, 10_000, 500);
  assert.equal(quote.grossCupr, 100_000);
  assert.equal(quote.feeCupr, 5_000);
  assert.equal(quote.netCupr, 95_000);
  assert.equal(isAllowedCuprCategory('cosmetic'), true);
  assert.equal(isAllowedCuprCategory('food'), false);
  assert.throws(() => assertCuprPurchaseAllowed('food', false), CuprPolicyError);
  assert.throws(() => assertCuprPurchaseAllowed('cosmetic', true), /ventaja económica indirecta/);
  assert.throws(() => rejectCuprToCup(), /no puede convertirse/);
});

test('auditoría de artículo premium detecta ventajas indirectas', () => {
  const safe = auditPremiumItem({
    category: 'cosmetic',
    grantsCup: false,
    grantsNem: false,
    grantsIncome: false,
    grantsInventory: false,
    grantsProductionBonusBp: 0,
    grantsSpeedBonusBp: 0,
    grantsEnergy: false,
    grantsJobAccess: false,
    grantsVoteWeight: false,
    grantsAdvertisingReach: false,
    tradable: false,
  });
  assert.equal(safe.safe, true);
  const bad = auditPremiumItem({
    category: 'cosmetic',
    grantsCup: true,
    grantsNem: false,
    grantsIncome: false,
    grantsInventory: false,
    grantsProductionBonusBp: 100,
    grantsSpeedBonusBp: 0,
    grantsEnergy: false,
    grantsJobAccess: false,
    grantsVoteWeight: false,
    grantsAdvertisingReach: false,
    tradable: true,
  });
  assert.equal(bad.safe, false);
  assert.ok(bad.violations.length >= 3);
});

test('reloj usa America/Havana sin offset fijo', () => {
  const clock = new SimClock('2026-12-03T12:00:00.000Z');
  const havana = clock.havana();
  assert.equal(havana.year, 2026);
  assert.equal(clock.minuteOfDay, 0);
  clock.advance(1_440);
  assert.equal(clock.dayIndex, 1);
  assert.match(clock.formatHavana(), /America\/Havana/);
  assert.match(clock.havanaDayKey(), /^\d{4}-\d{2}-\d{2}$/);
});
