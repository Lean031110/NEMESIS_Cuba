export type GovernmentProposalKind = 'food_subsidy' | 'public_works';
export type GovernmentProposalSource = 'rule' | 'advisor';

export interface GovernmentContext {
  readonly regionId: string;
  readonly population: number;
  readonly foodUnits: number;
  readonly unrest: number;
  readonly hunger: number;
  readonly infrastructure: number;
  readonly nowMs: number;
}

export interface GovernmentEffects {
  readonly regionId: string;
  readonly foodUnits?: number;
  readonly unrestDelta?: number;
}

export interface GovernmentProposalDraft {
  readonly kind: GovernmentProposalKind;
  readonly title: string;
  readonly summary: string;
  readonly regionId: string;
  readonly evidence: Readonly<Record<string, string | number | boolean>>;
  readonly effects: GovernmentEffects;
  readonly source: GovernmentProposalSource;
  readonly idempotencyKey: string;
}

const KINDS = new Set<GovernmentProposalKind>(['food_subsidy', 'public_works']);
const REGION_PATTERN = /^[a-z0-9][a-z0-9_-]{1,127}$/;

function integer(value: number, label: string, min: number, max: number): number {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`${label} debe ser un entero entre ${min} y ${max}`);
  }
  return value;
}

function text(value: unknown, label: string, max: number): string {
  if (typeof value !== 'string') throw new Error(`${label} debe ser texto`);
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > max) throw new Error(`${label} inválido`);
  return trimmed;
}

function normalizeEffects(
  kind: GovernmentProposalKind,
  raw: unknown,
  regionId: string,
): GovernmentEffects {
  if (typeof raw !== 'object' || raw === null) throw new Error('effects debe ser un objeto');
  const value = raw as Record<string, unknown>;
  if (value['regionId'] !== regionId) throw new Error('effects.regionId debe coincidir');
  if (kind === 'food_subsidy') {
    if (value['unrestDelta'] !== undefined) throw new Error('food_subsidy no admite unrestDelta');
    return {
      regionId,
      foodUnits: integer(Number(value['foodUnits']), 'effects.foodUnits', 1, 100_000),
    };
  }
  if (value['foodUnits'] !== undefined) throw new Error('public_works no admite foodUnits');
  return {
    regionId,
    unrestDelta: integer(Number(value['unrestDelta']), 'effects.unrestDelta', -100, -1),
  };
}

export function assertGovernmentProposalDraft(draft: GovernmentProposalDraft): void {
  if (!KINDS.has(draft.kind)) throw new Error('kind de propuesta no permitido');
  if (!REGION_PATTERN.test(draft.regionId)) throw new Error('regionId inválido');
  if (draft.effects.regionId !== draft.regionId) throw new Error('la propuesta cruza regiones');
  text(draft.title, 'title', 120);
  text(draft.summary, 'summary', 500);
  text(draft.idempotencyKey, 'idempotencyKey', 128);
  if (draft.idempotencyKey.length < 8) throw new Error('idempotencyKey demasiado corta');
  if (draft.source !== 'rule' && draft.source !== 'advisor') throw new Error('source inválido');
  normalizeEffects(draft.kind, draft.effects, draft.regionId);
}

function dayKey(nowMs: number): string {
  if (!Number.isFinite(nowMs) || nowMs < 0) throw new Error('nowMs inválido');
  return new Date(nowMs).toISOString().slice(0, 10);
}

/**
 * Propuestas automáticas basadas solo en estado autoritativo. No se aprueban
 * ni se aplican aquí: el gobierno exige una decisión administrativa explícita.
 */
export function proposeGovernmentActions(context: GovernmentContext): GovernmentProposalDraft[] {
  if (!REGION_PATTERN.test(context.regionId)) throw new Error('regionId inválido');
  if (!Number.isSafeInteger(context.population) || context.population < 0) {
    throw new Error('population inválida');
  }
  if (!Number.isFinite(context.foodUnits) || context.foodUnits < 0)
    throw new Error('foodUnits inválido');
  if (!Number.isFinite(context.unrest) || context.unrest < 0 || context.unrest > 100) {
    throw new Error('unrest inválido');
  }
  if (!Number.isFinite(context.hunger) || context.hunger < 0 || context.hunger > 100) {
    throw new Error('hunger inválido');
  }

  const day = dayKey(context.nowMs);
  const foodPerCapita = context.population === 0 ? 0 : context.foodUnits / context.population;
  const drafts: GovernmentProposalDraft[] = [];
  if (foodPerCapita < 1) {
    const amount = Math.min(100_000, Math.max(100, Math.ceil(context.population * 0.5)));
    drafts.push({
      kind: 'food_subsidy',
      title: 'Subsidio alimentario de emergencia',
      summary:
        'La reserva por habitante está por debajo de una unidad; se propone una compra pública.',
      regionId: context.regionId,
      evidence: {
        foodPerCapita: Number(foodPerCapita.toFixed(3)),
        hunger: Number(context.hunger.toFixed(3)),
        population: context.population,
      },
      effects: { regionId: context.regionId, foodUnits: amount },
      source: 'rule',
      idempotencyKey: `gov:rule:${context.regionId}:food:${day}`,
    });
  }
  if (context.unrest >= 60) {
    drafts.push({
      kind: 'public_works',
      title: 'Obras públicas para reducir el descontento',
      summary: 'El descontento supera el umbral; se propone una intervención de infraestructura.',
      regionId: context.regionId,
      evidence: {
        unrest: Number(context.unrest.toFixed(3)),
        infrastructure: Number(context.infrastructure.toFixed(3)),
      },
      effects: { regionId: context.regionId, unrestDelta: -10 },
      source: 'rule',
      idempotencyKey: `gov:rule:${context.regionId}:works:${day}`,
    });
  }
  return drafts;
}

/**
 * Convierte una sugerencia externa (por ejemplo, un LLM) en una propuesta
 * válida. No puede aprobar, aplicar ni inventar efectos fuera del catálogo.
 */
export function sanitizeAdvisorProposal(
  raw: unknown,
  context: GovernmentContext,
): GovernmentProposalDraft | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const value = raw as Record<string, unknown>;
  if (typeof value['kind'] !== 'string' || !KINDS.has(value['kind'] as GovernmentProposalKind)) {
    return null;
  }
  const kind = value['kind'] as GovernmentProposalKind;
  let title: string;
  let summary: string;
  try {
    title = text(value['title'], 'title', 120);
    summary = text(value['summary'], 'summary', 500);
  } catch {
    return null;
  }
  let effects: GovernmentEffects;
  try {
    effects = normalizeEffects(kind, value['effects'], context.regionId);
  } catch {
    return null;
  }
  const evidence: Record<string, string | number | boolean> = {};
  if (typeof value['evidence'] === 'object' && value['evidence'] !== null) {
    for (const [key, item] of Object.entries(value['evidence'] as Record<string, unknown>)) {
      if (typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean') {
        evidence[key.slice(0, 64)] = typeof item === 'string' ? item.slice(0, 300) : item;
      }
    }
  }
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return {
    kind,
    title,
    summary,
    regionId: context.regionId,
    evidence,
    effects,
    source: 'advisor',
    idempotencyKey: `gov:advisor:${context.regionId}:${kind}:${slug}`,
  };
}
