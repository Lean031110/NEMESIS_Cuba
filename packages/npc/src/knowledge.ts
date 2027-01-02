/**
 * Conocimiento y percepción acotada de un NPC.
 *
 * El NPC solo recibe hechos autoritativos dentro de su alcance: lugar, rol,
 * relación y radio. Un hecho ausente o no confirmado no se convierte en una
 * suposición: simplemente no existe para él.
 */

export type KnowledgeScope = 'public' | 'role' | 'relationship';

export interface KnowledgeFact {
  readonly factId: string;
  readonly kind: string;
  readonly subjectId: string;
  /** Texto escrito y saneado por el dominio dueño. */
  readonly summary: string;
  readonly scope: KnowledgeScope;
  /** Lugar donde el hecho es observable; si falta, aplica por rol/relación. */
  readonly placeId?: string;
  /** Roles que conocen el hecho. Obligatorio para `scope = role`. */
  readonly roles?: readonly string[];
  /** Personas que pueden conocer un hecho de relación. */
  readonly knownBy?: readonly string[];
  readonly observedAtMs: number;
  readonly expiresAtMs?: number;
}

export interface KnowledgeViewer {
  readonly npcId: string;
  readonly role: string;
  readonly placeId: string;
  /** Identidades con vínculo comprobado (amistad, trato, conversación). */
  readonly knownActorIds: readonly string[];
  readonly nowMs: number;
}

export interface KnowledgePolicy {
  readonly maxFacts: number;
  readonly placeBoost: number;
  readonly relationshipBoost: number;
  readonly recencyHalfLifeMs: number;
}

export const NPC_KNOWLEDGE_POLICY_V1: KnowledgePolicy = Object.freeze({
  maxFacts: 12,
  placeBoost: 3,
  relationshipBoost: 2,
  recencyHalfLifeMs: 7 * 24 * 3_600_000,
});

export interface KnowledgeSnapshotItem {
  readonly factId: string;
  readonly kind: string;
  readonly subjectId: string;
  readonly summary: string;
}

export interface KnowledgeSnapshot {
  readonly facts: readonly KnowledgeSnapshotItem[];
  readonly truncated: boolean;
}

function round(value: number): number {
  return Math.round(value * 1_000) / 1_000;
}

function isVisible(fact: KnowledgeFact, viewer: KnowledgeViewer): boolean {
  if (fact.expiresAtMs !== undefined && fact.expiresAtMs <= viewer.nowMs) return false;
  if (fact.scope === 'public') {
    return fact.placeId === undefined || fact.placeId === viewer.placeId;
  }
  if (fact.scope === 'role') {
    if (fact.roles === undefined || !fact.roles.includes(viewer.role)) return false;
    return fact.placeId === undefined || fact.placeId === viewer.placeId;
  }
  // Relación: solo hechos de personas con vínculo comprobado.
  return fact.knownBy !== undefined && fact.knownBy.includes(viewer.npcId);
}

function relevance(fact: KnowledgeFact, viewer: KnowledgeViewer, policy: KnowledgePolicy): number {
  const age = Math.max(0, viewer.nowMs - fact.observedAtMs);
  const recency = Math.pow(0.5, age / policy.recencyHalfLifeMs) * 2;
  const place = fact.placeId === viewer.placeId ? policy.placeBoost : 0;
  const relationship =
    fact.scope === 'relationship' && viewer.knownActorIds.includes(fact.subjectId)
      ? policy.relationshipBoost
      : 0;
  return round(recency + place + relationship);
}

/**
 * Recorta el mundo a lo que este NPC puede percibir. Ordena por relevancia y
 * luego por id para que el resultado sea reproducible.
 */
export function buildKnowledgeSnapshot(
  facts: readonly KnowledgeFact[],
  viewer: KnowledgeViewer,
  policy: KnowledgePolicy = NPC_KNOWLEDGE_POLICY_V1,
): KnowledgeSnapshot {
  if (!Number.isInteger(policy.maxFacts) || policy.maxFacts < 1) {
    throw new Error('maxFacts debe ser un entero >= 1');
  }
  const visible = facts
    .filter((fact) => isVisible(fact, viewer))
    .map((fact) => ({ fact, score: relevance(fact, viewer, policy) }))
    .sort(
      (left, right) =>
        right.score - left.score || left.fact.factId.localeCompare(right.fact.factId),
    );
  const selected = visible.slice(0, policy.maxFacts);
  return {
    facts: selected.map(({ fact }) => ({
      factId: fact.factId,
      kind: fact.kind,
      subjectId: fact.subjectId,
      summary: fact.summary,
    })),
    truncated: visible.length > selected.length,
  };
}

/** Comprueba si un NPC puede afirmar un hecho concreto. */
export function knowsFact(
  facts: readonly KnowledgeFact[],
  viewer: KnowledgeViewer,
  factId: string,
): boolean {
  return facts.some((fact) => fact.factId === factId && isVisible(fact, viewer));
}
