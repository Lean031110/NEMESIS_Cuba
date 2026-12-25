import type {
  PlannedAgent,
  SimulationBudgetInput,
  SimulationBudgetPolicy,
  SimulationCandidate,
  SimulationPlan,
} from './types.js';

export const SIMULATION_BUDGET_V1: SimulationBudgetPolicy = Object.freeze({
  version: 'simulation-budget-v1',
  maxDetailed: 80,
  maxBatch: 240,
  playerRadiusWorldUnits: 3_500,
  staleTicksForPromotion: 720,
  urgencyPromotion: 0.75,
  batchCadenceCycles: 3,
  aggregateCadenceCycles: 6,
  maxCriticalPromotions: 8,
});

function assertInteger(value: number, label: string, min: number): void {
  if (!Number.isSafeInteger(value) || value < min) {
    throw new Error(`${label} inválido: ${value}`);
  }
}

function assertPolicy(policy: SimulationBudgetPolicy): void {
  assertInteger(policy.maxDetailed, 'maxDetailed', 1);
  assertInteger(policy.maxBatch, 'maxBatch', 0);
  assertInteger(policy.maxCriticalPromotions, 'maxCriticalPromotions', 0);
  assertInteger(policy.batchCadenceCycles, 'batchCadenceCycles', 1);
  assertInteger(policy.aggregateCadenceCycles, 'aggregateCadenceCycles', 1);
  const finite = [
    policy.playerRadiusWorldUnits,
    policy.staleTicksForPromotion,
    policy.urgencyPromotion,
  ];
  if (finite.some((value) => !Number.isFinite(value) || value < 0)) {
    throw new Error('la política de simulación necesita umbrales válidos');
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round(value: number): number {
  return Math.round(value * 1_000) / 1_000;
}

function scoreOf(
  candidate: SimulationCandidate,
  tick: number,
  policy: SimulationBudgetPolicy,
): number {
  let score = 0;
  if (candidate.playerNearby) score += 1_000;
  if (candidate.visible) score += 200;
  score += clamp(candidate.needUrgency, 0, 1) * 300;
  const age = Math.max(0, tick - candidate.lastSimulatedTick);
  score += Math.min(1, age / policy.staleTicksForPromotion) * 100;
  score += clamp(candidate.relationshipSignal ?? 0, 0, 1) * 50;
  score += clamp(candidate.routineImportance ?? 0, 0, 1) * 30;
  if (candidate.distanceToPlayer !== null) {
    const radius = Math.max(1, policy.playerRadiusWorldUnits);
    score -= Math.min(3, Math.max(0, candidate.distanceToPlayer) / radius) * 80;
  }
  return round(score);
}

function reasonsOf(
  candidate: SimulationCandidate,
  tick: number,
  policy: SimulationBudgetPolicy,
): string[] {
  const reasons: string[] = [];
  if (candidate.playerNearby) reasons.push('jugador cerca');
  if (candidate.visible) reasons.push('visible');
  if (candidate.needUrgency >= policy.urgencyPromotion) reasons.push('necesidad crítica');
  const age = Math.max(0, tick - candidate.lastSimulatedTick);
  if (age >= policy.staleTicksForPromotion) reasons.push('sin simular demasiado tiempo');
  if ((candidate.relationshipSignal ?? 0) >= 0.5) reasons.push('vínculo relevante');
  if (reasons.length === 0) reasons.push('prioridad base');
  return reasons;
}

function priorityOf(a: PlannedAgent, b: PlannedAgent): number {
  return b.score - a.score || a.npcId.localeCompare(b.npcId);
}

/**
 * Asigna niveles de simulación con presupuesto fijo.
 *
 * No cambia hechos ni decisiones: solo decide qué NPC recibe el ciclo completo,
 * cuál se procesa cada pocos ciclos y cuál avanza únicamente sus necesidades.
 * La selección es determinista y explicable por `score` y `reasons`.
 */
export function planSimulation(input: SimulationBudgetInput): SimulationPlan {
  assertInteger(input.tick, 'tick', 0);
  const policy = input.policy ?? SIMULATION_BUDGET_V1;
  assertPolicy(policy);
  const seen = new Set<string>();
  for (const candidate of input.candidates) {
    if (candidate.npcId.length === 0) throw new Error('npcId vacío en presupuesto');
    if (seen.has(candidate.npcId)) throw new Error(`npcId duplicado: ${candidate.npcId}`);
    seen.add(candidate.npcId);
  }

  const ranked: PlannedAgent[] = input.candidates
    .map((candidate) => {
      const age = Math.max(0, input.tick - candidate.lastSimulatedTick);
      return {
        npcId: candidate.npcId,
        level: 'aggregate' as const,
        cadenceCycles: policy.aggregateCadenceCycles,
        score: scoreOf(candidate, input.tick, policy),
        due: age >= policy.aggregateCadenceCycles,
        reasons: reasonsOf(candidate, input.tick, policy),
      };
    })
    .sort(priorityOf);

  const criticalIds = new Set(
    input.candidates
      .filter(
        (candidate) => candidate.playerNearby || candidate.needUrgency >= policy.urgencyPromotion,
      )
      .sort((left, right) => {
        const leftScore = scoreOf(left, input.tick, policy);
        const rightScore = scoreOf(right, input.tick, policy);
        return rightScore - leftScore || left.npcId.localeCompare(right.npcId);
      })
      .slice(0, policy.maxCriticalPromotions)
      .map((candidate) => candidate.npcId),
  );

  const detailedLimit = policy.maxDetailed + criticalIds.size;
  const detailed: PlannedAgent[] = [];
  const rest: PlannedAgent[] = [];
  for (const agent of ranked) {
    if (
      detailed.length < policy.maxDetailed ||
      (criticalIds.has(agent.npcId) && detailed.length < detailedLimit)
    ) {
      detailed.push({ ...agent, level: 'detailed', cadenceCycles: 1, due: true });
    } else {
      rest.push(agent);
    }
  }

  const lastSimulated = new Map(
    input.candidates.map((candidate) => [candidate.npcId, candidate.lastSimulatedTick]),
  );
  const batch: PlannedAgent[] = [];
  const aggregate: PlannedAgent[] = [];
  for (const agent of rest) {
    if (batch.length < policy.maxBatch) {
      const age = Math.max(0, input.tick - (lastSimulated.get(agent.npcId) ?? 0));
      batch.push({
        ...agent,
        level: 'batch',
        cadenceCycles: policy.batchCadenceCycles,
        due: age >= policy.batchCadenceCycles,
      });
    } else {
      aggregate.push(agent);
    }
  }

  const plans = [...detailed, ...batch, ...aggregate].sort((left, right) =>
    left.npcId.localeCompare(right.npcId),
  );
  const degraded = batch.length > 0 || aggregate.length > 0;
  return {
    policyVersion: policy.version,
    tick: input.tick,
    detailed,
    batch,
    aggregate,
    plans,
    degraded,
    reason: degraded
      ? `presupuesto: ${detailed.length} detallados, ${batch.length} por lotes, ${aggregate.length} agregados`
      : 'todos los NPC reciben simulación detallada',
  };
}
