/**
 * Director narrativo determinista.
 *
 * Selecciona storylets escritos según estado, tensión, lugar, actores,
 * novedad, enfriamiento y arcos. No redacta: solo elige y aplica efectos
 * declarados. El texto siempre viene del catálogo revisado.
 */
import { sha256Hex } from '@nemesis/runtime';
import type {
  NarrativeCondition,
  NarrativeContext,
  NarrativePolicy,
  NarrativeSelection,
  NarrativeState,
  RankedStorylet,
  Storylet,
} from './types.js';

export const NARRATIVE_POLICY_V1: NarrativePolicy = Object.freeze({
  version: 'narrative-v1',
  recentWindow: 12,
  noveltyPenalty: 1.5,
  arcBonus: 0.8,
  tagBonus: 0.25,
  placeBonus: 0.35,
  actorBonus: 0.3,
  tensionFitBonus: 0.5,
  selectionWindow: 1.2,
  maxTensionDelta: 0.4,
  tensionDecayPerTurn: 0.03,
});

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round(value: number): number {
  return Math.round(value * 1_000) / 1_000;
}

function counter(state: NarrativeState, key: string): number {
  return state.counters[key] ?? 0;
}

function recentIndex(state: NarrativeState, storyletId: string): number {
  return state.recentStoryletIds.indexOf(storyletId);
}

function conditionPasses(
  condition: NarrativeCondition,
  state: NarrativeState,
  context: NarrativeContext,
): boolean {
  switch (condition.kind) {
    case 'flag':
      return (state.flags[condition.flag] ?? false) === condition.value;
    case 'counter': {
      const value = counter(state, condition.counter);
      if (condition.min !== undefined && value < condition.min) return false;
      if (condition.max !== undefined && value > condition.max) return false;
      return true;
    }
    case 'tension_max':
      return state.tension <= condition.value;
    case 'tension_min':
      return state.tension >= condition.value;
    case 'recent_storylet': {
      const index = recentIndex(state, condition.storyletId);
      return index >= 0 && index < condition.turns;
    }
    case 'not_recent_storylet': {
      const index = recentIndex(state, condition.storyletId);
      return index < 0 || index >= condition.turns;
    }
    case 'arc_stage':
      return (state.arcs[condition.arcId] ?? 0) === condition.stage;
    case 'place':
      return context.placeId === condition.placeId;
    case 'actor':
      return context.actorIds.includes(condition.actorId);
  }
}

function isEligible(storylet: Storylet, state: NarrativeState, context: NarrativeContext): boolean {
  if (state.tension < storylet.tensionBand[0] || state.tension > storylet.tensionBand[1]) {
    return false;
  }
  if (recentIndex(state, storylet.storyletId) >= 0 && storylet.cooldownTurns > 0) {
    const index = recentIndex(state, storylet.storyletId);
    if (index < storylet.cooldownTurns) return false;
  }
  if (
    storylet.arc !== undefined &&
    (state.arcs[storylet.arc.arcId] ?? 0) !== storylet.arc.stage - 1
  ) {
    return false;
  }
  return storylet.conditions.every((condition) => conditionPasses(condition, state, context));
}

function scoreStorylet(
  storylet: Storylet,
  state: NarrativeState,
  context: NarrativeContext,
  policy: NarrativePolicy,
): RankedStorylet {
  const reasons: string[] = [];
  let score = clamp(storylet.weight, 0, 10);
  if (storylet.weight === 0) reasons.push('peso cero');
  const overlap = storylet.tags.filter((tag) => context.tags.includes(tag)).length;
  if (overlap > 0) {
    score += Math.min(overlap, 3) * policy.tagBonus;
    reasons.push(`etiquetas ${overlap}`);
  }
  if (storylet.conditions.some((condition) => condition.kind === 'place')) {
    score += policy.placeBonus;
    reasons.push('lugar específico');
  }
  if (storylet.conditions.some((condition) => condition.kind === 'actor')) {
    score += policy.actorBonus;
    reasons.push('actor presente');
  }
  if (storylet.arc !== undefined) {
    score += policy.arcBonus;
    reasons.push(`arco ${storylet.arc.arcId}:${storylet.arc.stage}`);
  }
  const middle = (storylet.tensionBand[0] + storylet.tensionBand[1]) / 2;
  const fit = 1 - Math.min(1, Math.abs(state.tension - middle) * 2);
  score += fit * policy.tensionFitBonus;
  const index = recentIndex(state, storylet.storyletId);
  if (index >= 0 && index < policy.recentWindow) {
    const penalty = policy.noveltyPenalty * (1 - index / policy.recentWindow);
    score -= penalty;
    reasons.push(`reciente -${round(penalty)}`);
  }
  return { storyletId: storylet.storyletId, score: round(score), reasons };
}

function chooseRanked(
  ranked: readonly RankedStorylet[],
  state: NarrativeState,
  contentVersion: string,
  policy: NarrativePolicy,
): RankedStorylet | null {
  const best = ranked[0];
  if (best === undefined || best.score <= 0) return null;
  const pool = ranked.filter((item) => item.score >= best.score - policy.selectionWindow);
  const weights = pool.map((item) =>
    Math.max(1, Math.round((policy.selectionWindow + 1 - (best.score - item.score)) * 10)),
  );
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const draw =
    Number.parseInt(
      sha256Hex(`${state.worldId}:${state.turn}:${contentVersion}:${best.storyletId}`).slice(0, 8),
      16,
    ) % total;
  let cursor = draw;
  for (let index = 0; index < pool.length; index += 1) {
    cursor -= weights[index] ?? 0;
    const item = pool[index];
    if (cursor < 0 && item !== undefined) return item;
  }
  return best;
}

export function contentVersionOf(storylets: readonly Storylet[]): string {
  return sha256Hex(
    storylets
      .map((storylet) => storylet.storyletId)
      .sort((left, right) => (left < right ? -1 : left > right ? 1 : 0))
      .join('|'),
  ).slice(0, 16);
}

export function applyStorylet(state: NarrativeState, storylet: Storylet): NarrativeState {
  const counters = { ...state.counters };
  const flags = { ...state.flags };
  let tensionDelta = 0;
  for (const effect of storylet.effects) {
    if (effect.counter !== undefined) {
      const next = (counters[effect.counter.key] ?? 0) + effect.counter.delta;
      counters[effect.counter.key] = Math.max(0, Math.min(1_000_000, Math.trunc(next)));
    }
    if (effect.flag !== undefined) {
      flags[effect.flag.key] = effect.flag.value;
    }
    tensionDelta += effect.tensionDelta ?? 0;
  }
  const arcs = { ...state.arcs };
  if (storylet.arc !== undefined) arcs[storylet.arc.arcId] = storylet.arc.stage;
  return {
    ...state,
    tension: round(clamp(state.tension + tensionDelta, 0, 1)),
    counters,
    flags,
    arcs,
    recentStoryletIds: [storylet.storyletId, ...state.recentStoryletIds].slice(0, 32),
    lastStoryletId: storylet.storyletId,
  };
}

export function advanceNarrativeTurn(
  state: NarrativeState,
  policy: NarrativePolicy = NARRATIVE_POLICY_V1,
): NarrativeState {
  return {
    ...state,
    turn: state.turn + 1,
    tension: round(clamp(state.tension - policy.tensionDecayPerTurn, 0, 1)),
  };
}

/**
 * Selecciona un storylet, aplica sus efectos declarados y avanza el turno con
 * la decadencia de tensión. `applyStorylet` por sí solo no mueve el turno.
 */
export function selectNarrativeBeat(input: {
  readonly storylets: readonly Storylet[];
  readonly state: NarrativeState;
  readonly context: NarrativeContext;
  readonly policy?: NarrativePolicy;
}): NarrativeSelection {
  const policy = input.policy ?? NARRATIVE_POLICY_V1;
  const eligible = input.storylets.filter((storylet) =>
    isEligible(storylet, input.state, input.context),
  );
  const ranked = eligible
    .map((storylet) => scoreStorylet(storylet, input.state, input.context, policy))
    .sort(
      (left, right) => right.score - left.score || left.storyletId.localeCompare(right.storyletId),
    )
    .slice(0, 12);
  const contentVersion = contentVersionOf(input.storylets);
  const chosen = chooseRanked(ranked, input.state, contentVersion, policy);
  const storylet =
    chosen === null
      ? null
      : (input.storylets.find((item) => item.storyletId === chosen.storyletId) ?? null);
  const base = advanceNarrativeTurn(input.state, policy);
  const nextState = storylet === null ? base : applyStorylet(base, storylet);
  return {
    storylet,
    ranked,
    reason:
      storylet === null
        ? 'sin storylet elegible'
        : `elegido ${storylet.storyletId} (${chosen?.score ?? 0})`,
    nextState,
    policyVersion: policy.version,
    contentVersion,
  };
}
