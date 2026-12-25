export interface MarketObservation {
  readonly productId: string;
  readonly anchorPriceMinor: number;
  readonly stockUnits: number;
  readonly demandUnits: number;
  readonly supplyUnits: number;
  readonly competitorPriceMinor: number | null;
}

export interface PricePolicy {
  readonly version: string;
  readonly targetStockUnits: number;
  readonly scarcityBp: number;
  readonly elasticityBp: number;
  readonly competitorWeightBp: number;
  readonly maxAdjustmentBp: number;
  readonly minPriceMinor: number;
  readonly maxPriceMinor: number;
  readonly roundingMinor: number;
}

export interface PriceQuote {
  readonly productId: string;
  readonly priceMinor: number;
  readonly anchorPriceMinor: number;
  readonly deltaBp: number;
  readonly scarcityBp: number;
  readonly elasticityBp: number;
  readonly competitorBp: number;
  readonly reason: string;
}

export interface PurchaseIntakeInput {
  readonly productId: string;
  readonly wantsUnits: number;
  readonly unitPriceMinor: number;
  readonly availableCashMinor: number;
  readonly reserveCashMinor: number;
  readonly maxUnitsPerCycle: number;
}

export interface PurchaseIntake {
  readonly productId: string;
  readonly units: number;
  readonly totalMinor: number;
  readonly affordableUnits: number;
  readonly reason: string;
}

export interface WageInput {
  readonly npcId: string;
  readonly role: string;
  readonly skillBp: number;
  readonly attendanceBp: number;
  readonly productivityBp: number;
  readonly baseWageMinor: number;
  readonly treasuryBudgetMinor: number;
  readonly minWageMinor: number;
  readonly maxWageMinor: number;
}

export interface WagePlan {
  readonly npcId: string;
  readonly wageMinor: number;
  readonly requestedMinor: number;
  readonly withinBudget: boolean;
  readonly reason: string;
}

export interface SupplyOffer {
  readonly supplierId: string;
  readonly unitPriceMinor: number;
  readonly stockUnits: number;
  readonly reliabilityBp: number;
  readonly distanceUnits: number;
}

export interface SupplyChoice {
  readonly supplierId: string;
  readonly effectiveCostMinor: number;
  readonly units: number;
  readonly reason: string;
}
