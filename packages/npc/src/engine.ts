import type {
  NpcAction,
  NpcDecision,
  NpcMemory,
  NpcNeed,
  NpcPerception,
  NpcPolicy,
  NpcState,
  ScoredAction,
} from './types.js';

export class NpcRuleError extends Error {
  override readonly name = 'NpcRuleError';
}

export const NPC_POLICY_V1: NpcPolicy = {
  version: 'npc-v1',
  maxMemoryEntries: 64,
  memoryHalfLifeMs: 7 * 24 * 3_600_000,
  riskWeight: 0.25,
  distanceWeight: 0.1,
  goalWeight: 0.2,
  moodWeight: 0.05,
};

const ALLOWED_KINDS = new Set(['move', 'eat', 'rest', 'work', 'socialize', 'buy']);
const PRIVILEGED_PREFIXES = ['admin.', 'ledger.', 'policy.', 'treasury.', 'grant.'];

function assertFinite(value: number, label: string): void {
  if (!Number.isFinite(value)) {
    throw new NpcRuleError(`${label} debe ser finito`);
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round(value: number): number {
  return Math.round(value * 1_000) / 1_000;
}

export function assertActionAllowed(action: NpcAction): void {
  if (!ALLOWED_KINDS.has(action.kind)) {
    throw new NpcRuleError(`acción no permitida: ${action.kind}`);
  }
  if (PRIVILEGED_PREFIXES.some((prefix) => action.id.startsWith(prefix))) {
    throw new NpcRuleError(`acción privilegiada rechazada: ${action.id}`);
  }
  if (!Number.isFinite(action.durationMinutes) || action.durationMinutes < 0) {
    throw new NpcRuleError('durationMinutes inválido');
  }
}

function needMap(needs: readonly NpcNeed[]): Map<string, NpcNeed> {
  const map = new Map<string, NpcNeed>();
  for (const need of needs) {
    assertFinite(need.value, `need.${need.key}.value`);
    assertFinite(need.weight, `need.${need.key}.weight`);
    if (need.value < 0 || need.value > 100) {
      throw new NpcRuleError(`need.${need.key}.value fuera de 0-100`);
    }
    map.set(need.key, need);
  }
  return map;
}

export function effectiveSalience(memory: NpcMemory, nowMs: number, policy: NpcPolicy): number {
  const age = Math.max(0, nowMs - memory.lastSeenMs);
  const decay = Math.pow(0.5, age / policy.memoryHalfLifeMs);
  return round(clamp(memory.salience, 0, 1) * decay);
}

export function remember(
  memory: readonly NpcMemory[],
  entry: NpcMemory,
  policy: NpcPolicy,
): readonly NpcMemory[] {
  const without = memory.filter((item) => item.id !== entry.id);
  const next = [...without, entry]
    .sort((a, b) => b.lastSeenMs - a.lastSeenMs || a.id.localeCompare(b.id))
    .slice(0, policy.maxMemoryEntries);
  return next;
}

function memoryBoost(
  state: NpcState,
  action: NpcAction,
  perception: NpcPerception,
  policy: NpcPolicy,
): { boost: number; reason: string | null } {
  let boost = 0;
  let reason: string | null = null;
  for (const memory of state.memory) {
    const matches =
      memory.subjectId === action.id ||
      memory.subjectId === action.locationId ||
      (action.kind === 'socialize' && perception.nearbyNpcIds.includes(memory.subjectId));
    if (!matches) continue;
    const salience = effectiveSalience(memory, perception.nowMs, policy);
    const delta = memory.kind === 'person' ? salience * 0.2 : salience * 0.1;
    if (delta > boost) {
      boost = delta;
      reason = `memoria ${memory.kind}:${memory.subjectId}`;
    }
  }
  return { boost, reason };
}

function actionScore(
  state: NpcState,
  action: NpcAction,
  perception: NpcPerception,
  policy: NpcPolicy,
): { score: number; reason: string } | null {
  assertActionAllowed(action);

  if (
    action.requires?.moneyMinor !== undefined &&
    perception.moneyMinor < action.requires.moneyMinor
  ) {
    return null;
  }
  const energy = state.needs.find((need) => need.key === 'energy')?.value ?? 100;
  if (action.requires?.minEnergy !== undefined && energy < action.requires.minEnergy) {
    return null;
  }
  const cooldown = state.cooldownUntilMs[action.id] ?? 0;
  if (perception.nowMs < cooldown) {
    return null;
  }
  if (action.locationId !== undefined && action.locationId !== perception.locationId) {
    return null;
  }

  const needs = needMap(state.needs);
  let utility = 0;
  const reasons: string[] = [];
  for (const [key, delta] of Object.entries(action.effects ?? {})) {
    if (delta === undefined) continue;
    const need = needs.get(key);
    if (need === undefined) continue;
    const deficit = (100 - need.value) / 100;
    const gain = delta > 0 ? deficit * delta * need.weight : -Math.abs(delta) * need.weight;
    utility += gain;
    if (Math.abs(gain) > 0.01) {
      reasons.push(`${key}${delta > 0 ? '+' : ''}${round(gain)}`);
    }
  }

  const goal = state.goals.find(
    (item) => item.untilMs === undefined || item.untilMs > perception.nowMs,
  );
  if (goal !== undefined) {
    const need = needs.get(goal.need);
    if (need !== undefined && (action.effects?.[goal.need] ?? 0) > 0) {
      utility += ((100 - need.value) / 100) * goal.weight * policy.goalWeight;
      reasons.push(`meta:${goal.id}`);
    }
  }

  const memory = memoryBoost(state, action, perception, policy);
  utility += memory.boost;
  if (memory.reason !== null) {
    reasons.push(memory.reason);
  }

  utility += ((state.mood - 50) / 100) * policy.moodWeight;
  utility -= (action.risk ?? 0) * policy.riskWeight;
  utility -= Math.min(action.durationMinutes / 240, 1) * policy.distanceWeight;

  return {
    score: round(utility),
    reason: reasons.length === 0 ? 'utilidad base' : reasons.join(', '),
  };
}

export function decide(
  state: NpcState,
  perception: NpcPerception,
  policy: NpcPolicy = NPC_POLICY_V1,
): NpcDecision {
  assertFinite(perception.nowMs, 'nowMs');
  if (perception.nowMs < 0) {
    throw new NpcRuleError('nowMs no puede ser negativo');
  }
  if (policy.maxMemoryEntries < 1) {
    throw new NpcRuleError('maxMemoryEntries debe ser >= 1');
  }
  if (policy.memoryHalfLifeMs <= 0) {
    throw new NpcRuleError('memoryHalfLifeMs debe ser > 0');
  }

  const considered: ScoredAction[] = [];
  for (const action of perception.availableActions) {
    const scored = actionScore(state, action, perception, policy);
    if (scored !== null) {
      considered.push({ actionId: action.id, score: scored.score, reason: scored.reason });
    }
  }
  considered.sort((a, b) => b.score - a.score || a.actionId.localeCompare(b.actionId));

  const best = considered[0];
  if (best === undefined || best.score <= 0) {
    return {
      npcId: state.npcId,
      actionId: null,
      score: 0,
      reason: 'ninguna acción mejora el estado',
      policyVersion: policy.version,
      considered,
    };
  }
  return {
    npcId: state.npcId,
    actionId: best.actionId,
    score: best.score,
    reason: best.reason,
    policyVersion: policy.version,
    considered,
  };
}

export function applyAction(state: NpcState, action: NpcAction, nowMs: number): NpcState {
  assertActionAllowed(action);
  assertFinite(nowMs, 'nowMs');
  const effects = action.effects ?? {};
  const needs = state.needs.map((need) => {
    const delta = effects[need.key] ?? 0;
    return { ...need, value: round(clamp(need.value + delta, 0, 100)) };
  });
  const next: NpcState = {
    ...state,
    locationId: action.locationId ?? state.locationId,
    needs,
    mood: round(clamp(state.mood + (action.moodDelta ?? 0), 0, 100)),
    cooldownUntilMs: {
      ...state.cooldownUntilMs,
      [action.id]: nowMs + action.durationMinutes * 60_000,
    },
  };
  return next;
}
