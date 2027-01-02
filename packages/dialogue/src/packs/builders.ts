/**
 * Constructores tipados para el catálogo escrito. No ejecutan nada: solo
 * reducen repetición al declarar intenciones, nodos, variantes y condiciones.
 */
import type {
  DialogueCondition,
  DialogueIntentDefinition,
  DialogueNode,
  DialogueOptionAuthor,
  DialogueVariant,
  DialogueVariantBindings,
  NpcActivityKind,
  NpcPersonalityTrait,
  RelationshipField,
  StockSignal,
} from '../types.js';

export const onShift = (): DialogueCondition => ({ kind: 'npc_on_shift' });
export const offShift = (): DialogueCondition => ({ kind: 'npc_off_shift' });
export const atPlace = (placeId: string): DialogueCondition => ({
  kind: 'npc_at_place',
  placeId,
});
export const trait = (value: NpcPersonalityTrait): DialogueCondition => ({
  kind: 'npc_trait',
  trait: value,
});
export const activity = (...activities: NpcActivityKind[]): DialogueCondition => ({
  kind: 'npc_activity',
  activities,
});
export const hour = (from: number, to: number): DialogueCondition => ({
  kind: 'hour_between',
  from,
  to,
});
export const rel = (
  field: RelationshipField,
  bounds: { readonly min?: number; readonly max?: number } = {},
): DialogueCondition => ({
  kind: 'relationship',
  field,
  ...(bounds.min === undefined ? {} : { min: bounds.min }),
  ...(bounds.max === undefined ? {} : { max: bounds.max }),
});
export const firstMeeting = (): DialogueCondition => ({ kind: 'first_meeting' });
export const returningPlayer = (): DialogueCondition => ({ kind: 'returning_player' });
export const knownPlayer = (): DialogueCondition => ({ kind: 'known_player' });
export const stock = (...states: StockSignal[]): DialogueCondition => ({
  kind: 'stock',
  states,
});
export const recentDelivery = (): DialogueCondition => ({ kind: 'recent_delivery' });
export const noRecentDelivery = (): DialogueCondition => ({ kind: 'no_recent_delivery' });
export const hasPrices = (): DialogueCondition => ({ kind: 'has_prices' });
export const hasShortage = (): DialogueCondition => ({ kind: 'has_shortage' });
export const vacancies = (min: number): DialogueCondition => ({
  kind: 'work_vacancies',
  min,
});
export const knownEvent = (topic: string): DialogueCondition => ({
  kind: 'known_event',
  topic,
});
export const recentIntent = (intentId: string, withinTurns = 3): DialogueCondition => ({
  kind: 'recent_intent',
  intentId,
  withinTurns,
});
export const notRecentIntent = (intentId: string, withinTurns = 3): DialogueCondition => ({
  kind: 'not_recent_intent',
  intentId,
  withinTurns,
});
export const remembered = (flag: string): DialogueCondition => ({ kind: 'remembered', flag });
export const notRemembered = (flag: string): DialogueCondition => ({
  kind: 'not_remembered',
  flag,
});
export const openTopic = (topic: string): DialogueCondition => ({ kind: 'open_topic', topic });
export const weatherIs = (...conditions: string[]): DialogueCondition => ({
  kind: 'weather',
  conditions,
});

export interface VariantOptions {
  readonly when?: readonly DialogueCondition[];
  readonly priority?: number;
  readonly options?: readonly DialogueOptionAuthor[];
  readonly flags?: readonly string[];
  readonly bindings?: DialogueVariantBindings;
}

export function v(id: string, text: string, options: VariantOptions = {}): DialogueVariant {
  return {
    id,
    text,
    ...(options.when === undefined ? {} : { when: options.when }),
    ...(options.priority === undefined ? {} : { priority: options.priority }),
    ...(options.options === undefined ? {} : { options: options.options }),
    ...(options.flags === undefined ? {} : { flags: options.flags }),
    ...(options.bindings === undefined ? {} : { bindings: options.bindings }),
  };
}

export interface NodeOptions {
  readonly when?: readonly DialogueCondition[];
  readonly fallbackText?: string;
  readonly cooldownTurns?: number;
}

export function n(
  id: string,
  intentId: string,
  topic: string,
  variants: readonly DialogueVariant[],
  options: NodeOptions = {},
): DialogueNode {
  return {
    id,
    intentId,
    topic,
    variants,
    ...(options.when === undefined ? {} : { when: options.when }),
    ...(options.fallbackText === undefined ? {} : { fallbackText: options.fallbackText }),
    ...(options.cooldownTurns === undefined ? {} : { cooldownTurns: options.cooldownTurns }),
  };
}

export interface IntentOptions {
  readonly keywords?: readonly string[];
  readonly negativePatterns?: readonly string[];
  readonly requires?: readonly DialogueCondition[];
  readonly priority?: number;
}

export function intent(
  id: string,
  label: string,
  topic: string,
  patterns: readonly string[],
  options: IntentOptions = {},
): DialogueIntentDefinition {
  return {
    id,
    label,
    topic,
    patterns,
    ...(options.keywords === undefined ? {} : { keywords: options.keywords }),
    ...(options.negativePatterns === undefined
      ? {}
      : { negativePatterns: options.negativePatterns }),
    ...(options.requires === undefined ? {} : { requires: options.requires }),
    ...(options.priority === undefined ? {} : { priority: options.priority }),
  };
}

export function openApp(id: string, label: string, app: string): DialogueOptionAuthor {
  return { id, label, command: { name: 'place.open_app', params: { app } } };
}

export function optionToIntent(id: string, label: string, intentId: string): DialogueOptionAuthor {
  return { id, label, intentId };
}

export function optionToNode(id: string, label: string, nodeId: string): DialogueOptionAuthor {
  return { id, label, nodeId };
}
