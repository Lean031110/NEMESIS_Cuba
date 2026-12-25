/**
 * Prioridades y metas de un NPC. Dominio puro: sin reloj global, sin azar
 * obligatorio y sin efectos. El resultado explica por qué se eligió una meta.
 */
import type { NeedKey } from '@nemesis/npc';

export type GoalKind =
  'survival' | 'rest' | 'work' | 'social' | 'economy' | 'civic' | 'help' | 'travel' | 'study';

export interface PriorityNeed {
  readonly key: NeedKey;
  readonly value: number;
  readonly weight: number;
}

export type ObligationKind = 'shift' | 'appointment' | 'promise' | 'duty';

export interface Obligation {
  readonly obligationId: string;
  readonly kind: ObligationKind;
  readonly goalKind: GoalKind;
  readonly targetId: string;
  readonly placeId: string;
  readonly startsAtMs: number;
  readonly endsAtMs: number;
  /** 0–1. Consecuencia de incumplirla. */
  readonly importance: number;
}

export interface Opportunity {
  readonly opportunityId: string;
  readonly goalKind: GoalKind;
  readonly targetId: string;
  readonly placeId: string;
  readonly availableUntilMs?: number;
  /** 0–1. Beneficio esperado y comprobable. */
  readonly payoff: number;
  readonly effortMinutes: number;
  readonly moneyCostMinor?: number;
  readonly minEnergy?: number;
  readonly actorId?: string;
}

export interface RelationshipSignal {
  readonly actorId: string;
  readonly familiarity: number;
  readonly trust: number;
  readonly conflict: number;
}

export interface PriorityInput {
  readonly npcId: string;
  readonly nowMs: number;
  readonly placeId: string;
  readonly moneyMinor: number;
  readonly needs: readonly PriorityNeed[];
  readonly mood: number;
  readonly routineActivity: GoalKind | null;
  readonly obligations: readonly Obligation[];
  readonly opportunities: readonly Opportunity[];
  readonly relationships: readonly RelationshipSignal[];
  readonly currentGoalId: string | null;
  readonly committedUntilMs: number;
  readonly lastDecisionAtMs: number;
}

export interface RankedGoal {
  readonly goalId: string;
  readonly kind: GoalKind;
  readonly targetId: string;
  readonly placeId: string;
  readonly score: number;
  readonly urgency: number;
  readonly deadlinePressure: number;
  readonly reasons: readonly string[];
}

export interface PriorityDecision {
  readonly npcId: string;
  readonly chosen: RankedGoal | null;
  readonly ranked: readonly RankedGoal[];
  readonly committedUntilMs: number;
  readonly reconsiderAfterMs: number;
  readonly reason: string;
  readonly policyVersion: string;
}

export interface PriorityPolicy {
  readonly version: string;
  readonly maxRanked: number;
  readonly minScore: number;
  readonly commitmentMs: number;
  readonly hysteresisBonus: number;
  readonly crisisThreshold: number;
  readonly crisisOverrideGap: number;
  readonly needWeight: number;
  readonly relationshipWeight: number;
  readonly routineBonus: number;
  readonly effortPenaltyPerHour: number;
  readonly deadlineHorizonMs: number;
  readonly maxObligations: number;
  readonly maxOpportunities: number;
}
