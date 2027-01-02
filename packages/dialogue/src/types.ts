/**
 * Contratos del diálogo NPC escrito y contextual (AI-001).
 *
 * El motor no genera texto: elige una variante escrita y versionada. Toda la
 * información factual llega en un contexto explícito construido por el
 * servidor; ninguna condición puede afirmar un dato ausente.
 */

export type DialogueLocale = 'es-CU';

export type NpcPersonalityTrait =
  | 'formal'
  | 'campechana'
  | 'reservada'
  | 'habladora'
  | 'practica'
  | 'cuidadosa'
  | 'juguetona'
  | 'seria'
  | 'musical'
  | 'estudiosa'
  | 'servicial';

export type NpcActivityKind =
  | 'idle'
  | 'waking'
  | 'preparing'
  | 'commuting'
  | 'working'
  | 'eating'
  | 'visiting'
  | 'socializing'
  | 'returning'
  | 'resting';

export type StockSignal = 'unknown' | 'empty' | 'scarce' | 'available' | 'abundant';

export type RelationshipField = 'familiarity' | 'trust' | 'affinity' | 'conflict' | 'meetings';

export type DialogueCommandName =
  'place.open_app' | 'mission.open' | 'social.open_profile' | 'dialogue.topic';

export interface DialogueCommand {
  readonly name: DialogueCommandName;
  readonly params?: Readonly<Record<string, string | number | boolean>>;
}

export interface DialogueOptionAuthor {
  readonly id: string;
  readonly label: string;
  readonly intentId?: string;
  readonly nodeId?: string;
  readonly command?: DialogueCommand;
}

export interface DialogueOptionView {
  readonly id: string;
  readonly label: string;
  readonly intentId: string | null;
  readonly nodeId: string | null;
  readonly command: DialogueCommand | null;
}

export interface DialoguePrice {
  readonly productId: string;
  readonly displayName: string;
  readonly priceMinor: number;
}

export interface DialogueNpcContext {
  readonly npcId: string;
  readonly displayName: string;
  readonly traits: readonly NpcPersonalityTrait[];
  readonly placeId: string;
  readonly placeName: string;
  readonly activity: NpcActivityKind;
  readonly activityLabel: string;
  readonly onShift: boolean;
  readonly scheduleLabel: string;
  readonly knowsPlayer: boolean;
}

export interface DialogueRelationshipSignal {
  /** 0–100. */
  readonly familiarity: number;
  readonly trust: number;
  readonly affinity: number;
  readonly conflict: number;
  readonly meetings: number;
}

export interface DialoguePlayerContext {
  readonly displayName: string | null;
  readonly isReturning: boolean;
  readonly firstMeeting: boolean;
  readonly relationship: DialogueRelationshipSignal;
}

export interface DialoguePlaceContext {
  readonly placeId: string;
  readonly name: string;
  readonly kind: string;
  readonly services: readonly string[];
}

export interface DialogueEconomyContext {
  readonly stock: StockSignal;
  /** Una fila de producto se actualizó dentro de la ventana de reposición. */
  readonly recentDelivery: boolean;
  readonly prices: readonly DialoguePrice[];
  readonly shortages: readonly string[];
}

export interface DialogueEventContext {
  readonly eventId: string;
  readonly topic: string;
  readonly summary: string;
  readonly knownByNpc: boolean;
}

export interface DialogueWorkContext {
  readonly vacancies: number;
  readonly professions: readonly string[];
  readonly wageMinor: number | null;
}

export interface DialogueWeatherContext {
  readonly condition: string;
  readonly summary: string;
  readonly isDaylight: boolean;
}

export interface DialogueHelpArticle {
  readonly articleId: string;
  readonly title: string;
  readonly route: string;
}

export interface DialogueHelpContext {
  readonly app: string | null;
  readonly screen: string | null;
  readonly articles: readonly DialogueHelpArticle[];
}

/** Memoria conversacional acotada. Se persiste como IDs y banderas, nunca como transcripción. */
export interface DialogueMemoryState {
  readonly turnIndex: number;
  readonly recentIntentIds: readonly string[];
  readonly recentNodeIds: readonly string[];
  readonly recentVariantIds: readonly string[];
  readonly visitedIntentCounts: Readonly<Record<string, number>>;
  readonly flags: Readonly<Record<string, string | number | boolean>>;
  readonly openTopicId: string | null;
  readonly startedAtMs: number;
  readonly lastTurnAtMs: number | null;
  readonly lastOptions: readonly DialogueOptionView[];
}

export interface DialogueContext {
  readonly worldId: string;
  readonly conversationId: string;
  readonly npcId: string;
  readonly playerId: string;
  readonly nowMs: number;
  /** Hora local de America/Havana, calculada por el servidor. */
  readonly localHour: number;
  readonly localWeekday: number;
  readonly npc: DialogueNpcContext;
  readonly player: DialoguePlayerContext;
  readonly place: DialoguePlaceContext | null;
  readonly economy: DialogueEconomyContext;
  readonly events: readonly DialogueEventContext[];
  readonly work: DialogueWorkContext | null;
  readonly weather: DialogueWeatherContext | null;
  readonly help: DialogueHelpContext | null;
  readonly memory: DialogueMemoryState;
}

export type DialogueCondition =
  | { readonly kind: 'npc_on_shift' }
  | { readonly kind: 'npc_off_shift' }
  | { readonly kind: 'npc_at_place'; readonly placeId: string }
  | { readonly kind: 'npc_trait'; readonly trait: NpcPersonalityTrait }
  | { readonly kind: 'npc_activity'; readonly activities: readonly NpcActivityKind[] }
  | { readonly kind: 'hour_between'; readonly from: number; readonly to: number }
  | {
      readonly kind: 'relationship';
      readonly field: RelationshipField;
      readonly min?: number;
      readonly max?: number;
    }
  | { readonly kind: 'first_meeting' }
  | { readonly kind: 'returning_player' }
  | { readonly kind: 'known_player' }
  | { readonly kind: 'stock'; readonly states: readonly StockSignal[] }
  | { readonly kind: 'recent_delivery' }
  | { readonly kind: 'no_recent_delivery' }
  | { readonly kind: 'has_prices' }
  | { readonly kind: 'has_shortage' }
  | { readonly kind: 'work_vacancies'; readonly min: number }
  | { readonly kind: 'known_event'; readonly topic: string }
  | {
      readonly kind: 'recent_intent';
      readonly intentId: string;
      readonly withinTurns: number;
    }
  | {
      readonly kind: 'not_recent_intent';
      readonly intentId: string;
      readonly withinTurns: number;
    }
  | { readonly kind: 'remembered'; readonly flag: string }
  | { readonly kind: 'not_remembered'; readonly flag: string }
  | { readonly kind: 'open_topic'; readonly topic: string }
  | { readonly kind: 'weather'; readonly conditions: readonly string[] };

export interface DialogueIntentDefinition {
  readonly id: string;
  /** Etiqueta legible para aclaraciones y menús. */
  readonly label: string;
  readonly topic: string;
  readonly patterns: readonly string[];
  readonly keywords?: readonly string[];
  readonly negativePatterns?: readonly string[];
  readonly requires?: readonly DialogueCondition[];
  readonly priority?: number;
}

export interface DialogueVariantBindings {
  readonly eventTopic?: string;
  readonly helpArticleId?: string;
}

export interface DialogueVariant {
  readonly id: string;
  readonly text: string;
  readonly when?: readonly DialogueCondition[];
  /** 0–100. Solo ordena candidatas válidas; nunca habilita un hecho. */
  readonly priority?: number;
  readonly options?: readonly DialogueOptionAuthor[];
  readonly flags?: readonly string[];
  readonly bindings?: DialogueVariantBindings;
}

export interface DialogueNode {
  readonly id: string;
  readonly intentId: string;
  readonly topic: string;
  readonly when?: readonly DialogueCondition[];
  readonly variants: readonly DialogueVariant[];
  /** Texto escrito si el nodo se eligió por opción y ninguna variante es válida. */
  readonly fallbackText?: string;
  /** Turnos mínimos entre dos usos del nodo; 0 desactiva el enfriamiento. */
  readonly cooldownTurns?: number;
}

export interface DialogueFallbackNode {
  readonly id: string;
  readonly text: string;
  readonly options?: readonly DialogueOptionAuthor[];
}

export interface DialoguePack {
  readonly packId: string;
  readonly version: number;
  readonly locale: DialogueLocale;
  readonly npcId?: string;
  readonly author: string;
  readonly editor: string;
  readonly reviewStatus: 'draft' | 'reviewed';
  readonly intents: readonly DialogueIntentDefinition[];
  readonly nodes: readonly DialogueNode[];
  readonly fallback: DialogueFallbackNode;
}

export interface DialogueInput {
  readonly text?: string;
  readonly optionId?: string;
}

export interface IntentCandidate {
  readonly intentId: string;
  readonly label: string;
  readonly topic: string;
  readonly score: number;
  readonly matchedBy: 'phrase' | 'keyword' | 'fuzzy';
}

export type DialogueTurnSource = 'text' | 'option' | 'fallback' | 'clarify';

export interface ScoredVariant {
  readonly nodeId: string;
  readonly variantId: string;
  readonly score: number;
}

export interface DialogueTurnResult {
  readonly source: DialogueTurnSource;
  readonly intentId: string | null;
  readonly topic: string | null;
  readonly nodeId: string | null;
  readonly variantId: string | null;
  readonly text: string;
  readonly options: readonly DialogueOptionView[];
  readonly flags: readonly string[];
  readonly confidence: number;
  readonly consideredIntents: readonly IntentCandidate[];
  readonly consideredVariants: readonly ScoredVariant[];
  readonly explanation: string;
  readonly contentVersion: string;
  readonly memory: DialogueMemoryState;
}
