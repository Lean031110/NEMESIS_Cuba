/** Métricas diarias y resumen de un escenario. Todas las unidades son explícitas. */

export interface DailySnapshot {
  readonly day: number;
  readonly minute: number;
  readonly dateHavana: string;
  /** Índice de precios de cesta (base 10.000 en el día 1). */
  readonly cpi: number;
  readonly inflationBpYear: number;
  readonly foodPrice: number;
  readonly goodsPrice: number;
  readonly materialsPrice: number;
  readonly servicesPrice: number;
  readonly transportFare: number;
  /** M1: efectivo de hogares y empresas, centavos CUP. */
  readonly m1: number;
  /** M2: M1 + saldos de ahorro. */
  readonly m2: number;
  /** CUP emitido neto (contrapartida de emisión). */
  readonly issuedNet: number;
  readonly householdCash: number;
  readonly householdSavings: number;
  readonly firmCash: number;
  readonly treasuryCash: number;
  readonly bankReserves: number;
  readonly bankLoanFund: number;
  readonly bankDeposits: number;
  readonly bankLiquidityBp: number;
  readonly bankLoans: number;
  readonly bankNplBp: number;
  /** Préstamos impagados castigados acumulados, en centavos CUP. */
  readonly bankWriteOffs: number;
  readonly treasuryRevenue: number;
  readonly treasurySpending: number;
  readonly treasuryArrears: number;
  readonly taxRevenue: number;
  readonly publicWagesPaid: number;
  readonly procurementSpent: number;
  readonly remittancePaid: number;
  readonly remittanceBudgetRemaining: number;
  readonly bodegaDelivered: number;
  readonly bodegaRejectedDuplicates: number;
  readonly bodegaStock: number;
  readonly unemploymentBp: number;
  readonly laborForce: number;
  readonly employedPrivate: number;
  readonly employedPublic: number;
  readonly medianIncome: number;
  readonly meanIncome: number;
  readonly gini: number | null;
  readonly foodMissedUnits: number;
  readonly unmetFoodUnits: number;
  readonly firmActive: number;
  readonly firmBankrupt: number;
  readonly firmProfit: number;
  readonly firmHhi: number | null;
  readonly priceCv: number;
  readonly minCoverageDays: number;
  readonly minEnergyCoverageBp: number;
  readonly nemHeld: number;
  readonly cuprConverted: number;
  readonly cuprSpent: number;
  readonly premiumMedianCash: number;
  readonly freeMedianCash: number;
  readonly sourcesCup: number;
  readonly sinksCup: number;
  readonly velocityBp: number;
  readonly exchangeRejections: number;
  readonly cupRLeakBlocked: number;
  readonly duplicateClaimsBlocked: number;
  readonly reconciles: boolean;
}

export type Severity = 'critical' | 'warning' | 'info';

export interface Finding {
  readonly code: string;
  readonly severity: Severity;
  readonly message: string;
  readonly evidence: string;
}

export interface ScenarioSummary {
  readonly scenarioId: string;
  readonly seed: number;
  readonly days: number;
  readonly households: number;
  readonly startCpi: number;
  readonly endCpi: number;
  readonly annualInflationBp: number;
  /** Variación de nivel en el arranque (primer 10 % del horizonte), bp. */
  readonly warmupInflationBp: number;
  readonly maxMonthlyInflationBp: number;
  readonly m1Start: number;
  readonly m1End: number;
  readonly m1GrowthBpYear: number;
  readonly issuedNet: number;
  readonly sourcesCup: number;
  readonly sinksCup: number;
  readonly avgGini: number | null;
  readonly giniEnd: number | null;
  readonly avgUnemploymentBp: number;
  readonly maxUnemploymentBp: number;
  readonly avgMedianIncome: number;
  readonly foodMissedUnits: number;
  readonly avgCoverageDays: number;
  readonly minCoverageDays: number;
  readonly minEnergyCoverageBp: number;
  readonly firmsStart: number;
  readonly firmsEnd: number;
  readonly bankruptcies: number;
  readonly firmProfitEnd: number;
  readonly treasuryStart: number;
  readonly treasuryEnd: number;
  readonly treasuryArrearsEnd: number;
  readonly treasuryCoverageDays: number;
  readonly taxRevenueTotal: number;
  readonly publicWagesTotal: number;
  readonly procurementTotal: number;
  readonly remittanceTotal: number;
  readonly remittanceBudgetLeft: number;
  readonly bankDepositsEnd: number;
  readonly bankLiquidityBp: number;
  readonly bankNplBp: number;
  readonly bankLoansEnd: number;
  readonly bankWriteOffs: number;
  readonly premiumCuprConverted: number;
  readonly premiumCuprSpent: number;
  readonly premiumCupAdvantageBp: number | null;
  readonly findings: readonly Finding[];
  readonly reconciles: boolean;
  readonly runtimeMs: number;
}
