export {
  NPC_POLICY_V1,
  NpcRuleError,
  applyAction,
  assertActionAllowed,
  decide,
  effectiveSalience,
  remember,
} from './engine.js';
export type {
  NpcAction,
  NpcActionKind,
  NpcDecision,
  NpcGoal,
  NpcMemory,
  NpcNeed,
  NpcPerception,
  NpcPolicy,
  NpcState,
  NeedKey,
  ScoredAction,
} from './types.js';
export {
  activityKindFor,
  buildNpcPerception,
  evaluateRoutine,
  localMinuteOfWeek,
  resolveRoutineSlot,
} from './routine.js';
export type {
  LocalMinute,
  NpcCapabilityReport,
  NpcPerceptionResult,
  NpcPerceptionSources,
  NpcRoutine,
  NpcRoutineActivity,
  NpcRoutineConditions,
  NpcRoutineSlot,
  RoutineContext,
  RoutineSelection,
} from './routine.js';
export { FIRST_NEIGHBORHOOD_NPCS } from './first-neighborhood.js';
export type { NeighborhoodNpcSeed } from './first-neighborhood.js';
export { NPC_NEED_DECAY_PER_HOUR, decayNeeds } from './needs.js';
export type { NpcNeedDecayRates } from './needs.js';
export { observeNpcWorld } from './perception.js';
export type { NpcObservation, NpcObservedMemory } from './perception.js';
export { planNpcSimulation } from './simulation.js';
export type {
  NpcSimulationAssignment,
  NpcSimulationBudget,
  NpcSimulationCandidate,
  NpcSimulationLevel,
  NpcSimulationPlan,
} from './simulation.js';
export { NPC_AGGREGATE_POLICY_V1, advanceAggregateRegion } from './aggregate.js';
export type { NpcAggregateNeeds, NpcAggregatePolicy, NpcAggregateState } from './aggregate.js';
export { applyProductionPlan, planProduction } from './production.js';
export type { NpcEnterpriseDefinition, NpcProductionPlan } from './production.js';
export {
  assertGovernmentProposalDraft,
  proposeGovernmentActions,
  sanitizeAdvisorProposal,
} from './government.js';
export type {
  GovernmentContext,
  GovernmentEffects,
  GovernmentProposalDraft,
  GovernmentProposalKind,
  GovernmentProposalSource,
} from './government.js';
export { sanitizeAdvisorHint } from './advisor.js';
export type { GovernmentAdvisor, NpcAdvisor, NpcAdvisorHint } from './advisor.js';
