/**
 * Evaluación de prioridades: convierte necesidades, obligaciones,
 * oportunidades y relaciones en una lista explicable de metas.
 *
 * No hay azar: el desempate es estable por `goalId`. La meta elegida se
 * mantiene durante un compromiso mínimo para evitar oscilaciones, salvo crisis.
 */
import type { NeedKey } from '@nemesis/npc';
import { NPC_PRIORITY_POLICY_V1 } from './policy.js';
import type {
  GoalKind,
  Obligation,
  Opportunity,
  PriorityDecision,
  PriorityInput,
  PriorityNeed,
  PriorityPolicy,
  RankedGoal,
} from './types.js';

const NEED_FOR_KIND: Readonly<Partial<Record<GoalKind, readonly NeedKey[]>>> = Object.freeze({
  survival: ['hunger', 'safety'],
  rest: ['energy'],
  work: ['purpose'],
  social: ['social'],
  help: ['social', 'purpose'],
  study: ['purpose'],
  economy: ['hunger', 'safety'],
  civic: ['purpose', 'safety'],
  travel: [],
});

interface Candidate {
  goalId: string;
  kind: GoalKind;
  targetId: string;
  placeId: string;
  payoff: number;
  effortMinutes: number;
  urgency: number;
  deadlinePressure: number;
  reasons: string[];
  actorId?: string;
  isObligation: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round(value: number): number {
  return Math.round(value * 1_000) / 1_000;
}

function assertPolicy(policy: PriorityPolicy): void {
  const positive = [
    policy.commitmentMs,
    policy.deadlineHorizonMs,
    policy.maxRanked,
    policy.maxObligations,
    policy.maxOpportunities,
  ];
  if (positive.some((value) => !Number.isFinite(value) || value <= 0)) {
    throw new Error('la política de prioridades necesita límites positivos');
  }
  if (!Number.isFinite(policy.minScore) || policy.minScore < 0) {
    throw new Error('minScore inválido');
  }
}

function needDeficit(
  input: PriorityInput,
  kind: GoalKind,
): { value: number; reason: string | null } {
  const keys = NEED_FOR_KIND[kind] ?? [];
  if (keys.length === 0) return { value: 0, reason: null };
  let weighted = 0;
  let totalWeight = 0;
  let critical: PriorityNeed | null = null;
  for (const key of keys) {
    const need = input.needs.find((item) => item.key === key);
    if (need === undefined) continue;
    const weight = clamp(need.weight, 0, 10);
    weighted += ((100 - clamp(need.value, 0, 100)) / 100) * weight;
    totalWeight += weight;
    if (critical === null || need.value < critical.value) critical = need;
  }
  if (totalWeight === 0) return { value: 0, reason: null };
  const deficit = weighted / totalWeight;
  return {
    value: deficit,
    reason: critical === null ? null : `necesidad ${critical.key}=${round(critical.value)}`,
  };
}

function relationshipSignal(input: PriorityInput, actorId: string | undefined): number {
  if (actorId === undefined) return 0;
  const bond = input.relationships.find((item) => item.actorId === actorId);
  if (bond === undefined) return 0;
  return clamp((bond.trust + bond.familiarity) / 200 - bond.conflict / 100, -1, 1);
}

function deadlinePressure(deadlineMs: number, nowMs: number, horizonMs: number): number {
  const left = deadlineMs - nowMs;
  if (left <= 0) return 1;
  return round(clamp(1 - left / horizonMs, 0, 1));
}

function obligationCandidate(
  obligation: Obligation,
  input: PriorityInput,
  policy: PriorityPolicy,
): Candidate | null {
  if (input.nowMs > obligation.endsAtMs) return null;
  const startsIn = obligation.startsAtMs - input.nowMs;
  if (startsIn > policy.deadlineHorizonMs) return null;
  const pressure =
    startsIn <= 0
      ? round(
          0.6 + 0.4 * deadlinePressure(obligation.endsAtMs, input.nowMs, policy.deadlineHorizonMs),
        )
      : round(1 - startsIn / policy.deadlineHorizonMs);
  return {
    goalId: `obligation:${obligation.obligationId}`,
    kind: obligation.goalKind,
    targetId: obligation.targetId,
    placeId: obligation.placeId,
    payoff: clamp(obligation.importance, 0, 1),
    effortMinutes: 0,
    urgency: round(clamp(obligation.importance, 0, 1) * pressure),
    deadlinePressure: pressure,
    reasons: [
      `obligación ${obligation.kind}:${obligation.obligationId}`,
      startsIn <= 0 ? 'ventana activa' : `empieza en ${Math.round(startsIn / 60_000)} min`,
    ],
    isObligation: true,
  };
}

function opportunityCandidate(
  opportunity: Opportunity,
  input: PriorityInput,
  policy: PriorityPolicy,
): Candidate | null {
  if (opportunity.availableUntilMs !== undefined && opportunity.availableUntilMs <= input.nowMs) {
    return null;
  }
  if (
    opportunity.moneyCostMinor !== undefined &&
    (!Number.isSafeInteger(opportunity.moneyCostMinor) ||
      opportunity.moneyCostMinor > input.moneyMinor)
  ) {
    return null;
  }
  const energy = input.needs.find((need) => need.key === 'energy')?.value ?? 100;
  if (opportunity.minEnergy !== undefined && energy < opportunity.minEnergy) return null;
  const pressure =
    opportunity.availableUntilMs === undefined
      ? 0.3
      : deadlinePressure(opportunity.availableUntilMs, input.nowMs, policy.deadlineHorizonMs);
  return {
    goalId: `opportunity:${opportunity.opportunityId}`,
    kind: opportunity.goalKind,
    targetId: opportunity.targetId,
    placeId: opportunity.placeId,
    payoff: clamp(opportunity.payoff, 0, 1),
    effortMinutes: Math.max(0, opportunity.effortMinutes),
    urgency: round(clamp(opportunity.payoff, 0, 1) * pressure),
    deadlinePressure: round(pressure),
    reasons: ['oportunidad confirmada'],
    ...(opportunity.actorId === undefined ? {} : { actorId: opportunity.actorId }),
    isObligation: false,
  };
}

function implicitNeedCandidate(
  input: PriorityInput,
  key: NeedKey,
  kind: GoalKind,
): Candidate | null {
  const need = input.needs.find((item) => item.key === key);
  if (need === undefined) return null;
  const value = clamp(need.value, 0, 100);
  if (value >= 60) return null;
  return {
    goalId: `need:${kind}`,
    kind,
    targetId: input.placeId,
    placeId: input.placeId,
    payoff: (100 - value) / 100,
    effortMinutes: 0,
    urgency: round((100 - value) / 100),
    deadlinePressure: 0.2,
    reasons: [`necesidad ${key}=${round(value)}`],
    isObligation: false,
  };
}

function candidates(input: PriorityInput, policy: PriorityPolicy): Candidate[] {
  const list: Candidate[] = [];
  for (const obligation of input.obligations.slice(0, policy.maxObligations)) {
    const candidate = obligationCandidate(obligation, input, policy);
    if (candidate !== null) list.push(candidate);
  }
  for (const opportunity of input.opportunities.slice(0, policy.maxOpportunities)) {
    const candidate = opportunityCandidate(opportunity, input, policy);
    if (candidate !== null) list.push(candidate);
  }
  const implicit: readonly [NeedKey, GoalKind][] = [
    ['energy', 'rest'],
    ['hunger', 'survival'],
    ['social', 'social'],
  ];
  for (const [key, kind] of implicit) {
    const candidate = implicitNeedCandidate(input, key, kind);
    if (candidate !== null) list.push(candidate);
  }
  const safety = implicitNeedCandidate(input, 'safety', 'civic');
  if (safety !== null) list.push({ ...safety, goalId: 'need:safety' });
  return list;
}

function scoreCandidate(
  candidate: Candidate,
  input: PriorityInput,
  policy: PriorityPolicy,
): RankedGoal {
  const need = needDeficit(input, candidate.kind);
  const relationship = relationshipSignal(input, candidate.actorId);
  const routine = input.routineActivity === candidate.kind ? policy.routineBonus : 0;
  const effort = (candidate.effortMinutes / 60) * policy.effortPenaltyPerHour;
  let score =
    candidate.payoff * 0.5 +
    candidate.urgency * 0.4 +
    candidate.deadlinePressure * 0.1 +
    need.value * policy.needWeight +
    relationship * policy.relationshipWeight +
    routine -
    effort;
  if (candidate.goalId === input.currentGoalId && input.nowMs < input.committedUntilMs) {
    score += policy.hysteresisBonus;
  }
  const reasons = [...candidate.reasons];
  if (need.reason !== null) reasons.push(need.reason);
  if (routine > 0) reasons.push('coincide con la rutina');
  if (relationship !== 0) reasons.push(`vínculo ${round(relationship)}`);
  if (candidate.goalId === input.currentGoalId && input.nowMs < input.committedUntilMs) {
    reasons.push('compromiso vigente');
  }
  return {
    goalId: candidate.goalId,
    kind: candidate.kind,
    targetId: candidate.targetId,
    placeId: candidate.placeId,
    score: round(score),
    urgency: candidate.urgency,
    deadlinePressure: candidate.deadlinePressure,
    reasons,
  };
}

/** Ordena metas y elige una, respetando compromiso salvo crisis. */
export function evaluatePriorities(
  input: PriorityInput,
  policy: PriorityPolicy = NPC_PRIORITY_POLICY_V1,
): PriorityDecision {
  assertPolicy(policy);
  if (!Number.isFinite(input.nowMs) || input.nowMs < 0) {
    throw new Error('nowMs inválido');
  }
  if (!Number.isSafeInteger(input.moneyMinor) || input.moneyMinor < 0) {
    throw new Error('moneyMinor debe ser un entero no negativo');
  }
  const raw = candidates(input, policy);
  const ranked = raw
    .map((candidate) => scoreCandidate(candidate, input, policy))
    .sort(
      (left, right) =>
        right.score - left.score ||
        right.urgency - left.urgency ||
        left.goalId.localeCompare(right.goalId),
    )
    .slice(0, policy.maxRanked);

  const best = ranked[0] ?? null;
  const current = ranked.find((goal) => goal.goalId === input.currentGoalId) ?? null;

  if (best === null || best.score < policy.minScore) {
    return {
      npcId: input.npcId,
      chosen: null,
      ranked,
      committedUntilMs: 0,
      reconsiderAfterMs: input.nowMs + policy.commitmentMs,
      reason: 'sin meta por encima del umbral',
      policyVersion: policy.version,
    };
  }

  const crisis =
    best.urgency >= policy.crisisThreshold &&
    (current === null || best.score - current.score >= policy.crisisOverrideGap);
  const committed = input.nowMs < input.committedUntilMs && current !== null;
  const chosen = committed && !crisis ? current : best;
  const keepCommitment = committed && chosen.goalId === input.currentGoalId;
  return {
    npcId: input.npcId,
    chosen,
    ranked,
    committedUntilMs: keepCommitment ? input.committedUntilMs : input.nowMs + policy.commitmentMs,
    reconsiderAfterMs: keepCommitment
      ? Math.max(input.committedUntilMs, input.nowMs)
      : input.nowMs + policy.commitmentMs,
    reason: crisis
      ? `crisis: ${chosen.goalId}`
      : committed && !crisis
        ? `compromiso: ${chosen.goalId}`
        : `prioridad: ${chosen.goalId}`,
    policyVersion: policy.version,
  };
}

/** Reconsideración barata: evita recalcular en cada tick. */
export function shouldReconsider(
  decision: PriorityDecision,
  input: PriorityInput,
  policy: PriorityPolicy = NPC_PRIORITY_POLICY_V1,
): boolean {
  if (decision.chosen === null) return true;
  if (input.nowMs >= decision.committedUntilMs) return true;
  const crisis = input.needs.some(
    (need) =>
      (need.key === 'energy' || need.key === 'hunger') &&
      clamp(need.value, 0, 100) / 100 <= 1 - policy.crisisThreshold,
  );
  if (crisis) return true;
  const obligation = input.obligations.find(
    (item) => `obligation:${item.obligationId}` === decision.chosen?.goalId,
  );
  if (obligation !== undefined && input.nowMs > obligation.endsAtMs) return true;
  return false;
}
