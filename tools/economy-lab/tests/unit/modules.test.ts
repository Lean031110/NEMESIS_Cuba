import { test } from 'node:test';
import assert from 'node:assert/strict';
import { add, clamp, isCurrency, maxOf, midpoint, minOf, sub, sum } from '../../src/core/money.ts';
import { coefficientOfVariation, distributionSummary } from '../../src/core/stats.ts';
import {
  accrueLoanInterest,
  classifyLoan,
  createBank,
  evaluateLoan,
  liquidityRatioBp,
  portfolioAtRiskBp,
  totalOutstanding,
} from '../../src/banking/bank.ts';
import {
  computeTaxes,
  createTreasury,
  payrollCoverageDays,
  spendWithinCash,
} from '../../src/treasury/treasury.ts';
import {
  initialPrice,
  payWages,
  produce,
  splitRevenue,
  updateFirmPrice,
  type Firm,
} from '../../src/businesses/firms.ts';
import { BASE_CONFIG } from '../../src/config.ts';
import {
  cpi,
  createMarkets,
  importQuotes,
  observeMarket,
  priceDispersion,
} from '../../src/markets/market.ts';
import { createEnergyState, dispatchEnergy, gridMaintenanceCost } from '../../src/energy/grid.ts';
import { REGIONS } from '../../src/domain/geography.ts';
import {
  allocateHouseholds,
  distanceKm,
  neighbors,
  totalPopulationWeight,
} from '../../src/domain/geography.ts';

test('utilidades monetarias y de distribución', () => {
  assert.equal(add(2, 3), 5);
  assert.equal(sub(5, 2), 3);
  assert.equal(sum([1, 2, 3]), 6);
  assert.equal(clamp(15, 0, 10), 10);
  assert.equal(maxOf([1, 9, 3]), 9);
  assert.equal(minOf([4, 2, 8]), 2);
  assert.equal(midpoint(3, 8), 5);
  assert.equal(isCurrency('CUP'), true);
  assert.equal(isCurrency('USD'), false);
  assert.throws(() => add(0.5, 1));
  const summary = distributionSummary([0, 10, 20, 100]);
  assert.equal(summary.count, 4);
  assert.equal(summary.max, 100);
  assert.ok((summary.gini ?? 0) > 0.4);
  assert.equal(coefficientOfVariation([]), null);
  assert.equal(coefficientOfVariation([5, 5]), 0);
});

test('Némesis Bank evalúa crédito con datos internos y clasifica mora', () => {
  const decision = evaluateLoan({
    dailyCashFlow: 1_000,
    existingDebt: 0,
    fundAvailable: 500_000,
    config: { ...BASE_CONFIG.bank, loansEnabled: true },
  });
  assert.equal(decision.approved, true);
  assert.equal(decision.principal, 300);
  assert.equal(
    evaluateLoan({
      dailyCashFlow: 1_000,
      existingDebt: 0,
      fundAvailable: 500_000,
      config: BASE_CONFIG.bank,
    }).reason,
    'loans_disabled',
  );
  assert.equal(
    evaluateLoan({
      dailyCashFlow: 0,
      existingDebt: 0,
      fundAvailable: 1,
      config: { ...BASE_CONFIG.bank, loansEnabled: true },
    }).reason,
    'no_capacity',
  );
  assert.equal(
    evaluateLoan({
      dailyCashFlow: 1_000,
      existingDebt: 999_999,
      fundAvailable: 1,
      config: { ...BASE_CONFIG.bank, loansEnabled: true },
    }).reason,
    'limit_reached',
  );

  const bank = createBank();
  assert.equal(liquidityRatioBp(bank), 10_000);
  bank.deposits = 100_000;
  bank.reserves = 20_000;
  assert.equal(liquidityRatioBp(bank), 2_000);
  bank.loans.set('f', {
    firmId: 'f',
    principal: 10_000,
    outstanding: 10_000,
    interestAccrued: 0,
    arrears: 2_000,
    rateBpYear: 1_000,
    termDays: 100,
    daysElapsed: 10,
    missedPayments: 1,
    restructured: false,
    writtenOff: 0,
    status: 'current',
    disbursedAtMinute: 0,
    defaultedAtMinute: null,
  });
  assert.equal(totalOutstanding(bank), 10_000);
  assert.ok(accrueLoanInterest(bank.loans.get('f')!) > 0);
  classifyLoan(bank.loans.get('f')!);
  assert.equal(bank.loans.get('f')!.status, 'delinquent');
  assert.ok(portfolioAtRiskBp(bank) > 0);
});

test('Tesorería: gasto con caja, impuestos y cobertura', () => {
  const spend = spendWithinCash(100, 150);
  assert.deepEqual(spend, { paid: 100, shortfall: 50 });
  assert.throws(() => spendWithinCash(10, -1));
  const taxes = computeTaxes(
    { sales: 1_000_000, payroll: 500_000, profit: 200_000, evasionBp: 2_000 },
    { salesTaxBp: 1_000, payrollTaxBp: 1_000, profitTaxBp: 1_500 },
  );
  assert.ok(taxes.total > 0);
  assert.equal(taxes.total, taxes.sales + taxes.payroll + taxes.profit);
  assert.equal(payrollCoverageDays(createTreasury(1_000), 100), 10);
  assert.equal(payrollCoverageDays(createTreasury(1_000), 0), Number.POSITIVE_INFINITY);
});

test('empresas: producción limitada por insumos, precio, nómina y reparto', () => {
  const firm: Firm = {
    changes: [],
    id: 'f',
    regionIndex: 0,
    sector: 'goods',
    account: 'firm:f:cup',
    workers: 10,
    capital: 1_000_000,
    inventory: 0,
    inputStock: 5,
    inputUnitCost: 400,
    inputCostToday: 0,
    price: 1_000,
    unitCost: 900,
    revenueToday: 0,
    costToday: 0,
    wagesPaidToday: 0,
    profitToday: 0,
    productionToday: 0,
    salesToday: 0,
    unmetDemandToday: 0,
    arrears: 0,
    active: true,
    bankruptDay: null,
    loanPrincipal: 0,
    loanInterestAccrued: 0,
    loanArrears: 0,
    outagesToday: 0,
    distressDays: 0,
    demandEwma: 50,
  };
  const result = produce({
    firm,
    energyCoverage: 1,
    demandUnits: 100,
    inputCostShockBp: 10_000,
    config: BASE_CONFIG,
  });
  assert.equal(result.output, 5);
  assert.equal(firm.inputStock, 0);
  const price = updateFirmPrice({
    firm,
    config: BASE_CONFIG,
    demandUnits: 100,
    inputCostShockBp: 10_000,
    collusionMarkupBp: 0,
  });
  assert.ok(price >= 1);
  assert.equal(initialPrice(BASE_CONFIG, 'food'), BASE_CONFIG.market.foodPriceCup);
  const wage = payWages({ ...firm, workers: 4, arrears: 0 }, 100, 100);
  assert.equal(wage.paid, 100);
  assert.ok(wage.laidOff > 0);
  const shares = splitRevenue(101, [
    { ...firm, inventory: 3 },
    { ...firm, id: 'g', inventory: 1 },
  ]);
  assert.equal(
    shares.reduce((acc, entry) => acc + entry.amount, 0),
    101,
  );
  assert.deepEqual(splitRevenue(100, [{ ...firm, inventory: 0 }]), []);
});

test('mercado: IPC, dispersión y cotizaciones de importación', () => {
  const base = { food: 100, goods: 200, services: 100, transport: 50, housing: 100 };
  assert.equal(cpi(base, base), 10_000);
  assert.ok(cpi({ ...base, food: 200 }, base) > 10_000);
  assert.equal(priceDispersion([]), 0);
  assert.equal(priceDispersion([10, 10]), 0);
  const markets = createMarkets();
  observeMarket(markets[1]!, 'materials', 100, 500, 10);
  const quotes = importQuotes(0, 'materials', markets, BASE_CONFIG, 10_000);
  assert.ok(quotes.length >= 0);
  if (quotes[0]) assert.ok(quotes[0].totalPerUnit > quotes[0].unitPrice);
  assert.equal(distanceKm(REGIONS[0]!, REGIONS[0]!), 0);
  assert.ok(totalPopulationWeight() > 0);
  assert.ok(neighbors(REGIONS[2]!).length > 0);
  assert.equal(allocateHouseholds(10).size, REGIONS.length);
});

test('red eléctrica: cobertura con déficit y mantenimiento', () => {
  const config = { ...BASE_CONFIG.energy, generationUnitsPerHousehold: 18 };
  const regions = createEnergyState(config);
  const region = regions[0]!;
  region.generationCapacity = 5_000;
  const full = dispatchEnergy({
    region,
    households: 100,
    firmWorkers: 100,
    config,
    generationBp: 10_000,
  });
  assert.equal(full.coverage, 1);
  const deficit = dispatchEnergy({
    region,
    households: 100,
    firmWorkers: 100,
    config,
    generationBp: 2_000,
  });
  assert.ok(deficit.coverage < 1);
  assert.ok(deficit.firmCoverage <= 1);
  assert.ok(gridMaintenanceCost(regions, 100) > 0);
  assert.equal(
    dispatchEnergy({
      region: { ...region, householdDemand: 0 },
      households: 0,
      firmWorkers: 0,
      config,
      generationBp: 0,
    }).coverage,
    1,
  );
});
