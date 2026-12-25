export type NarrativeCondition =
  | { readonly kind: 'flag'; readonly flag: string; readonly value: boolean }
  | {
      readonly kind: 'counter';
      readonly counter: string;
      readonly min?: number;
      readonly max?: number;
    }
  | { readonly kind: 'tension_max'; readonly value: number }
  | { readonly kind: 'tension_min'; readonly value: number }
  | { readonly kind: 'recent_storylet'; readonly storyletId: string; readonly turns: number }
  | { readonly kind: 'not_recent_storylet'; readonly storyletId: string; readonly turns: number }
  | { readonly kind: 'arc_stage'; readonly arcId: string; readonly stage: number }
  | { readonly kind: 'place'; readonly placeId: string }
  | { readonly kind: 'actor'; readonly actorId: string };

export interface NarrativeEffect {
  readonly counter?: { readonly key: string; readonly delta: number };
  readonly flag?: { readonly key: string; readonly value: boolean };
  readonly tensionDelta?: number;
}

export interface Storylet {
  readonly storyletId: string;
  readonly title: string;
  /** Texto escrito y saneado; la narrativa no genera prosa. */
  readonly summary: string;
  readonly tags: readonly string[];
  readonly weight: number;
  readonly conditions: readonly NarrativeCondition[];
  readonly cooldownTurns: number;
  readonly tensionBand: readonly [number, number];
  readonly effects: readonly NarrativeEffect[];
  readonly arc?: { readonly arcId: string; readonly stage: number };
}

export interface NarrativeState {
  readonly worldId: string;
  readonly turn: number;
  readonly nowMs: number;
  /** 0–1. */
  readonly tension: number;
  readonly counters: Readonly<Record<string, number>>;
  readonly flags: Readonly<Record<string, boolean>>;
  readonly recentStoryletIds: readonly string[];
  readonly arcs: Readonly<Record<string, number>>;
  readonly lastStoryletId: string | null;
}

export interface NarrativeContext {
  readonly placeId: string;
  readonly actorIds: readonly string[];
  readonly tags: readonly string[];
}

export interface NarrativePolicy {
  readonly version: string;
  readonly recentWindow: number;
  readonly noveltyPenalty: number;
  readonly arcBonus: number;
  readonly tagBonus: number;
  readonly placeBonus: number;
  readonly actorBonus: number;
  readonly tensionFitBonus: number;
  readonly selectionWindow: number;
  readonly maxTensionDelta: number;
  readonly tensionDecayPerTurn: number;
}

export interface RankedStorylet {
  readonly storyletId: string;
  readonly score: number;
  readonly reasons: readonly string[];
}

export interface NarrativeSelection {
  readonly storylet: Storylet | null;
  readonly ranked: readonly RankedStorylet[];
  readonly reason: string;
  readonly nextState: NarrativeState;
  readonly policyVersion: string;
  readonly contentVersion: string;
}
