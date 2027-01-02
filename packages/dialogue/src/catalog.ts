/**
 * Catálogo compilado: paquetes escritos fusionados, validados e indexados.
 *
 * La compilación ocurre una vez por proceso. El motor nunca lee archivos ni la
 * red en tiempo de conversación.
 */
import { sha256Hex } from '@nemesis/runtime';
import { buildIntentIndex, type IntentIndex } from './intent-index.js';
import { assertValidPack } from './validate.js';
import type {
  DialogueFallbackNode,
  DialogueIntentDefinition,
  DialogueNode,
  DialoguePack,
} from './types.js';

export interface CompiledCatalog {
  readonly packs: readonly DialoguePack[];
  readonly intentIndex: IntentIndex;
  readonly intents: ReadonlyMap<string, DialogueIntentDefinition>;
  readonly nodes: ReadonlyMap<string, DialogueNode>;
  readonly nodesByIntent: ReadonlyMap<string, readonly DialogueNode[]>;
  readonly fallback: DialogueFallbackNode;
  readonly contentVersion: string;
}

function mergeIntent(
  target: Map<string, DialogueIntentDefinition>,
  intent: DialogueIntentDefinition,
  issues: string[],
): void {
  const existing = target.get(intent.id);
  if (existing === undefined) {
    target.set(intent.id, { ...intent });
    return;
  }
  if (existing.topic !== intent.topic || existing.label !== intent.label) {
    issues.push(`intención ${intent.id}: definición incompatible entre paquetes`);
    return;
  }
  target.set(intent.id, {
    ...existing,
    patterns: [...new Set([...existing.patterns, ...intent.patterns])],
    keywords: [...new Set([...(existing.keywords ?? []), ...(intent.keywords ?? [])])],
    negativePatterns: [
      ...new Set([...(existing.negativePatterns ?? []), ...(intent.negativePatterns ?? [])]),
    ],
    requires: [...(existing.requires ?? []), ...(intent.requires ?? [])],
  });
}

export function buildCatalog(packs: readonly DialoguePack[]): CompiledCatalog {
  if (packs.length === 0) throw new Error('el catálogo necesita al menos un paquete');
  const issues: string[] = [];
  const intents = new Map<string, DialogueIntentDefinition>();
  const nodes = new Map<string, DialogueNode>();
  const nodesByIntent = new Map<string, DialogueNode[]>();
  const variantIds = new Set<string>();
  const packIds = new Set<string>();
  let fallback: DialogueFallbackNode | null = null;

  for (const pack of packs) {
    assertValidPack(pack);
    if (packIds.has(pack.packId)) issues.push(`packId repetido: ${pack.packId}`);
    packIds.add(pack.packId);

    for (const intent of pack.intents) mergeIntent(intents, intent, issues);
    for (const node of pack.nodes) {
      if (nodes.has(node.id)) issues.push(`nodo repetido entre paquetes: ${node.id}`);
      nodes.set(node.id, node);
      const list = nodesByIntent.get(node.intentId);
      if (list === undefined) nodesByIntent.set(node.intentId, [node]);
      else list.push(node);
      for (const variant of node.variants) {
        if (variantIds.has(variant.id)) {
          issues.push(`variante repetida entre paquetes: ${variant.id}`);
        }
        variantIds.add(variant.id);
      }
    }
    if (fallback === null) fallback = pack.fallback;
  }

  for (const node of nodes.values()) {
    if (!intents.has(node.intentId)) {
      issues.push(`nodo ${node.id}: intención inexistente ${node.intentId}`);
    }
  }
  for (const node of nodes.values()) {
    for (const variant of node.variants) {
      for (const option of variant.options ?? []) {
        if (option.nodeId !== undefined && !nodes.has(option.nodeId)) {
          issues.push(`variante ${variant.id}: opción a nodo inexistente ${option.nodeId}`);
        }
        if (option.intentId !== undefined && !intents.has(option.intentId)) {
          issues.push(`variante ${variant.id}: opción a intención inexistente ${option.intentId}`);
        }
      }
    }
  }
  if (fallback !== null) {
    for (const option of fallback.options ?? []) {
      if (option.nodeId !== undefined && !nodes.has(option.nodeId)) {
        issues.push(`fallback ${fallback.id}: opción a nodo inexistente ${option.nodeId}`);
      }
      if (option.intentId !== undefined && !intents.has(option.intentId)) {
        issues.push(`fallback ${fallback.id}: opción a intención inexistente ${option.intentId}`);
      }
    }
  }
  if (fallback === null) issues.push('el catálogo necesita un fallback');

  for (const intentId of nodesByIntent.keys()) {
    if (!intents.has(intentId)) issues.push(`intención sin definición: ${intentId}`);
  }

  if (issues.length > 0) {
    throw new Error(`catálogo de diálogo inválido:\n${issues.join('\n')}`);
  }

  const intentList = [...intents.values()];
  const contentVersion = sha256Hex(
    packs
      .map((pack) => `${pack.packId}@${pack.version}`)
      .sort((left, right) => (left < right ? -1 : left > right ? 1 : 0))
      .join('|'),
  ).slice(0, 16);

  return {
    packs: [...packs],
    intentIndex: buildIntentIndex(intentList),
    intents,
    nodes,
    nodesByIntent,
    fallback: fallback as DialogueFallbackNode,
    contentVersion,
  };
}
