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
