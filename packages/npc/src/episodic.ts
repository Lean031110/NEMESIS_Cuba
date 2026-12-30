/**
 * Memoria episódica y social de NPC.
 *
 * Guarda episodios resumidos y estructurados, con retención y privacidad
 * explícitas. No conserva transcripciones: solo qué ocurrió, con quién, dónde,
 * cuándo y con qué resultado resumido.
 */

export type EpisodeKind =
  'conversation' | 'transaction' | 'event' | 'promise' | 'favor' | 'conflict';

export type EpisodePrivacy = 'public' | 'private' | 'sensitive';

export interface EpisodicMemory {
  readonly episodeId: string;
  readonly npcId: string;
  readonly kind: EpisodeKind;
  readonly subjectId: string;
  readonly summary: string;
  readonly placeId: string;
  readonly participants: readonly string[];
  readonly occurredAtMs: number;
  /** 0–1. */
  readonly salience: number;
  readonly privacy: EpisodePrivacy;
  readonly outcome: 'positive' | 'neutral' | 'negative';
}

export interface EpisodicPolicy {
  readonly maxEpisodes: number;
  readonly retentionMs: Readonly<Record<EpisodePrivacy, number>>;
  readonly salienceHalfLifeMs: number;
  readonly consolidationWindowMs: number;
}

/**
 * Retención conservadora por defecto. Son límites de privacidad, no una
 * decisión económica: se revisan con el registro de parámetros antes de
 * producción y se documentan en AI_ARCHITECTURE §4.3.
 */
export const NPC_EPISODIC_POLICY_V1: EpisodicPolicy = Object.freeze({
  // 14 días para lo público, 7 para lo privado y 3 para lo sensible.
  retentionMs: Object.freeze({
    public: 14 * 24 * 3_600_000,
    private: 7 * 24 * 3_600_000,
    sensitive: 3 * 24 * 3_600_000,
  }),
  maxEpisodes: 64,
  salienceHalfLifeMs: 5 * 24 * 3_600_000,
  consolidationWindowMs: 6 * 3_600_000,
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

export function effectiveEpisodeSalience(
  episode: EpisodicMemory,
  nowMs: number,
  policy: EpisodicPolicy = NPC_EPISODIC_POLICY_V1,
): number {
  const age = Math.max(0, nowMs - episode.occurredAtMs);
  return round(clamp(episode.salience, 0, 1) * Math.pow(0.5, age / policy.salienceHalfLifeMs));
}

/**
 * Consolida la memoria: fusiona episodios equivalentes cercanos, aplica
 * decadencia, elimina lo vencido y recorta al máximo. Es pura y determinista.
 */
export function consolidateEpisodes(
  episodes: readonly EpisodicMemory[],
  nowMs: number,
  policy: EpisodicPolicy = NPC_EPISODIC_POLICY_V1,
): EpisodicMemory[] {
  if (!Number.isInteger(policy.maxEpisodes) || policy.maxEpisodes < 1) {
    throw new Error('maxEpisodes debe ser un entero >= 1');
  }
  const kept: EpisodicMemory[] = [];
  const seen = new Map<string, number>();
  for (const episode of episodes) {
    const retention = policy.retentionMs[episode.privacy];
    if (nowMs - episode.occurredAtMs > retention) continue;
    if (!Number.isFinite(episode.occurredAtMs) || episode.occurredAtMs > nowMs) continue;
    const day = dayKey(episode.occurredAtMs);
    const key = `${episode.kind}|${episode.subjectId}|${day}|${episode.outcome}`;
    const existingIndex = seen.get(key);
    if (existingIndex !== undefined) {
      const existing = kept[existingIndex];
      if (existing !== undefined) {
        const closer =
          Math.abs(existing.occurredAtMs - episode.occurredAtMs) <= policy.consolidationWindowMs;
        if (closer) {
          kept[existingIndex] = {
            ...existing,
            occurredAtMs: Math.max(existing.occurredAtMs, episode.occurredAtMs),
            salience: round(Math.min(1, Math.max(existing.salience, episode.salience) + 0.05)),
            participants: [...new Set([...existing.participants, ...episode.participants])].sort(
              (left, right) => (left < right ? -1 : left > right ? 1 : 0),
            ),
          };
          continue;
        }
      }
    }
    seen.set(key, kept.length);
    kept.push({
      ...episode,
      salience: effectiveEpisodeSalience(episode, nowMs, policy),
      participants: [...new Set(episode.participants)].sort((left, right) =>
        left < right ? -1 : left > right ? 1 : 0,
      ),
    });
  }
  kept.sort(
    (left, right) =>
      right.occurredAtMs - left.occurredAtMs || left.episodeId.localeCompare(right.episodeId),
  );
  return kept.slice(0, policy.maxEpisodes);
}

export interface RecallQuery {
  readonly subjectId?: string;
  readonly kinds?: readonly EpisodeKind[];
  readonly minSalience?: number;
  /** Si se indica, los episodios privados de otros se omiten. */
  readonly viewerId?: string;
}

export interface RecallResult {
  readonly episodes: readonly EpisodicMemory[];
  /** Episodios existentes que no se pueden revelar a este observador. */
  readonly withheld: number;
}

function canReveal(episode: EpisodicMemory, viewerId: string | undefined): boolean {
  if (viewerId === undefined || viewerId === episode.npcId) return true;
  if (episode.privacy === 'public') return true;
  if (episode.privacy === 'sensitive') return false;
  return episode.participants.includes(viewerId);
}

/** Recupera episodios relevantes sin filtrar datos privados de terceros. */
export function recallEpisodes(
  episodes: readonly EpisodicMemory[],
  query: RecallQuery,
  nowMs: number,
  policy: EpisodicPolicy = NPC_EPISODIC_POLICY_V1,
): RecallResult {
  const minSalience = query.minSalience ?? 0.05;
  let withheld = 0;
  const selected: { episode: EpisodicMemory; salience: number }[] = [];
  for (const episode of episodes) {
    const retention = policy.retentionMs[episode.privacy];
    if (nowMs - episode.occurredAtMs > retention) continue;
    if (query.subjectId !== undefined && episode.subjectId !== query.subjectId) continue;
    if (query.kinds !== undefined && !query.kinds.includes(episode.kind)) continue;
    const salience = effectiveEpisodeSalience(episode, nowMs, policy);
    if (salience < minSalience) continue;
    if (!canReveal(episode, query.viewerId)) {
      withheld += 1;
      continue;
    }
    selected.push({ episode, salience });
  }
  selected.sort(
    (left, right) =>
      right.salience - left.salience ||
      right.episode.occurredAtMs - left.episode.occurredAtMs ||
      left.episode.episodeId.localeCompare(right.episode.episodeId),
  );
  return { episodes: selected.map((item) => item.episode), withheld };
}
