import type { DialogueCondition, DialogueContext, RelationshipField } from './types.js';

export class DialogueConditionError extends Error {
  override readonly name = 'DialogueConditionError';
}

function relationshipValue(context: DialogueContext, field: RelationshipField): number {
  const relationship = context.player.relationship;
  return relationship[field];
}

function recentIntent(context: DialogueContext, intentId: string, withinTurns: number): boolean {
  // `recentIntentIds` está ordenado de más reciente a más antiguo.
  const index = context.memory.recentIntentIds.indexOf(intentId);
  return index >= 0 && index < withinTurns;
}

/** Evalúa una condición registrada. No acepta condiciones desconocidas. */
export function evaluateCondition(condition: DialogueCondition, context: DialogueContext): boolean {
  switch (condition.kind) {
    case 'npc_on_shift':
      return context.npc.onShift;
    case 'npc_off_shift':
      return !context.npc.onShift;
    case 'npc_at_place':
      return context.npc.placeId === condition.placeId;
    case 'npc_trait':
      return context.npc.traits.includes(condition.trait);
    case 'npc_activity':
      return condition.activities.includes(context.npc.activity);
    case 'hour_between': {
      if (!Number.isInteger(condition.from) || !Number.isInteger(condition.to)) {
        throw new DialogueConditionError('hour_between exige horas enteras');
      }
      if (condition.from === condition.to) return true;
      if (condition.from < condition.to) {
        return context.localHour >= condition.from && context.localHour < condition.to;
      }
      return context.localHour >= condition.from || context.localHour < condition.to;
    }
    case 'relationship': {
      const value = relationshipValue(context, condition.field);
      if (condition.min !== undefined && value < condition.min) return false;
      if (condition.max !== undefined && value > condition.max) return false;
      return true;
    }
    case 'first_meeting':
      return context.player.firstMeeting;
    case 'returning_player':
      return context.player.isReturning;
    case 'known_player':
      return context.npc.knowsPlayer;
    case 'stock':
      return condition.states.includes(context.economy.stock);
    case 'recent_delivery':
      return context.economy.recentDelivery;
    case 'no_recent_delivery':
      return !context.economy.recentDelivery;
    case 'has_prices':
      return context.economy.prices.length > 0;
    case 'has_shortage':
      return context.economy.shortages.length > 0;
    case 'work_vacancies':
      return context.work !== null && context.work.vacancies >= condition.min;
    case 'known_event':
      return context.events.some((event) => event.topic === condition.topic && event.knownByNpc);
    case 'recent_intent':
      return recentIntent(context, condition.intentId, condition.withinTurns);
    case 'not_recent_intent':
      return !recentIntent(context, condition.intentId, condition.withinTurns);
    case 'remembered':
      return context.memory.flags[condition.flag] !== undefined;
    case 'not_remembered':
      return context.memory.flags[condition.flag] === undefined;
    case 'open_topic':
      return context.memory.openTopicId === condition.topic;
    case 'weather':
      return context.weather !== null && condition.conditions.includes(context.weather.condition);
    default: {
      const exhaustive: never = condition;
      throw new DialogueConditionError(
        `condición no soportada: ${String((exhaustive as { kind?: unknown }).kind)}`,
      );
    }
  }
}

export function allConditionsPass(
  conditions: readonly DialogueCondition[] | undefined,
  context: DialogueContext,
): boolean {
  if (conditions === undefined || conditions.length === 0) return true;
  for (const condition of conditions) {
    if (!evaluateCondition(condition, context)) return false;
  }
  return true;
}
