import type { NpcPerception, NpcState } from './types.js';

export interface NpcAdvisorHint {
  readonly actionId: string;
  readonly rationale: string;
}

export interface NpcAdvisor {
  suggest(input: {
    readonly state: NpcState;
    readonly perception: NpcPerception;
  }): Promise<unknown>;
}

export interface GovernmentAdvisor {
  suggest(context: unknown): Promise<readonly unknown[]>;
}

/**
 * Un asesor (LLM o heurística externa) solo puede señalar una acción que ya
 * existe en la percepción autoritativa. El motor determinista sigue decidiendo.
 */
export function sanitizeAdvisorHint(
  raw: unknown,
  perception: NpcPerception,
): NpcAdvisorHint | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const value = raw as Record<string, unknown>;
  if (typeof value['actionId'] !== 'string') return null;
  if (!perception.availableActions.some((action) => action.id === value['actionId'])) return null;
  const rationale =
    typeof value['rationale'] === 'string' ? value['rationale'].trim().slice(0, 200) : '';
  return { actionId: value['actionId'], rationale };
}
