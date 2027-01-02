/**
 * Memoria de conversación acotada y serializable.
 *
 * Guarda IDs, banderas y una ventana corta de continuidad. No almacena la
 * transcripción ni texto libre del jugador.
 */
import type { DialogueMemoryState, DialogueOptionView, DialogueTurnSource } from './types.js';

export const MEMORY_WINDOW = 8;
const MAX_FLAGS = 24;
const MAX_COUNT = 99;
const MAX_OPTIONS = 6;

export function emptyMemory(nowMs: number): DialogueMemoryState {
  return {
    turnIndex: 0,
    recentIntentIds: [],
    recentNodeIds: [],
    recentVariantIds: [],
    visitedIntentCounts: {},
    flags: {},
    openTopicId: null,
    startedAtMs: nowMs,
    lastTurnAtMs: null,
    lastOptions: [],
  };
}

function pushBounded(list: readonly string[], value: string | null): string[] {
  if (value === null) return [...list];
  return [value, ...list.filter((item) => item !== value)].slice(0, MEMORY_WINDOW);
}

function capFlags(
  flags: Readonly<Record<string, string | number | boolean>>,
): Record<string, string | number | boolean> {
  const entries = Object.entries(flags);
  if (entries.length <= MAX_FLAGS) return { ...flags };
  entries.sort((left, right) => {
    const leftValue = typeof left[1] === 'number' ? (left[1] as number) : 0;
    const rightValue = typeof right[1] === 'number' ? (right[1] as number) : 0;
    return leftValue - rightValue || left[0].localeCompare(right[0]);
  });
  return Object.fromEntries(entries.slice(entries.length - MAX_FLAGS));
}

export interface MemoryUpdate {
  readonly intentId: string | null;
  readonly nodeId: string | null;
  readonly variantId: string | null;
  readonly topic: string | null;
  readonly flags: readonly string[];
  readonly options: readonly DialogueOptionView[];
  readonly source: DialogueTurnSource;
  readonly nowMs: number;
}

export function updateMemory(
  memory: DialogueMemoryState,
  update: MemoryUpdate,
): DialogueMemoryState {
  const turnIndex = memory.turnIndex + 1;
  const counts = { ...memory.visitedIntentCounts };
  if (update.intentId !== null) {
    counts[update.intentId] = Math.min(MAX_COUNT, (counts[update.intentId] ?? 0) + 1);
  }
  const flags: Record<string, string | number | boolean> = { ...memory.flags };
  for (const flag of update.flags) flags[flag] = turnIndex;
  return {
    turnIndex,
    recentIntentIds: pushBounded(memory.recentIntentIds, update.intentId),
    recentNodeIds: pushBounded(memory.recentNodeIds, update.nodeId),
    recentVariantIds: pushBounded(memory.recentVariantIds, update.variantId),
    visitedIntentCounts: counts,
    flags: capFlags(flags),
    openTopicId: update.topic ?? memory.openTopicId,
    startedAtMs: memory.startedAtMs,
    lastTurnAtMs: update.nowMs,
    lastOptions: update.options.slice(0, MAX_OPTIONS),
  };
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

/**
 * Decodifica una memoria persistida sin confiar en la base. Un estado corrupto
 * degrada a memoria vacía: nunca rompe la conversación ni el servidor.
 */
export function decodeMemoryState(value: unknown, nowMs: number): DialogueMemoryState {
  if (typeof value !== 'object' || value === null) return emptyMemory(nowMs);
  const record = value as Record<string, unknown>;
  const turnIndex = Number.isInteger(record['turnIndex']) ? Number(record['turnIndex']) : 0;
  const openTopicId = typeof record['openTopicId'] === 'string' ? record['openTopicId'] : null;
  const lastTurnAtMs = typeof record['lastTurnAtMs'] === 'number' ? record['lastTurnAtMs'] : null;
  const startedAtMs =
    typeof record['startedAtMs'] === 'number' && record['startedAtMs'] >= 0
      ? record['startedAtMs']
      : nowMs;
  const counts: Record<string, number> = {};
  if (typeof record['visitedIntentCounts'] === 'object' && record['visitedIntentCounts'] !== null) {
    for (const [key, count] of Object.entries(
      record['visitedIntentCounts'] as Record<string, unknown>,
    )) {
      if (Number.isInteger(count) && (count as number) >= 0) {
        counts[key] = Math.min(MAX_COUNT, count as number);
      }
    }
  }
  const flags: Record<string, string | number | boolean> = {};
  if (typeof record['flags'] === 'object' && record['flags'] !== null) {
    for (const [key, flag] of Object.entries(record['flags'] as Record<string, unknown>)) {
      if (typeof flag === 'string' || typeof flag === 'number' || typeof flag === 'boolean') {
        flags[key] = flag;
      }
    }
  }
  const options: DialogueOptionView[] = [];
  if (Array.isArray(record['lastOptions'])) {
    for (const option of record['lastOptions']) {
      if (typeof option !== 'object' || option === null) continue;
      const item = option as Record<string, unknown>;
      if (typeof item['id'] !== 'string' || typeof item['label'] !== 'string') continue;
      options.push({
        id: item['id'],
        label: item['label'],
        intentId: typeof item['intentId'] === 'string' ? item['intentId'] : null,
        nodeId: typeof item['nodeId'] === 'string' ? item['nodeId'] : null,
        command:
          typeof item['command'] === 'object' && item['command'] !== null
            ? (item['command'] as DialogueOptionView['command'])
            : null,
      });
    }
  }
  return {
    turnIndex: Math.max(0, Math.min(1_000_000, turnIndex)),
    recentIntentIds: isStringArray(record['recentIntentIds'])
      ? record['recentIntentIds'].slice(0, MEMORY_WINDOW)
      : [],
    recentNodeIds: isStringArray(record['recentNodeIds'])
      ? record['recentNodeIds'].slice(0, MEMORY_WINDOW)
      : [],
    recentVariantIds: isStringArray(record['recentVariantIds'])
      ? record['recentVariantIds'].slice(0, MEMORY_WINDOW)
      : [],
    visitedIntentCounts: counts,
    flags: capFlags(flags),
    openTopicId,
    startedAtMs,
    lastTurnAtMs,
    lastOptions: options.slice(0, MAX_OPTIONS),
  };
}
