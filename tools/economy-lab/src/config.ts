/**
 * Configuración del laboratorio. TODO valor numérico es TEST_ONLY.
 *
 * El perfil `baseline` no pretende describir Cuba ni una economía aprobada: es
 * un punto de partida documentado para comparar escenarios entre sí. Cada campo
 * económico enlaza con el parámetro del registro 44 que lo mantiene pendiente.
 */

export interface HouseholdConfig {
  /** Hogares sintéticos. Cada hogar representa un agente económico. */
  readonly households: number;
  /** Personas dependientes por hogar, para consumo y métricas per cápita. */
  readonly dependentsPerHousehold: number;
  /** Fracción de adultos en edad laboral, en puntos básicos. */
  readonly laborForceShareBp: number;
  /** Efectivo inicial por hogar, en centavos de CUP. */
  readonly initialCashCup: number;
  /** Fracción del ingreso disponible que se intenta ahorrar, en bp. */
  readonly savingsRateBp: number;
  /** Unidades de alimento por persona y día. */
  readonly foodUnitsPerPersonDay: number;
  /** Unidades de bienes no esenciales por persona y día. */
  readonly goodsUnitsPerPersonDay: number;
  /** Servicios por persona y día. */
  readonly servicesPerPersonDay: number;
  /** Viajes por trabajador y día. */
  readonly commutesPerWorkerDay: number;
  /** Hogares con acceso a NEM, en puntos básicos. */
  readonly premiumHouseholdsBp: number;
  /** NEM sintéticos iniciales por hogar premium (TEST_ONLY). */
  readonly premiumNemPerHousehold: number;
}

export interface FirmConfig {
  /** Empresas por región y sector. */
  readonly firmsPerRegionSector: number;
  /** Capital inicial por empresa, centavos CUP. */
  readonly initialCapitalCup: number;
  /** Inventario inicial de producto por empresa, unidades. */
  readonly initialInventoryUnits: number;
  /** Margen objetivo sobre coste unitario, en puntos básicos. */
  readonly targetMarginBp: number;
  /** Trabajadores máximos por empresa. */
  readonly maxWorkers: number;
  /** Salario privado diario por trabajador, centavos CUP. */
  readonly privateWageCupDay: number;
  /** Productividad base por trabajador y día, en unidades del sector. */
  readonly productivityUnitsPerWorkerDay: number;
  /** Coste de mantenimiento diario como fracción del capital, bp. */
  readonly maintenanceBpDay: number;
  /** Reacción de precio ante escasez (0..10000). */
  readonly priceAdjustmentBp: number;
  /** Variación máxima de precio por día, bp (guardia anti-espiral). */
  readonly maxDailyPriceChangeBp: number;
  /** Días de cobertura de inventario considerados normales. */
  readonly targetCoverageDays: number;
  /** Umbral de capital para declarar quiebra, centavos. */
  readonly insolvencyThresholdCup: number;
}

export interface MarketConfig {
  readonly foodPriceCup: number;
  readonly goodsPriceCup: number;
  readonly materialsPriceCup: number;
  readonly servicesPriceCup: number;
  readonly transportFareCup: number;
  readonly rentCupDay: number;
  readonly utilityBillCupDay: number;
  readonly bodegaBasketPriceCup: number;
  readonly bodegaBasketFoodUnits: number;
  readonly salesTaxBp: number;
  readonly payrollTaxBp: number;
  readonly profitTaxBp: number;
  /** Coste logístico por unidad y 100 km, centavos. */
  readonly freightCupPerUnit100km: number;
  /** Pérdida de mercancía por transporte, puntos básicos. */
  readonly transportLossBp: number;
  /** Multiplicador de precio por escasez regional, bp de elasticidad. */
  readonly scarcityElasticityBp: number;
}

export interface BankConfig {
  readonly reserveRequirementBp: number;
  readonly savingsInterestBpYear: number;
  readonly savingsInterestEnabled: boolean;
  readonly loansEnabled: boolean;
  readonly loanRateBpYear: number;
  readonly maxDebtToIncomeBp: number;
  readonly loanTermDays: number;
  readonly maxLoanCup: number;
  readonly liquidityBreakerBp: number;
  /** Días que un préstamo impagado permanece en cartera antes del castigo. */
  readonly writeOffGraceDays: number;
}

export interface TreasuryConfig {
  readonly initialCashCup: number;
  readonly publicWageCupDay: number;
  readonly publicSectorShareBp: number;
  readonly procurementBudgetCupDay: number;
  readonly procurementPriceBpOfMarket: number;
  /** Fracción máxima del inventario de alimentos que compra el Estado, bp. */
  readonly procurementMaxShareBp: number;
  readonly transferBudgetCupDay: number;
}

export interface RemittanceConfig {
  readonly amountCup: number;
  readonly cycleMinutes: number;
  readonly windowMinutes: number;
  /** Presupuesto externo total del horizonte; al agotarse cesa la fuente. */
  readonly externalBudgetCup: number;
  /** Probabilidad de recogida dentro de la ventana, bp. */
  readonly claimProbabilityBp: number;
}

export interface ExchangeConfig {
  readonly nemToCuprRateCup: number;
  readonly spreadBp: number;
  readonly perCycleCapCupr: number;
  readonly enabled: boolean;
}

export interface EnergyConfig {
  readonly generationUnitsPerHousehold: number;
  readonly householdDemandUnits: number;
  readonly firmDemandUnitsPerWorker: number;
  readonly outageSeverityBp: number;
  readonly solarCoverageBp: number;
}

export interface CentralBankConfig {
  readonly maxIssueCupDay: number;
  readonly inflationBreakerBpYear: number;
  readonly reserveFloorBp: number;
}

export interface ShocksConfig {
  /** Día en que empieza cada choque; -1 lo desactiva. */
  readonly startDay: number;
  readonly durationDays: number;
  readonly transportCapacityBp: number;
  readonly energyGenerationBp: number;
  readonly inputCostBp: number;
  readonly demandBp: number;
  readonly layoffBp: number;
  readonly abandonmentBp: number;
  readonly hoardingBp: number;
  readonly populationGrowthBpPerMonth: number;
  readonly remittanceMultiplierBp: number;
  readonly rewardSpikeCupDay: number;
  readonly bankRunBp: number;
  readonly taxEvasionBp: number;
  readonly collusionMarkupBp: number;
  readonly employerFailure: boolean;
  readonly cupRLeakAttempt: boolean;
  readonly multiAccountClaim: boolean;
}

export interface LabConfig {
  readonly scenarioId: string;
  readonly seed: number;
  readonly startIso: string;
  readonly days: number;
  /** Minutos virtuales por tick. 1440 = un día. */
  readonly tickMinutes: number;
  readonly household: HouseholdConfig;
  readonly firm: FirmConfig;
  readonly market: MarketConfig;
  readonly bank: BankConfig;
  readonly treasury: TreasuryConfig;
  readonly remittance: RemittanceConfig;
  readonly exchange: ExchangeConfig;
  readonly energy: EnergyConfig;
  readonly centralBank: CentralBankConfig;
  readonly shocks: ShocksConfig;
  /** Hogares por encima de este umbral se contabilizan por lotes de región. */
}

export const NO_SHOCKS: ShocksConfig = {
  startDay: -1,
  durationDays: 0,
  transportCapacityBp: 10_000,
  energyGenerationBp: 10_000,
  inputCostBp: 10_000,
  demandBp: 10_000,
  layoffBp: 0,
  abandonmentBp: 0,
  hoardingBp: 0,
  populationGrowthBpPerMonth: 0,
  remittanceMultiplierBp: 10_000,
  rewardSpikeCupDay: 0,
  bankRunBp: 0,
  taxEvasionBp: 0,
  collusionMarkupBp: 0,
  employerFailure: false,
  cupRLeakAttempt: false,
  multiAccountClaim: false,
};

export const BASE_CONFIG: LabConfig = {
  scenarioId: 'baseline',
  seed: 20261203,
  startIso: '2026-12-03T00:00:00.000Z',
  days: 365,
  tickMinutes: 1440,
  household: {
    households: 5_000,
    dependentsPerHousehold: 2,
    laborForceShareBp: 5_500,
    initialCashCup: 80_000,
    savingsRateBp: 500,
    foodUnitsPerPersonDay: 3,
    goodsUnitsPerPersonDay: 0.3,
    servicesPerPersonDay: 0.2,
    commutesPerWorkerDay: 1,
    premiumHouseholdsBp: 500,
    premiumNemPerHousehold: 20,
  },
  firm: {
    firmsPerRegionSector: 1,
    initialCapitalCup: 5_000_000,
    initialInventoryUnits: 200,
    targetMarginBp: 2_000,
    maxWorkers: 100_000,
    privateWageCupDay: 10_000,
    productivityUnitsPerWorkerDay: 45,
    maintenanceBpDay: 5,
    priceAdjustmentBp: 2_500,
    maxDailyPriceChangeBp: 300,
    targetCoverageDays: 7,
    insolvencyThresholdCup: -500_000,
  },
  market: {
    foodPriceCup: 280,
    goodsPriceCup: 1_700,
    materialsPriceCup: 400,
    servicesPriceCup: 800,
    transportFareCup: 450,
    rentCupDay: 500,
    utilityBillCupDay: 300,
    bodegaBasketPriceCup: 5_000,
    bodegaBasketFoodUnits: 42,
    salesTaxBp: 0,
    payrollTaxBp: 0,
    profitTaxBp: 0,
    freightCupPerUnit100km: 300,
    transportLossBp: 100,
    scarcityElasticityBp: 5_000,
  },
  bank: {
    reserveRequirementBp: 1_000,
    savingsInterestBpYear: 0,
    savingsInterestEnabled: false,
    loansEnabled: false,
    loanRateBpYear: 1_800,
    maxDebtToIncomeBp: 3_000,
    loanTermDays: 180,
    maxLoanCup: 50_000,
    liquidityBreakerBp: 1_500,
    writeOffGraceDays: 30,
  },
  treasury: {
    initialCashCup: 500_000_000,
    publicWageCupDay: 9_500,
    publicSectorShareBp: 1_500,
    procurementBudgetCupDay: 1_000_000,
    procurementPriceBpOfMarket: 10_000,
    procurementMaxShareBp: 3_000,
    transferBudgetCupDay: 0,
  },
  remittance: {
    amountCup: 300,
    cycleMinutes: 180,
    windowMinutes: 30,
    externalBudgetCup: 2_000_000_000,
    claimProbabilityBp: 3_000,
  },
  exchange: {
    nemToCuprRateCup: 10_000,
    spreadBp: 500,
    perCycleCapCupr: 500_000,
    enabled: true,
  },
  energy: {
    generationUnitsPerHousehold: 18,
    householdDemandUnits: 10,
    firmDemandUnitsPerWorker: 2,
    outageSeverityBp: 1_000,
    solarCoverageBp: 0,
  },
  centralBank: {
    maxIssueCupDay: 0,
    inflationBreakerBpYear: 2_500,
    reserveFloorBp: 1_000,
  },
  shocks: NO_SHOCKS,
};

type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };

export type ConfigOverride = DeepPartial<LabConfig>;

export function mergeConfig(base: LabConfig, override: ConfigOverride): LabConfig {
  return {
    ...base,
    ...override,
    household: { ...base.household, ...override.household },
    firm: { ...base.firm, ...override.firm },
    market: { ...base.market, ...override.market },
    bank: { ...base.bank, ...override.bank },
    treasury: { ...base.treasury, ...override.treasury },
    remittance: { ...base.remittance, ...override.remittance },
    exchange: { ...base.exchange, ...override.exchange },
    energy: { ...base.energy, ...override.energy },
    centralBank: { ...base.centralBank, ...override.centralBank },
    shocks: { ...base.shocks, ...override.shocks },
  };
}

/** Huella estable de la configuración para informes y reproducibilidad. */
export function configFingerprint(config: LabConfig): string {
  return JSON.stringify(config);
}

const BP_FIELDS: readonly string[] = [
  'household.laborForceShareBp',
  'household.savingsRateBp',
  'household.premiumHouseholdsBp',
  'firm.targetMarginBp',
  'firm.maintenanceBpDay',
  'firm.priceAdjustmentBp',
  'firm.maxDailyPriceChangeBp',
  'market.salesTaxBp',
  'market.payrollTaxBp',
  'market.profitTaxBp',
  'market.transportLossBp',
  'market.scarcityElasticityBp',
  'bank.reserveRequirementBp',
  'bank.savingsInterestBpYear',
  'bank.maxDebtToIncomeBp',
  'bank.liquidityBreakerBp',
  'treasury.publicSectorShareBp',
  'treasury.procurementPriceBpOfMarket',
  'treasury.procurementMaxShareBp',
  'remittance.claimProbabilityBp',
  'exchange.spreadBp',
  'energy.solarCoverageBp',
  'energy.outageSeverityBp',
  'centralBank.inflationBreakerBpYear',
  'centralBank.reserveFloorBp',
  'shocks.layoffBp',
  'shocks.abandonmentBp',
  'shocks.populationGrowthBpPerMonth',
  'shocks.bankRunBp',
  'shocks.taxEvasionBp',
];

/**
 * Multiplicadores y márgenes: no son probabilidades, pueden superar 10.000 bp
 * (por ejemplo, un choque de demanda de +60 % = 16.000 bp).
 */
const MULTIPLIER_FIELDS: readonly string[] = [
  'shocks.transportCapacityBp',
  'shocks.energyGenerationBp',
  'shocks.inputCostBp',
  'shocks.demandBp',
  'shocks.hoardingBp',
  'shocks.remittanceMultiplierBp',
  'shocks.collusionMarkupBp',
];

/**
 * Validación completa de la configuración. No hay valores "por defecto" que se
 * cuelen sin comprobar: cualquier campo fuera de rango, no entero o no finito
 * invalida la ejecución completa. Los parámetros DISABLED no pueden activarse.
 */
export function assertConfig(config: LabConfig): void {
  const problems: string[] = [];
  const integers: { path: string; value: number; min?: number; max?: number }[] = [
    { path: 'days', value: config.days, min: 1 },
    { path: 'tickMinutes', value: config.tickMinutes, min: 1440, max: 1440 },
    { path: 'seed', value: config.seed, min: 0, max: 0xffff_ffff },
    { path: 'household.households', value: config.household.households, min: 1 },
    {
      path: 'household.dependentsPerHousehold',
      value: config.household.dependentsPerHousehold,
      min: 0,
      max: 20,
    },
    { path: 'household.initialCashCup', value: config.household.initialCashCup, min: 0 },
    {
      path: 'household.foodUnitsPerPersonDay',
      value: config.household.foodUnitsPerPersonDay,
      min: 0,
    },
    {
      path: 'household.commutesPerWorkerDay',
      value: config.household.commutesPerWorkerDay,
      min: 0,
    },
    {
      path: 'household.premiumNemPerHousehold',
      value: config.household.premiumNemPerHousehold,
      min: 0,
    },
    { path: 'firm.firmsPerRegionSector', value: config.firm.firmsPerRegionSector, min: 1 },
    { path: 'firm.initialCapitalCup', value: config.firm.initialCapitalCup, min: 0 },
    { path: 'firm.initialInventoryUnits', value: config.firm.initialInventoryUnits, min: 0 },
    { path: 'firm.maxWorkers', value: config.firm.maxWorkers, min: 1 },
    { path: 'firm.privateWageCupDay', value: config.firm.privateWageCupDay, min: 0 },
    { path: 'firm.targetCoverageDays', value: config.firm.targetCoverageDays, min: 1 },
    { path: 'firm.insolvencyThresholdCup', value: config.firm.insolvencyThresholdCup },
    { path: 'market.foodPriceCup', value: config.market.foodPriceCup, min: 1 },
    { path: 'market.goodsPriceCup', value: config.market.goodsPriceCup, min: 1 },
    { path: 'market.materialsPriceCup', value: config.market.materialsPriceCup, min: 1 },
    { path: 'market.servicesPriceCup', value: config.market.servicesPriceCup, min: 1 },
    { path: 'market.transportFareCup', value: config.market.transportFareCup, min: 1 },
    { path: 'market.rentCupDay', value: config.market.rentCupDay, min: 0 },
    { path: 'market.utilityBillCupDay', value: config.market.utilityBillCupDay, min: 0 },
    { path: 'market.bodegaBasketPriceCup', value: config.market.bodegaBasketPriceCup, min: 0 },
    { path: 'market.bodegaBasketFoodUnits', value: config.market.bodegaBasketFoodUnits, min: 0 },
    { path: 'market.freightCupPerUnit100km', value: config.market.freightCupPerUnit100km, min: 0 },
    { path: 'bank.loanRateBpYear', value: config.bank.loanRateBpYear, min: 0 },
    { path: 'bank.loanTermDays', value: config.bank.loanTermDays, min: 1 },
    { path: 'bank.maxLoanCup', value: config.bank.maxLoanCup, min: 0 },
    { path: 'bank.writeOffGraceDays', value: config.bank.writeOffGraceDays, min: 1 },
    { path: 'treasury.initialCashCup', value: config.treasury.initialCashCup, min: 0 },
    { path: 'treasury.publicWageCupDay', value: config.treasury.publicWageCupDay, min: 0 },
    {
      path: 'treasury.procurementBudgetCupDay',
      value: config.treasury.procurementBudgetCupDay,
      min: 0,
    },
    { path: 'treasury.transferBudgetCupDay', value: config.treasury.transferBudgetCupDay, min: 0 },
    { path: 'remittance.amountCup', value: config.remittance.amountCup, min: 0 },
    { path: 'remittance.cycleMinutes', value: config.remittance.cycleMinutes, min: 1 },
    { path: 'remittance.windowMinutes', value: config.remittance.windowMinutes, min: 1 },
    { path: 'remittance.externalBudgetCup', value: config.remittance.externalBudgetCup, min: 0 },
    { path: 'exchange.nemToCuprRateCup', value: config.exchange.nemToCuprRateCup, min: 1 },
    { path: 'exchange.perCycleCapCupr', value: config.exchange.perCycleCapCupr, min: 0 },
    {
      path: 'energy.generationUnitsPerHousehold',
      value: config.energy.generationUnitsPerHousehold,
      min: 1,
    },
    { path: 'energy.householdDemandUnits', value: config.energy.householdDemandUnits, min: 0 },
    {
      path: 'energy.firmDemandUnitsPerWorker',
      value: config.energy.firmDemandUnitsPerWorker,
      min: 0,
    },
    { path: 'centralBank.maxIssueCupDay', value: config.centralBank.maxIssueCupDay, min: 0 },
    { path: 'shocks.startDay', value: config.shocks.startDay, min: -1 },
    { path: 'shocks.durationDays', value: config.shocks.durationDays, min: 0 },
    { path: 'shocks.rewardSpikeCupDay', value: config.shocks.rewardSpikeCupDay, min: 0 },
  ];
  for (const entry of integers) {
    if (!Number.isSafeInteger(entry.value)) {
      problems.push(`${entry.path} debe ser un entero seguro`);
      continue;
    }
    if (entry.min !== undefined && entry.value < entry.min)
      problems.push(`${entry.path} < ${entry.min}`);
    if (entry.max !== undefined && entry.value > entry.max)
      problems.push(`${entry.path} > ${entry.max}`);
  }

  const values: Record<string, number> = {
    'household.laborForceShareBp': config.household.laborForceShareBp,
    'household.savingsRateBp': config.household.savingsRateBp,
    'household.premiumHouseholdsBp': config.household.premiumHouseholdsBp,
    'firm.targetMarginBp': config.firm.targetMarginBp,
    'firm.maintenanceBpDay': config.firm.maintenanceBpDay,
    'firm.priceAdjustmentBp': config.firm.priceAdjustmentBp,
    'firm.maxDailyPriceChangeBp': config.firm.maxDailyPriceChangeBp,
    'market.salesTaxBp': config.market.salesTaxBp,
    'market.payrollTaxBp': config.market.payrollTaxBp,
    'market.profitTaxBp': config.market.profitTaxBp,
    'market.transportLossBp': config.market.transportLossBp,
    'market.scarcityElasticityBp': config.market.scarcityElasticityBp,
    'bank.reserveRequirementBp': config.bank.reserveRequirementBp,
    'bank.savingsInterestBpYear': config.bank.savingsInterestBpYear,
    'bank.maxDebtToIncomeBp': config.bank.maxDebtToIncomeBp,
    'bank.liquidityBreakerBp': config.bank.liquidityBreakerBp,
    'treasury.publicSectorShareBp': config.treasury.publicSectorShareBp,
    'treasury.procurementPriceBpOfMarket': config.treasury.procurementPriceBpOfMarket,
    'treasury.procurementMaxShareBp': config.treasury.procurementMaxShareBp,
    'remittance.claimProbabilityBp': config.remittance.claimProbabilityBp,
    'exchange.spreadBp': config.exchange.spreadBp,
    'energy.solarCoverageBp': config.energy.solarCoverageBp,
    'energy.outageSeverityBp': config.energy.outageSeverityBp,
    'centralBank.inflationBreakerBpYear': config.centralBank.inflationBreakerBpYear,
    'centralBank.reserveFloorBp': config.centralBank.reserveFloorBp,
    'shocks.transportCapacityBp': config.shocks.transportCapacityBp,
    'shocks.energyGenerationBp': config.shocks.energyGenerationBp,
    'shocks.inputCostBp': config.shocks.inputCostBp,
    'shocks.demandBp': config.shocks.demandBp,
    'shocks.layoffBp': config.shocks.layoffBp,
    'shocks.abandonmentBp': config.shocks.abandonmentBp,
    'shocks.hoardingBp': config.shocks.hoardingBp,
    'shocks.populationGrowthBpPerMonth': config.shocks.populationGrowthBpPerMonth,
    'shocks.remittanceMultiplierBp': config.shocks.remittanceMultiplierBp,
    'shocks.bankRunBp': config.shocks.bankRunBp,
    'shocks.taxEvasionBp': config.shocks.taxEvasionBp,
    'shocks.collusionMarkupBp': config.shocks.collusionMarkupBp,
  };
  for (const key of BP_FIELDS) {
    const value = values[key];
    if (value === undefined) {
      problems.push(`${key} ausente`);
      continue;
    }
    if (!Number.isSafeInteger(value)) problems.push(`${key} debe ser entero`);
    else if (value < 0 || value > 10_000) problems.push(`${key} fuera de [0, 10000] bp`);
  }
  for (const key of MULTIPLIER_FIELDS) {
    const value = values[key];
    if (value === undefined) {
      problems.push(`${key} ausente`);
      continue;
    }
    if (!Number.isSafeInteger(value)) problems.push(`${key} debe ser entero`);
    else if (value < 0 || value > 100_000) problems.push(`${key} fuera de [0, 100000] bp`);
  }
  if (Object.keys(values).length !== BP_FIELDS.length + MULTIPLIER_FIELDS.length) {
    problems.push('lista de parámetros bp incompleta');
  }

  if (Number.isNaN(Date.parse(config.startIso)))
    problems.push(`startIso inválido: ${config.startIso}`);
  if (config.remittance.windowMinutes > config.remittance.cycleMinutes) {
    problems.push('la ventana de remesa no puede superar el ciclo');
  }
  if (
    config.shocks.startDay >= 0 &&
    config.shocks.durationDays > 0 &&
    config.shocks.startDay >= config.days
  ) {
    problems.push('el choque empieza después del horizonte');
  }
  if (config.bank.savingsInterestEnabled || config.bank.savingsInterestBpYear !== 0) {
    problems.push('BANK-001 está DISABLED: el interés de ahorro no puede activarse');
  }
  if (config.bank.loansEnabled && config.bank.maxLoanCup <= 0) {
    problems.push('préstamos activos sin límite de préstamo positivo');
  }
  if (config.exchange.enabled && config.exchange.nemToCuprRateCup <= 0) {
    problems.push('cambio NEM→CUP-R activo con tasa no positiva');
  }
  if (problems.length > 0)
    throw new Error(`configuración inválida:\n- ${[...new Set(problems)].join('\n- ')}`);
}
