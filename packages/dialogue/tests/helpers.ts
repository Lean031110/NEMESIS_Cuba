import { emptyMemory, profileForNpc, type DialogueContext } from '../src/index.js';

const BASE_NOW = Date.UTC(2026, 11, 25, 15, 0, 0);

export interface ContextOverrides {
  readonly npcId?: string;
  readonly nowMs?: number;
  readonly localHour?: number;
  readonly localWeekday?: number;
  readonly onShift?: boolean;
  readonly activity?: DialogueContext['npc']['activity'];
  readonly activityLabel?: string;
  readonly scheduleLabel?: string;
  readonly knowsPlayer?: boolean;
  readonly displayName?: string | null;
  readonly firstMeeting?: boolean;
  readonly isReturning?: boolean;
  readonly familiarity?: number;
  readonly trust?: number;
  readonly affinity?: number;
  readonly conflict?: number;
  readonly meetings?: number;
  readonly stock?: DialogueContext['economy']['stock'];
  readonly recentDelivery?: boolean;
  readonly prices?: DialogueContext['economy']['prices'];
  readonly shortages?: readonly string[];
  readonly events?: DialogueContext['events'];
  readonly work?: DialogueContext['work'];
  readonly weather?: DialogueContext['weather'];
  readonly help?: DialogueContext['help'];
  readonly placeName?: string;
  readonly traits?: DialogueContext['npc']['traits'];
}

export function makeContext(overrides: ContextOverrides = {}): DialogueContext {
  const npcId = overrides.npcId ?? 'npc-marta-bodega';
  const profile = profileForNpc(npcId);
  const nowMs = overrides.nowMs ?? BASE_NOW;
  return {
    worldId: 'cuba',
    conversationId: `conv-${npcId}`,
    npcId,
    playerId: 'player-ana',
    nowMs,
    localHour: overrides.localHour ?? 10,
    localWeekday: overrides.localWeekday ?? 3,
    npc: {
      npcId,
      displayName: profile === null ? 'Vecino' : npcId,
      traits: overrides.traits ?? profile?.traits ?? ['campechana'],
      placeId: 'bodega-la-esquina',
      placeName: overrides.placeName ?? 'Bodega La Esquina',
      activity: overrides.activity ?? 'working',
      activityLabel: overrides.activityLabel ?? 'Atendiendo la bodega',
      onShift: overrides.onShift ?? true,
      scheduleLabel: overrides.scheduleLabel ?? 'de 7:00 a 19:00',
      knowsPlayer: overrides.knowsPlayer ?? false,
    },
    player: {
      displayName: overrides.displayName === undefined ? 'Ana' : overrides.displayName,
      isReturning: overrides.isReturning ?? false,
      firstMeeting: overrides.firstMeeting ?? true,
      relationship: {
        familiarity: overrides.familiarity ?? 0,
        trust: overrides.trust ?? 0,
        affinity: overrides.affinity ?? 0,
        conflict: overrides.conflict ?? 0,
        meetings: overrides.meetings ?? 0,
      },
    },
    place: {
      placeId: 'bodega-la-esquina',
      name: overrides.placeName ?? 'Bodega La Esquina',
      kind: 'bodega',
      services: ['compra de productos'],
    },
    economy: {
      stock: overrides.stock ?? 'unknown',
      recentDelivery: overrides.recentDelivery ?? false,
      prices: overrides.prices ?? [],
      shortages: overrides.shortages ?? [],
    },
    events: overrides.events ?? [],
    work: overrides.work ?? null,
    weather: overrides.weather ?? null,
    help: overrides.help ?? null,
    memory: emptyMemory(nowMs),
  };
}

export function repeatedContext(base: DialogueContext, times: number): DialogueContext[] {
  const contexts: DialogueContext[] = [];
  let memory = base.memory;
  for (let index = 0; index < times; index += 1) {
    contexts.push({ ...base, memory });
    memory = { ...memory, turnIndex: memory.turnIndex + 1 };
  }
  return contexts;
}

export { BASE_NOW };
