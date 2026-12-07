/**
 * Catálogo de escenarios de resistencia.
 *
 * Todos los valores son TEST_ONLY. Cada escenario declara qué intenta romper y
 * con qué perfil; ninguno representa una economía aprobada ni una predicción de
 * Cuba. Los horizontes de 1, 3 y 5 años son perfiles experimentales.
 */

import type { ConfigOverride } from '../config.ts';

export type ScenarioCategory =
  | 'baseline'
  | 'population'
  | 'labour'
  | 'supply'
  | 'energy'
  | 'market'
  | 'fiscal'
  | 'banking'
  | 'monetary'
  | 'premium'
  | 'combined'
  | 'horizon'
  | 'mission';

export interface ScenarioDefinition {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly category: ScenarioCategory;
  readonly days: number;
  readonly overrides: ConfigOverride;
  readonly expectations: readonly string[];
}

export const SCENARIOS: readonly ScenarioDefinition[] = [
  {
    id: 'baseline',
    name: 'Base sin instrumentos fiscales',
    description:
      'Economía de referencia con impuestos a cero para exponer el déficit estructural de la nómina pública.',
    category: 'baseline',
    days: 365,
    overrides: {},
    expectations: [
      'Medir si la Tesorería sobrevive un año sin impuestos.',
      'Servir de comparación para todos los choques.',
    ],
  },
  {
    id: 'pop-small',
    name: 'Población pequeña',
    description:
      '1.000 hogares; comprueba si el modelo funciona con mercados regionales diminutos.',
    category: 'population',
    days: 365,
    overrides: { household: { households: 1_000 } },
    expectations: [
      'Detectar regiones sin masa crítica de trabajadores.',
      'Medir cobertura de alimentos.',
    ],
  },
  {
    id: 'pop-medium',
    name: 'Población media',
    description: '5.000 hogares; perfil base de operación.',
    category: 'population',
    days: 365,
    overrides: { household: { households: 5_000 } },
    expectations: ['Comparar estabilidad y coste de cómputo con población pequeña y grande.'],
  },
  {
    id: 'pop-large',
    name: 'Población grande',
    description: '20.000 hogares; prueba de escalado del motor y de los mercados regionales.',
    category: 'population',
    days: 180,
    overrides: { household: { households: 20_000 } },
    expectations: [
      'Medir tiempo por agente y por día.',
      'Comprobar que la conciliación aguanta población alta.',
    ],
  },
  {
    id: 'growth',
    name: 'Crecimiento rápido de población',
    description: 'Altas mensuales del 5 % de la población inicial durante un año.',
    category: 'population',
    days: 365,
    overrides: { household: { households: 3_000 }, shocks: { populationGrowthBpPerMonth: 500 } },
    expectations: [
      'Ver si la emisión por altas presiona precios.',
      'Comprobar empleo y vivienda de los nuevos hogares.',
    ],
  },
  {
    id: 'abandonment',
    name: 'Abandono masivo',
    description: 'El 30 % de los hogares deja de trabajar y consumir desde el día 60.',
    category: 'population',
    days: 365,
    overrides: {
      household: { households: 3_000 },
      shocks: { startDay: 60, durationDays: 305, abandonmentBp: 3_000 },
    },
    expectations: [
      'Medir la caída de demanda y el desempleo inducido.',
      'Comprobar que no se destruye dinero de los ausentes.',
    ],
  },
  {
    id: 'unemployment',
    name: 'Desempleo generalizado',
    description: 'Despido inmediato del 20 % de los empleados privados en el día 30.',
    category: 'labour',
    days: 365,
    overrides: {
      household: { households: 3_000 },
      shocks: { startDay: 30, durationDays: 335, layoffBp: 2_000 },
    },
    expectations: [
      'Ver la dependencia de la nómina y el papel de las remesas.',
      'Medir morosidad y consumo esencial.',
    ],
  },
  {
    id: 'employer-failure',
    name: 'Quiebra del mayor empleador',
    description: 'El mayor empleador privado quiebra en el día 90.',
    category: 'labour',
    days: 365,
    overrides: {
      household: { households: 3_000 },
      shocks: { startDay: 90, employerFailure: true },
    },
    expectations: ['Comprobar la redistribución de trabajadores y la pérdida de producción.'],
  },
  {
    id: 'multiple-bankruptcies',
    name: 'Quiebras múltiples',
    description: 'Capital inicial bajo y coste de insumos alto provocan cierres en cadena.',
    category: 'labour',
    days: 365,
    overrides: {
      household: { households: 3_000 },
      firm: { initialCapitalCup: 800_000 },
      shocks: { startDay: 30, durationDays: 335, inputCostBp: 30_000, layoffBp: 1_000 },
    },
    expectations: ['Medir contagio por proveedores y desempleo.'],
  },
  {
    id: 'input-cost-shock',
    name: 'Coste de materias primas',
    description: 'Los insumos se encarecen un 150 % durante 90 días.',
    category: 'supply',
    days: 365,
    overrides: {
      household: { households: 3_000 },
      shocks: { startDay: 60, durationDays: 90, inputCostBp: 25_000 },
    },
    expectations: ['Ver transmisión a precios de bienes y márgenes.'],
  },
  {
    id: 'transport-disruption',
    name: 'Interrupción del transporte',
    description: 'Capacidad logística al 20 % durante 120 días.',
    category: 'supply',
    days: 365,
    overrides: {
      household: { households: 3_000 },
      shocks: { startDay: 60, durationDays: 120, transportCapacityBp: 2_000 },
    },
    expectations: ['Comprobar escasez regional y coste de importar.'],
  },
  {
    id: 'blackouts',
    name: 'Apagones regionales',
    description: 'Generación al 55 % durante seis meses.',
    category: 'energy',
    days: 365,
    overrides: {
      household: { households: 3_000 },
      shocks: { startDay: 30, durationDays: 180, energyGenerationBp: 5_500 },
    },
    expectations: ['Medir caída de producción sin destruir inventario.'],
  },
  {
    id: 'food-shortage',
    name: 'Desabastecimiento de alimentos',
    description: 'Energía, transporte y demanda combinan para vaciar la cadena de alimentos.',
    category: 'supply',
    days: 365,
    overrides: {
      household: { households: 3_000 },
      shocks: {
        startDay: 45,
        durationDays: 120,
        energyGenerationBp: 6_000,
        transportCapacityBp: 3_000,
        demandBp: 12_000,
      },
    },
    expectations: ['Detectar comidas perdidas y regiones sin cobertura.'],
  },
  {
    id: 'hoarding',
    name: 'Acaparamiento',
    description:
      'Los vendedores retienen inventario y suben precios; choque de insumos simultáneo.',
    category: 'market',
    days: 365,
    overrides: {
      household: { households: 3_000 },
      shocks: { startDay: 60, durationDays: 120, hoardingBp: 5_000, inputCostBp: 15_000 },
    },
    expectations: ['Ver si el ancla de coste frena la espiral.'],
  },
  {
    id: 'monopoly',
    name: 'Monopolio regional',
    description: 'Una sola empresa por sector y región con margen colusorio del 30 %.',
    category: 'market',
    days: 365,
    overrides: {
      household: { households: 3_000 },
      firm: { firmsPerRegionSector: 1 },
      shocks: { startDay: 30, durationDays: 335, collusionMarkupBp: 3_000 },
    },
    expectations: ['Medir concentración (HHI) y precio frente a competencia.'],
  },
  {
    id: 'speculation',
    name: 'Especulación y arbitraje',
    description: 'Acaparamiento fuerte con logística barata: prueba si el arbitraje es gratis.',
    category: 'market',
    days: 365,
    overrides: {
      household: { households: 3_000 },
      market: { freightCupPerUnit100km: 50 },
      shocks: { startDay: 60, durationDays: 120, hoardingBp: 8_000, transportCapacityBp: 15_000 },
    },
    expectations: ['Comprobar que el coste logístico impide beneficio infinito.'],
  },
  {
    id: 'tax-evasion',
    name: 'Evasión fiscal ficticia',
    description: 'Se intenta recaudar un 10 % de ventas y nómina, pero se declara la mitad.',
    category: 'fiscal',
    days: 365,
    overrides: {
      household: { households: 3_000 },
      market: { salesTaxBp: 1_000, payrollTaxBp: 1_000 },
      shocks: { taxEvasionBp: 5_000 },
    },
    expectations: ['Medir la caída de recaudación frente al escenario fiscal sano.'],
  },
  {
    id: 'reward-spike',
    name: 'Recompensas periódicas excesivas',
    description: 'La Tesorería reparte 5.000 CUP diarios a los hogares durante 90 días.',
    category: 'fiscal',
    days: 365,
    overrides: {
      household: { households: 3_000 },
      shocks: { startDay: 30, durationDays: 90, rewardSpikeCupDay: 500_000 },
    },
    expectations: ['Comprobar si la transferencia sin contrapartida infla precios.'],
  },
  {
    id: 'remittance-dependency',
    name: 'Dependencia de remesas',
    description: 'Remesas triplicadas y salarios reducidos: hogares dependen del flujo externo.',
    category: 'monetary',
    days: 365,
    overrides: {
      household: { households: 3_000 },
      firm: { privateWageCupDay: 6_000 },
      treasury: { publicWageCupDay: 6_000 },
      shocks: { startDay: 0, durationDays: 365, remittanceMultiplierBp: 30_000 },
    },
    expectations: ['Medir inflación y dependencia; comprobar el presupuesto externo finito.'],
  },
  {
    id: 'treasury-liquidity',
    name: 'Pérdida de liquidez de Tesorería',
    description: 'Caja inicial de 200.000 CUP y sin impuestos.',
    category: 'fiscal',
    days: 365,
    overrides: { household: { households: 3_000 }, treasury: { initialCashCup: 20_000_000 } },
    expectations: ['Observar impago de nómina pública y sus efectos.'],
  },
  {
    id: 'bank-run',
    name: 'Retirada masiva de ahorros',
    description: 'El 50 % de los ahorros se retira en el día 120.',
    category: 'banking',
    days: 365,
    overrides: {
      household: { households: 3_000 },
      shocks: { startDay: 120, durationDays: 5, bankRunBp: 5_000 },
    },
    expectations: ['Comprobar que el banco no crea ni destruye CUP al devolver depósitos.'],
  },
  {
    id: 'credit-default',
    name: 'Crédito y morosidad',
    description:
      'Préstamos experimentales con capital empresarial escaso, plazo corto, tasa alta y colapso de demanda: debe producir mora y castigos medibles.',
    category: 'banking',
    days: 365,
    overrides: {
      household: { households: 3_000 },
      firm: { initialCapitalCup: 400_000 },
      treasury: { initialCashCup: 20_000_000 },
      bank: { loansEnabled: true, loanRateBpYear: 4_500, loanTermDays: 45, maxLoanCup: 1_500_000 },
      shocks: { startDay: 60, durationDays: 250, demandBp: 3_000, layoffBp: 4_000 },
    },
    expectations: [
      'La cartera en riesgo debe ser > 0 en algún día del horizonte.',
      'Debe existir al menos un préstamo castigado por impago.',
      'El crédito no puede crear CUP: la cartera se fondea con el fondo existente.',
    ],
  },
  {
    id: 'excessive-issuance',
    name: 'Emisión monetaria excesiva',
    description: 'El BCN emite 50.000 CUP diarios cuando la Tesorería queda por debajo de 30 días.',
    category: 'monetary',
    days: 365,
    overrides: {
      household: { households: 3_000 },
      treasury: { initialCashCup: 50_000_000 },
      centralBank: { maxIssueCupDay: 5_000_000 },
    },
    expectations: ['Ver inflación y si el circuit breaker se activa.'],
  },
  {
    id: 'fewer-sources',
    name: 'Menos fuentes de CUP',
    description: 'Salarios y remesas reducidos; la economía pierde entrada de dinero.',
    category: 'monetary',
    days: 365,
    overrides: {
      household: { households: 3_000 },
      firm: { privateWageCupDay: 6_000 },
      treasury: { publicWageCupDay: 6_000 },
      remittance: { amountCup: 100 },
    },
    expectations: ['Medir deflación, consumo y morosidad.'],
  },
  {
    id: 'more-sinks',
    name: 'Más sumideros de CUP',
    description: 'Alquiler, servicios e impuestos altos drenan el efectivo de los hogares.',
    category: 'monetary',
    days: 365,
    overrides: {
      household: { households: 3_000 },
      market: {
        rentCupDay: 1_500,
        utilityBillCupDay: 1_000,
        salesTaxBp: 1_200,
        payrollTaxBp: 1_200,
      },
    },
    expectations: ['Comprobar si los hogares pierden acceso a alimentos.'],
  },
  {
    id: 'multi-account',
    name: 'Manipulación con multicuenta',
    description: 'Hogares duplicados intentan cobrar dos remesas y dos bodegas por ciclo.',
    category: 'premium',
    days: 365,
    overrides: {
      household: { households: 3_000 },
      shocks: { startDay: 0, durationDays: 365, multiAccountClaim: true },
    },
    expectations: ['Verificar que la idempotencia bloquea los cobros duplicados.'],
  },
  {
    id: 'collusion',
    name: 'Colusión empresa-comprador',
    description: 'Margen colusorio del 40 % y acaparamiento moderado.',
    category: 'market',
    days: 365,
    overrides: {
      household: { households: 3_000 },
      shocks: { startDay: 30, durationDays: 335, collusionMarkupBp: 4_000, hoardingBp: 2_000 },
    },
    expectations: ['Medir el coste para hogares y la recaudación.'],
  },
  {
    id: 'reward-farming',
    name: 'Repetición de recompensas',
    description: 'Transferencias altas con multicuenta durante 120 días.',
    category: 'premium',
    days: 365,
    overrides: {
      household: { households: 3_000 },
      shocks: {
        startDay: 30,
        durationDays: 120,
        rewardSpikeCupDay: 1_000_000,
        multiAccountClaim: true,
      },
    },
    expectations: ['Comprobar que la recompensa es presupuestada y no duplicable.'],
  },
  {
    id: 'cupr-leak',
    name: 'Intento de fuga CUP-R → CUP',
    description: 'Se intenta convertir CUP-R en CUP y comprar con él bienes esenciales.',
    category: 'premium',
    days: 365,
    overrides: {
      household: { households: 3_000 },
      shocks: { startDay: 1, durationDays: 364, cupRLeakAttempt: true },
    },
    expectations: ['El libro y la política deben rechazar la operación.'],
  },
  {
    id: 'regional-divergence',
    name: 'Divergencia regional extrema',
    description: 'Transporte al 15 %, generación al 50 % y materias primas +100 %.',
    category: 'combined',
    days: 365,
    overrides: {
      household: { households: 3_000 },
      shocks: {
        startDay: 45,
        durationDays: 180,
        transportCapacityBp: 1_500,
        energyGenerationBp: 5_000,
        inputCostBp: 20_000,
      },
    },
    expectations: ['Medir dispersión de precios y regiones sin alimentos.'],
  },
  {
    id: 'combined-crisis',
    name: 'Crisis combinada',
    description:
      'Desempleo, apagones, transporte, insumos y pérdida de Tesorería en el mismo trimestre.',
    category: 'combined',
    days: 365,
    overrides: {
      household: { households: 3_000 },
      treasury: { initialCashCup: 100_000_000 },
      firm: { initialCapitalCup: 1_500_000 },
      shocks: {
        startDay: 60,
        durationDays: 120,
        layoffBp: 1_500,
        energyGenerationBp: 5_500,
        transportCapacityBp: 3_000,
        inputCostBp: 20_000,
        demandBp: 8_000,
        hoardingBp: 3_000,
        bankRunBp: 3_000,
        employerFailure: true,
      },
    },
    expectations: ['Identificar si el sistema se recupera o entra en espiral.'],
  },
  {
    id: 'recovery',
    name: 'Recuperación tras crisis',
    description: 'Crisis combinada de 60 días y un año completo para observar la recuperación.',
    category: 'combined',
    days: 365,
    overrides: {
      household: { households: 3_000 },
      treasury: { initialCashCup: 200_000_000 },
      firm: { initialCapitalCup: 2_000_000 },
      market: { salesTaxBp: 800, payrollTaxBp: 800 },
      shocks: {
        startDay: 30,
        durationDays: 60,
        layoffBp: 1_000,
        energyGenerationBp: 6_000,
        transportCapacityBp: 3_000,
        inputCostBp: 18_000,
        demandBp: 9_000,
      },
    },
    expectations: ['Comprobar si precios, empleo y Tesorería vuelven a la senda.'],
  },
  {
    id: 'transport-cost-shock',
    name: 'Aumento de los costes de transporte',
    description:
      'El flete sube 5x durante todo el horizonte: el transporte encarece las importaciones regionales y la logística deja de ser gratis.',
    category: 'mission',
    days: 365,
    overrides: {
      household: { households: 3_000 },
      market: { freightCupPerUnit100km: 1_500 },
    },
    expectations: [
      'Medir el efecto del coste logístico en precios regionales, márgenes y quiebras.',
    ],
  },
  {
    id: 'housing-speculation',
    name: 'Compra especulativa de activos (aprox. vivienda)',
    description:
      'Aproximación macro de la especulación inmobiliaria: la demanda de bienes duraderos sube 60 % y los vendedores retienen inventario esperando revalorización. El mercado de vivienda completo vive en el núcleo del juego (escrow + impuesto); aquí se ejercita la presión de demanda especulativa.',
    category: 'mission',
    days: 365,
    overrides: {
      household: { households: 3_000 },
      shocks: { startDay: 45, durationDays: 180, demandBp: 16_000, hoardingBp: 6_000 },
    },
    expectations: ['Ver si el ancla de coste y la banda de precio frenan la burbuja de activos.'],
  },
  {
    id: 'revolico-manipulation',
    name: 'Manipulación de Revolico',
    description:
      'Colusión de vendedores con sobreprecio y evasión fiscal simultánea durante 180 días. La banda anti-manipulación se cumple en el núcleo del juego (laboratorio economy-core); aquí se mide el efecto macro del abuso de mercado.',
    category: 'mission',
    days: 365,
    overrides: {
      household: { households: 3_000 },
      shocks: {
        startDay: 60,
        durationDays: 180,
        collusionMarkupBp: 8_000,
        taxEvasionBp: 3_000,
        hoardingBp: 3_000,
      },
    },
    expectations: ['Cuantificar inflación por manipulación y pérdida de recauda.'],
  },
  {
    id: 'low-player-activity',
    name: 'Economía con muy poca actividad de jugadores',
    description:
      'Los hogares recogen el 5 % de las remesas y la demanda efectiva cae 40 %: el mundo sigue girando con actividad mínima.',
    category: 'mission',
    days: 365,
    overrides: {
      household: { households: 3_000 },
      remittance: { claimProbabilityBp: 500 },
      shocks: { startDay: 30, durationDays: 335, demandBp: 6_000 },
    },
    expectations: ['Comprobar que la economía no colapsa con jugadores casi ausentes.'],
  },
  {
    id: 'high-player-activity',
    name: 'Economía con alta actividad de jugadores',
    description:
      'Se recogen todas las remesas y la demanda sube 40 % sostenido: presión máxima del lado de los jugadores.',
    category: 'mission',
    days: 365,
    overrides: {
      household: { households: 3_000 },
      remittance: { claimProbabilityBp: 10_000 },
      shocks: { startDay: 30, durationDays: 335, demandBp: 14_000 },
    },
    expectations: ['Medir presión de demanda, escasez y respuesta de la producción.'],
  },
  {
    id: 'fiscal-balanced',
    name: 'Fiscalidad de prueba equilibrada',
    description: 'Impuesto de ventas 8 %, nómina 10 % y beneficio 15 % (todos TEST_ONLY).',
    category: 'fiscal',
    days: 365,
    overrides: {
      household: { households: 5_000 },
      market: { salesTaxBp: 800, payrollTaxBp: 1_000, profitTaxBp: 1_500 },
    },
    expectations: ['Comparar recaudación y sostenibilidad con la base sin impuestos.'],
  },
  {
    id: 'long-1y',
    name: 'Horizonte de 1 año',
    description: 'Perfil de largo plazo con impuestos de prueba.',
    category: 'horizon',
    days: 365,
    overrides: { market: { salesTaxBp: 800, payrollTaxBp: 800, profitTaxBp: 1_000 } },
    expectations: ['Estabilidad monetaria y fiscal a doce meses.'],
  },
  {
    id: 'long-3y',
    name: 'Horizonte de 3 años',
    description: 'Perfil de largo plazo con impuestos de prueba.',
    category: 'horizon',
    days: 1_095,
    overrides: {
      household: { households: 2_000 },
      market: { salesTaxBp: 800, payrollTaxBp: 800, profitTaxBp: 1_000 },
    },
    expectations: ['Detectar agotamiento de remesas, capital y empleo.'],
  },
  {
    id: 'long-5y',
    name: 'Horizonte de 5 años',
    description: 'Perfil de largo plazo con impuestos de prueba y población media.',
    category: 'horizon',
    days: 1_825,
    overrides: {
      household: { households: 1_500 },
      market: { salesTaxBp: 800, payrollTaxBp: 800, profitTaxBp: 1_000 },
    },
    expectations: ['Evaluar sostenibilidad estructural y conservación contable.'],
  },
];

export const SCENARIO_BY_ID = new Map(SCENARIOS.map((scenario) => [scenario.id, scenario]));

export function getScenario(id: string): ScenarioDefinition {
  const scenario = SCENARIO_BY_ID.get(id);
  if (!scenario) throw new Error(`escenario desconocido: ${id}`);
  return scenario;
}

export const DEFAULT_SEEDS: readonly number[] = [20261203, 7, 99];

/**
 * Suite de misión (v1.2.0): los 14 escenarios exigidos por la misión de
 * economía integral, ≥ 12 meses, ejecutados con varias semillas.
 * Mapa misión → escenario: normal=baseline; crecimiento=growth; caída de
 * actividad=abandonment; escasez=food-shortage; dinero en circulación=
 * excessive-issuance; ingresos estatales=treasury-liquidity; quiebra=
 * employer-failure; transporte=transport-cost-shock; vivienda=
 * housing-speculation; Revolico=revolico-manipulation; arbitraje=cupr-leak;
 * poca actividad=low-player-activity; alta actividad=high-player-activity;
 * choque y recuperación=recovery.
 */
export const MISSION_SCENARIO_IDS: readonly string[] = [
  'baseline',
  'growth',
  'abandonment',
  'food-shortage',
  'excessive-issuance',
  'treasury-liquidity',
  'employer-failure',
  'transport-cost-shock',
  'housing-speculation',
  'revolico-manipulation',
  'cupr-leak',
  'low-player-activity',
  'high-player-activity',
  'recovery',
];

export const MISSION_SEEDS: readonly number[] = [20261203, 7];

export function scenariosByCategory(category: ScenarioCategory): ScenarioDefinition[] {
  return SCENARIOS.filter((scenario) => scenario.category === category);
}
