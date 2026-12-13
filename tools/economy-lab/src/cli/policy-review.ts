/** Read-only administrative comparison. No DB connection or activation path. */
import { getScenario } from '../scenarios/catalog.ts';
import { runScenarioWithSeed } from '../scenarios/suite.ts';
import type { ConfigOverride } from '../config.ts';

const profiles: [string, string, ConfigOverride?][] = [
  ['base', 'baseline'],
  ['escasez', 'food-shortage'],
  ['sobreproducción', 'baseline', { firm: { targetCoverageDays: 40 } }],
  ['inflación de costes', 'input-cost-shock'],
  [
    'quiebras simultáneas',
    'multiple-bankruptcies',
    { firm: { initialCapitalCup: 10000, privateWageCupDay: 30000 } },
  ],
  ['liquidez', 'treasury-liquidity'],
  ['desempleo', 'unemployment'],
  ['cambio de impuestos', 'fiscal-balanced'],
  ['divergencia territorial', 'regional-divergence'],
  ['fallo logístico', 'transport-disruption'],
  ['acumulación de existencias', 'baseline', { firm: { initialInventoryUnits: 2000 } }],
  ['déficit presupuestario', 'baseline', { treasury: { initialCashCup: 0 } }],
];
const results = [];
for (const seed of [7, 20261203])
  for (const [name, id, override] of profiles) {
    const scenario = getScenario(id);
    const { result } = runScenarioWithSeed(scenario, seed, {
      days: 180,
      baseOverrides: {
        ...override,
        household: { ...scenario.overrides.household, households: 500 },
      },
    });
    if (!result.ledgerBalanced || result.invariantFailures.length)
      throw new Error(`Fallo de conciliación: ${name}, ${seed}`);
    const s = result.summary;
    results.push({
      name,
      id,
      seed,
      days: s.days,
      households: s.households,
      assumptions: override ?? {},
      avgMedianIncome: s.avgMedianIncome,
      foodMissedUnits: s.foodMissedUnits,
      avgCoverageDays: s.avgCoverageDays,
      avgUnemploymentBp: s.avgUnemploymentBp,
      bankruptcies: s.bankruptcies,
      firmsEnd: s.firmsEnd,
      startCpi: s.startCpi,
      endCpi: s.endCpi,
      taxRevenueTotal: s.taxRevenueTotal,
      treasuryEnd: s.treasuryEnd,
      treasuryArrearsEnd: s.treasuryArrearsEnd,
      ledgerBalanced: result.ledgerBalanced,
    });
  }
process.stdout.write(
  JSON.stringify(
    { generator: 'CodeRabbit', mode: 'TEST_ONLY', version: 'ECON-101-106/1', results },
    null,
    2,
  ) + '\n',
);
