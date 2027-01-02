export type SimulationLevel = 'detailed' | 'batch' | 'aggregate';

export interface SimulationCandidate {
  readonly npcId: string;
  readonly visible: boolean;
  readonly playerNearby: boolean;
  readonly distanceToPlayer: number | null;
  /** 0–1: déficit ponderado de las necesidades del NPC. */
  readonly needUrgency: number;
  readonly lastSimulatedTick: number;
  /** 0–1: fuerza del vínculo con jugadores presentes. */
  readonly relationshipSignal?: number;
  /** 0–1: importancia de la ranura de rutina actual. */
  readonly routineImportance?: number;
}

export interface SimulationBudgetPolicy {
  readonly version: string;
  readonly maxDetailed: number;
  readonly maxBatch: number;
  readonly playerRadiusWorldUnits: number;
  readonly staleTicksForPromotion: number;
  readonly urgencyPromotion: number;
  readonly batchCadenceCycles: number;
  readonly aggregateCadenceCycles: number;
  readonly maxCriticalPromotions: number;
}

export interface PlannedAgent {
  readonly npcId: string;
  readonly level: SimulationLevel;
  readonly cadenceCycles: number;
  readonly score: number;
  readonly due: boolean;
  readonly reasons: readonly string[];
}

export interface SimulationPlan {
  readonly policyVersion: string;
  readonly tick: number;
  readonly detailed: readonly PlannedAgent[];
  readonly batch: readonly PlannedAgent[];
  readonly aggregate: readonly PlannedAgent[];
  readonly plans: readonly PlannedAgent[];
  readonly degraded: boolean;
  readonly reason: string;
}

export interface SimulationBudgetInput {
  readonly tick: number;
  readonly candidates: readonly SimulationCandidate[];
  readonly policy?: SimulationBudgetPolicy;
}
