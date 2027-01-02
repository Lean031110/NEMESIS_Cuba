import type { PriorityPolicy } from './types.js';

/**
 * Política provisional de prioridades. Ajustar estos valores cambia el
 * comportamiento de todos los NPC: se versiona y se prueba como una sola unidad.
 */
export const NPC_PRIORITY_POLICY_V1: PriorityPolicy = Object.freeze({
  version: 'npc-priority-v1',
  maxRanked: 8,
  minScore: 0.05,
  commitmentMs: 20 * 60_000,
  hysteresisBonus: 0.15,
  crisisThreshold: 0.8,
  crisisOverrideGap: 0.2,
  needWeight: 0.6,
  relationshipWeight: 0.2,
  routineBonus: 0.12,
  effortPenaltyPerHour: 0.04,
  deadlineHorizonMs: 4 * 3_600_000,
  maxObligations: 16,
  maxOpportunities: 32,
});
