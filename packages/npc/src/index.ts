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

export { NPC_KNOWLEDGE_POLICY_V1, buildKnowledgeSnapshot, knowsFact } from './knowledge.js';
export type {
  KnowledgeFact,
  KnowledgePolicy,
  KnowledgeScope,
  KnowledgeSnapshot,
  KnowledgeSnapshotItem,
  KnowledgeViewer,
} from './knowledge.js';
export {
  NPC_EPISODIC_POLICY_V1,
  consolidateEpisodes,
  effectiveEpisodeSalience,
  recallEpisodes,
} from './episodic.js';
export type {
  EpisodeKind,
  EpisodePrivacy,
  EpisodicMemory,
  EpisodicPolicy,
  RecallQuery,
  RecallResult,
} from './episodic.js';
export {
  NPC_BOND_POLICY_V1,
  applyBondBatch,
  applySocialEvent,
  bondLevel,
  bondSignal,
  createBond,
} from './bonds.js';
export type { BondLevel, BondPolicy, SocialBond, SocialEvent, SocialEventKind } from './bonds.js';
