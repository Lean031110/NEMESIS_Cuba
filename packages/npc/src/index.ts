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
