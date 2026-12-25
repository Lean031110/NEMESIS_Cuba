/**
 * Vínculos sociales NPC-NPC y jugador-NPC.
 *
 * Solo los hechos verificables modifican un vínculo: ayudas, tratos, promesas,
 * conflictos y conversaciones registradas. Cada evento es idempotente y las
 * ganancias positivas tienen tope diario para impedir farming.
 */

export type SocialEventKind =
  | 'meeting'
  | 'conversation'
  | 'favor'
  | 'gift'
  | 'trade'
  | 'promise_kept'
  | 'promise_broken'
  | 'conflict'
  | 'insult';

export interface SocialEvent {
  readonly eventId: string;
  readonly kind: SocialEventKind;
  readonly occurredAtMs: number;
  /** El dominio dueño confirma que ocurrió. Sin esto no hay efecto. */
  readonly verified: boolean;
}

export interface SocialBond {
  readonly fromId: string;
  readonly toId: string;
  readonly familiarity: number;
  readonly trust: number;
  readonly affinity: number;
  readonly conflict: number;
  readonly meetings: number;
  readonly lastEventAtMs: number;
  readonly dayKey: string;
  readonly dailyPositiveGain: number;
  readonly seenEventIds: readonly string[];
}

export interface BondPolicy {
  readonly maxDailyPositiveGain: number;
  readonly maxSeenEvents: number;
  readonly conflictDecayPerDay: number;
}

export const NPC_BOND_POLICY_V1: BondPolicy = Object.freeze({
  maxDailyPositiveGain: 6,
  maxSeenEvents: 32,
  conflictDecayPerDay: 1,
});

interface BondDelta {
  readonly familiarity: number;
  readonly trust: number;
  readonly affinity: number;
  readonly conflict: number;
  readonly meeting: boolean;
}

const DELTAS: Readonly<Record<SocialEventKind, BondDelta>> = Object.freeze({
  meeting: { familiarity: 1, trust: 0, affinity: 0, conflict: 0, meeting: true },
  conversation: { familiarity: 0.5, trust: 0.25, affinity: 0.25, conflict: 0, meeting: false },
  favor: { familiarity: 1, trust: 2, affinity: 1, conflict: 0, meeting: false },
  gift: { familiarity: 1, trust: 1.5, affinity: 1.5, conflict: 0, meeting: false },
  trade: { familiarity: 0.5, trust: 1, affinity: 0.5, conflict: 0, meeting: false },
  promise_kept: { familiarity: 1, trust: 2.5, affinity: 1, conflict: -1, meeting: false },
  promise_broken: { familiarity: 0, trust: -3, affinity: -1, conflict: 3, meeting: false },
  conflict: { familiarity: -1, trust: -2, affinity: -2, conflict: 4, meeting: false },
  insult: { familiarity: 0, trust: -0.5, affinity: -1, conflict: 1.5, meeting: false },
});

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round(value: number): number {
  return Math.round(value * 1_000) / 1_000;
}

function dayKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function createBond(fromId: string, toId: string, nowMs: number): SocialBond {
  if (fromId === toId) throw new Error('un vínculo necesita dos identidades distintas');
  return {
    fromId,
    toId,
    familiarity: 0,
    trust: 0,
    affinity: 0,
    conflict: 0,
    meetings: 0,
    lastEventAtMs: nowMs,
    dayKey: dayKey(nowMs),
    dailyPositiveGain: 0,
    seenEventIds: [],
  };
}

function rollover(bond: SocialBond, nowMs: number, policy: BondPolicy): SocialBond {
  const today = dayKey(nowMs);
  if (bond.dayKey === today) return bond;
  const elapsedDays = Math.max(
    1,
    Math.floor((Date.parse(today) - Date.parse(bond.dayKey)) / 86_400_000),
  );
  return {
    ...bond,
    dayKey: today,
    dailyPositiveGain: 0,
    conflict: round(clamp(bond.conflict - policy.conflictDecayPerDay * elapsedDays, 0, 100)),
  };
}

/**
 * Aplica un evento verificado. Eventos repetidos, no verificados o futuros no
 * cambian nada. Las ganancias positivas diarias se recortan al presupuesto
 * configurado, y el conflicto también limita la familiaridad máxima.
 */
export function applySocialEvent(
  bond: SocialBond,
  event: SocialEvent,
  policy: BondPolicy = NPC_BOND_POLICY_V1,
): SocialBond {
  if (!event.verified) return bond;
  if (!Number.isFinite(event.occurredAtMs) || event.occurredAtMs < bond.lastEventAtMs) return bond;
  if (bond.seenEventIds.includes(event.eventId)) return bond;
  const current = rollover(bond, event.occurredAtMs, policy);
  const delta = DELTAS[event.kind];

  let positive =
    Math.max(0, delta.familiarity) + Math.max(0, delta.trust) + Math.max(0, delta.affinity);
  const remaining = Math.max(0, policy.maxDailyPositiveGain - current.dailyPositiveGain);
  const scale = positive > 0 && positive > remaining ? remaining / positive : 1;
  positive *= scale;

  const familiarityGain = Math.max(0, delta.familiarity) * scale + Math.min(0, delta.familiarity);
  const trustGain = Math.max(0, delta.trust) * scale + Math.min(0, delta.trust);
  const affinityGain = Math.max(0, delta.affinity) * scale + Math.min(0, delta.affinity);

  // El conflicto alto impide que la familiaridad crezca por encima de 100-conflicto.
  const familiarityCeiling = clamp(100 - current.conflict, 0, 100);
  const familiarity = round(clamp(current.familiarity + familiarityGain, 0, familiarityCeiling));

  return {
    ...current,
    familiarity,
    trust: round(clamp(current.trust + trustGain, 0, 100)),
    affinity: round(clamp(current.affinity + affinityGain, 0, 100)),
    conflict: round(clamp(current.conflict + delta.conflict, 0, 100)),
    meetings: current.meetings + (delta.meeting ? 1 : 0),
    lastEventAtMs: event.occurredAtMs,
    dailyPositiveGain: round(current.dailyPositiveGain + positive),
    seenEventIds: [
      event.eventId,
      ...current.seenEventIds.filter((id) => id !== event.eventId),
    ].slice(0, policy.maxSeenEvents),
  };
}

export type BondLevel = 'desconocido' | 'de_vista' | 'conocido' | 'cercano' | 'confianza';

/** Nivel explicable para diálogo y narrativa; no es un permiso. */
export function bondLevel(bond: SocialBond): BondLevel {
  if (bond.meetings === 0 && bond.familiarity < 5) return 'desconocido';
  if (bond.familiarity < 20) return 'de_vista';
  if (bond.familiarity < 40) return 'conocido';
  if (bond.familiarity < 65) return 'cercano';
  return 'confianza';
}

/** Señal compacta que consume el contexto de diálogo. */
export function bondSignal(bond: SocialBond): {
  familiarity: number;
  trust: number;
  affinity: number;
  conflict: number;
  meetings: number;
} {
  return {
    familiarity: bond.familiarity,
    trust: bond.trust,
    affinity: bond.affinity,
    conflict: bond.conflict,
    meetings: bond.meetings,
  };
}

/**
 * Aplica un lote de eventos en orden estable por instante e id. Repetir el
 * lote completo no cambia nada gracias a `seenEventIds`.
 */
export function applyBondBatch(
  bond: SocialBond,
  events: readonly SocialEvent[],
  policy: BondPolicy = NPC_BOND_POLICY_V1,
): SocialBond {
  const ordered = [...events].sort(
    (left, right) =>
      left.occurredAtMs - right.occurredAtMs || left.eventId.localeCompare(right.eventId),
  );
  let current = bond;
  for (const event of ordered) current = applySocialEvent(current, event, policy);
  return current;
}
