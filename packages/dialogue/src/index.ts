/**
 * @nemesis/dialogue — conversaciones NPC escritas y contextuales (AI-001).
 *
 * Dominio puro y headless: sin LLM, sin red, sin base de datos y sin ejecutar
 * acciones. La API construye el contexto autoritativo y persiste solo IDs y
 * banderas de la memoria acotada.
 */
import { buildCatalog, type CompiledCatalog } from './catalog.js';
import { DialogueEngine } from './engine.js';
import { ALL_NEIGHBORHOOD_PACKS, HELP_PACKS, packsForNpc } from './packs/index.js';
import type { DialoguePack } from './types.js';

const npcEngines = new Map<string, DialogueEngine>();
let neighborhoodEngine: DialogueEngine | null = null;
let helpEngine: DialogueEngine | null = null;

/** Motor con el paquete común y el del NPC. Se compila una vez por proceso. */
export function getNpcDialogueEngine(npcId: string): DialogueEngine | null {
  const cached = npcEngines.get(npcId);
  if (cached !== undefined) return cached;
  const packs = packsForNpc(npcId);
  if (packs === null) return null;
  const engine = DialogueEngine.fromPacks(packs);
  npcEngines.set(npcId, engine);
  return engine;
}

/** Motor de auditoría con todo el contenido del barrio (no usar para responder). */
export function getNeighborhoodAuditEngine(): DialogueEngine {
  if (neighborhoodEngine === null) {
    neighborhoodEngine = new DialogueEngine(buildCatalog(ALL_NEIGHBORHOOD_PACKS));
  }
  return neighborhoodEngine;
}

export function getHelpDialogueEngine(): DialogueEngine {
  if (helpEngine === null) {
    helpEngine = DialogueEngine.fromPacks(HELP_PACKS);
  }
  return helpEngine;
}

export function catalogForPacks(packs: readonly DialoguePack[]): CompiledCatalog {
  return buildCatalog(packs);
}

export {
  DialogueEngine,
  findStoredOption,
  formatPriceSummary,
  resolveVariantText,
} from './engine.js';
export { buildCatalog } from './catalog.js';
export type { CompiledCatalog } from './catalog.js';
export {
  buildIntentIndex,
  detectIntents,
  INTENT_THRESHOLD,
  AMBIGUITY_MARGIN,
} from './intent-index.js';
export type { DetectOptions, IntentIndex } from './intent-index.js';
export { allConditionsPass, evaluateCondition, DialogueConditionError } from './conditions.js';
export {
  boundedLevenshtein,
  contentTokens,
  normalizeText,
  sanitizeOutgoingText,
  stripDiacritics,
  tokenize,
  MAX_INPUT_CHARS,
} from './normalize.js';
export { decodeMemoryState, emptyMemory, MEMORY_WINDOW, updateMemory } from './memory.js';
export type { MemoryUpdate } from './memory.js';
export { assertValidPack, validatePack, PLACEHOLDERS } from './validate.js';
export {
  ALL_NEIGHBORHOOD_PACKS,
  CORE_ES,
  ERNESTO_ESCUELA,
  HELP_ARTICLES,
  HELP_ES,
  HELP_PACKS,
  helpArticlesFor,
  LUCIA_ESCUELA,
  MARTA_BODEGA,
  NEIGHBORHOOD_NPC_PROFILES,
  NENA_PARQUE,
  PABLO_MUSICO,
  packsForNpc,
  profileForNpc,
  YOLANDA_CONSULTORIO,
} from './packs/index.js';
export type { NpcDialogueProfile } from './packs/index.js';
export type * from './types.js';
