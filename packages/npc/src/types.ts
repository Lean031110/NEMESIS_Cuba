export type NeedKey = 'energy' | 'hunger' | 'social' | 'safety' | 'purpose';

export type NpcActionKind = 'move' | 'eat' | 'rest' | 'work' | 'socialize' | 'buy';

export interface NpcNeed {
  readonly key: NeedKey;
  /** 0 = necesidad crítica, 100 = satisfecha. */
  readonly value: number;
  readonly weight: number;
}

export interface NpcMemory {
  readonly id: string;
  readonly kind: 'event' | 'person' | 'place';
  readonly subjectId: string;
  /** 0-1; se combina con la decadencia temporal. */
  readonly salience: number;
  readonly createdAtMs: number;
  readonly lastSeenMs: number;
  readonly note?: string;
}

export interface NpcGoal {
  readonly id: string;
  readonly need: NeedKey;
  readonly weight: number;
  readonly untilMs?: number;
}

export interface NpcState {
  readonly npcId: string;
  readonly locationId: string;
  readonly needs: readonly NpcNeed[];
  readonly mood: number;
  readonly goals: readonly NpcGoal[];
  readonly memory: readonly NpcMemory[];
  readonly cooldownUntilMs: Readonly<Record<string, number>>;
}

export interface NpcAction {
  readonly id: string;
  readonly kind: NpcActionKind;
  readonly locationId?: string;
  /** Destino lógico de una acción `move`; no se aplica dentro del motor puro. */
  readonly targetLocationId?: string;
  readonly durationMinutes: number;
  readonly requires?: {
    readonly moneyMinor?: number;
    readonly minEnergy?: number;
  };
  readonly effects?: Partial<Record<NeedKey, number>>;
  readonly moodDelta?: number;
  readonly risk?: number;
}

export interface NpcPerception {
  readonly nowMs: number;
  readonly locationId: string;
  readonly availableActions: readonly NpcAction[];
  readonly nearbyNpcIds: readonly string[];
  readonly moneyMinor: number;
  readonly recentEventIds?: readonly string[];
}

export interface ScoredAction {
  readonly actionId: string;
  readonly score: number;
  readonly reason: string;
}

export interface NpcDecision {
  readonly npcId: string;
  readonly actionId: string | null;
  readonly score: number;
  readonly reason: string;
  readonly policyVersion: string;
  readonly considered: readonly ScoredAction[];
}

export interface NpcPolicy {
  readonly version: string;
  readonly maxMemoryEntries: number;
  readonly memoryHalfLifeMs: number;
  readonly riskWeight: number;
  readonly distanceWeight: number;
  readonly goalWeight: number;
  readonly moodWeight: number;
}
