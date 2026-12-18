/**
 * Reglas de la economía productiva, versión 1, estado TEST_ONLY.
 *
 * Igual que `economy-v0`, estos valores existen para que el mundo funcione y
 * se pueda probar; no son salarios, impuestos ni precios aprobados. Cada
 * operación que los usa registra la versión de regla aplicada.
 */

import { assertRuleSetAllowed, type RulePolicyOptions } from '@nemesis/economy';
import { CATALOG_STATUS, CATALOG_VERSION } from './catalog.js';

export const WORLD_RULE_SET_ID = 'economy-world-v0';
export const WORLD_RULE_SET_VERSION = 1;
export const WORLD_RULE_SET_STATUS = 'TEST_ONLY' as const;

export interface WorldRuleSet {
  readonly ruleSet: typeof WORLD_RULE_SET_ID;
  readonly version: number;
  readonly status: typeof WORLD_RULE_SET_STATUS;
  readonly taxes: {
    readonly salesBp: number;
    readonly payrollBp: number;
  };
  readonly prices: {
    readonly smoothingBp: number;
    readonly maxStepBp: number;
    readonly floorRatioBp: number;
    readonly ceilingRatioBp: number;
    readonly scarcityElasticityBp: number;
    readonly retailMarkupBp: number;
  };
  readonly logistics: {
    readonly speedKmPerTick: number;
    readonly freightPerUnitMinor: number;
    readonly freightPerKmMinor: number;
    readonly minFreightMinor: number;
    readonly baseLossBp: number;
    readonly maxLossBp: number;
    readonly coldSurchargeBp: number;
  };
  readonly households: {
    readonly consumptionShareBp: number;
  };
  readonly foreignTrade: {
    readonly importQuotaUnits: number;
    readonly exportQuotaUnits: number;
    readonly importMarkupBp: number;
    readonly transitTicks: number;
  };
  readonly replenishment: {
    readonly rawTargetCycles: number;
    readonly retailTargetDays: number;
    readonly maxOrderUnits: number;
  };
  readonly payroll: {
    readonly suspendAfterUnpaidDays: number;
    readonly bankruptAfterUnpaidDays: number;
  };
  /** Precio simbólico de adquisición de una empresa privada sin titular. */
  readonly companyAcquisitionMinor: number;
}

export const WORLD_RULE_SET_V0: WorldRuleSet = {
  ruleSet: WORLD_RULE_SET_ID,
  version: WORLD_RULE_SET_VERSION,
  status: WORLD_RULE_SET_STATUS,
  taxes: { salesBp: 500, payrollBp: 500 },
  prices: {
    smoothingBp: 2_500,
    maxStepBp: 800,
    floorRatioBp: 9_000,
    ceilingRatioBp: 30_000,
    scarcityElasticityBp: 6_000,
    retailMarkupBp: 2_000,
  },
  logistics: {
    speedKmPerTick: 25,
    freightPerUnitMinor: 20,
    freightPerKmMinor: 5,
    minFreightMinor: 100,
    baseLossBp: 50,
    maxLossBp: 2_000,
    coldSurchargeBp: 2_000,
  },
  households: { consumptionShareBp: 8_000 },
  foreignTrade: {
    importQuotaUnits: 2_000,
    exportQuotaUnits: 1_000,
    importMarkupBp: 12_000,
    transitTicks: 6,
  },
  replenishment: { rawTargetCycles: 3, retailTargetDays: 3, maxOrderUnits: 2_000 },
  payroll: { suspendAfterUnpaidDays: 3, bankruptAfterUnpaidDays: 7 },
  companyAcquisitionMinor: 500_000,
};

/** Aprobar el ledger no autoriza implícitamente precios, recetas ni salarios. */
export function assertWorldEconomyAllowed(options: RulePolicyOptions): void {
  assertRuleSetAllowed(WORLD_RULE_SET_V0, options);
  assertRuleSetAllowed(
    { ruleSet: 'economy-world-catalog', version: CATALOG_VERSION, status: CATALOG_STATUS },
    options,
  );
}
