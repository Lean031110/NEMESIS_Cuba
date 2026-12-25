/**
 * Selector determinista de respuestas escritas.
 *
 * Orden: normalizar → detectar intención → filtrar nodos/variantes por
 * condiciones duras → puntuar contexto/personalidad/continuidad/novedad →
 * elegir con RNG reproducible en un stream propio → resolver placeholders
 * permitidos → actualizar memoria acotada.
 *
 * No hay generación de texto, red, acceso a base de datos ni ejecución de
 * acciones. Las opciones con comando son propuestas tipadas para que el
 * servicio dueño las valide.
 */
import { RngStream } from '@nemesis/runtime';
import { allConditionsPass } from './conditions.js';
import { AMBIGUITY_MARGIN, INTENT_THRESHOLD, detectIntents } from './intent-index.js';
import { updateMemory } from './memory.js';
import { sanitizeOutgoingText } from './normalize.js';
import { buildCatalog, type CompiledCatalog } from './catalog.js';
import type {
  DialogueContext,
  DialogueInput,
  DialogueIntentDefinition,
  DialogueMemoryState,
  DialogueNode,
  DialogueOptionAuthor,
  DialogueOptionView,
  DialoguePack,
  DialogueTurnResult,
  DialogueVariant,
  IntentCandidate,
  ScoredVariant,
} from './types.js';

const SELECTION_WINDOW = 10;
const CLARIFY_INTENT_ID = 'help.clarify';
const MAX_CLARIFY_OPTIONS = 3;

interface Candidate {
  readonly node: DialogueNode;
  readonly variant: DialogueVariant;
  readonly score: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round(value: number): number {
  return Math.round(value * 1_000) / 1_000;
}

function eventSummary(context: DialogueContext, topic: string | undefined): string | null {
  if (topic === undefined) return null;
  const event = context.events.find((item) => item.topic === topic && item.knownByNpc);
  return event?.summary ?? null;
}

function helpArticle(
  context: DialogueContext,
  articleId: string | undefined,
): { title: string; route: string } | null {
  if (articleId === undefined || context.help === null) return null;
  return context.help.articles.find((article) => article.articleId === articleId) ?? null;
}

/** Resuelve solo placeholders de la allowlist con datos del servidor. */
export function resolveVariantText(
  variant: DialogueVariant,
  context: DialogueContext,
): string | null {
  const referencesEvent = variant.text.includes('{{event.summary}}');
  const referencesHelp =
    variant.text.includes('{{help.article.title}}') ||
    variant.text.includes('{{help.article.route}}');
  const summary = eventSummary(context, variant.bindings?.eventTopic);
  const article = helpArticle(context, variant.bindings?.helpArticleId);
  if (referencesEvent && summary === null) return null;
  if (referencesHelp && article === null) return null;

  const values: Record<string, string> = {
    'npc.name': context.npc.displayName,
    'player.name': context.player.displayName ?? 'vecino',
    'place.name': context.place?.name ?? context.npc.placeName,
    'npc.schedule': context.npc.scheduleLabel,
    'npc.activity_label': context.npc.activityLabel,
    'weather.summary': context.weather?.summary ?? 'no tengo el parte del tiempo',
    'event.summary': summary ?? '',
    'economy.price_summary': formatPriceSummary(context.economy.prices),
    'help.article.title': article?.title ?? '',
    'help.article.route': article?.route ?? '',
  };
  const replaced = variant.text.replace(/\{\{([^}]+)\}\}/g, (_whole, key: string) => {
    const value = values[key.trim()];
    if (value === undefined) return '';
    return value;
  });
  return sanitizeOutgoingText(replaced);
}

/** Lista de precios confirmados; solo formatea enteros en unidades menores. */
export function formatPriceSummary(
  prices: readonly { readonly displayName: string; readonly priceMinor: number }[],
  max = 4,
): string {
  if (prices.length === 0) return '';
  return prices
    .slice(0, max)
    .map((price) => {
      const whole = Math.floor(price.priceMinor / 100);
      const cents = (price.priceMinor % 100).toString().padStart(2, '0');
      return `${price.displayName} a ${whole},${cents} CUP`;
    })
    .join('; ');
}

function optionView(option: DialogueOptionAuthor): DialogueOptionView {
  return {
    id: option.id,
    label: option.label,
    intentId: option.intentId ?? null,
    nodeId: option.nodeId ?? null,
    command: option.command ?? null,
  };
}

function withinCooldown(memory: DialogueMemoryState, node: DialogueNode): boolean {
  const cooldown = node.cooldownTurns ?? 0;
  if (cooldown <= 0) return false;
  return memory.recentNodeIds.slice(0, cooldown).includes(node.id);
}

function variantScore(
  node: DialogueNode,
  variant: DialogueVariant,
  context: DialogueContext,
): number {
  let score = variant.priority ?? 0;
  score += clamp((variant.when?.length ?? 0) * 6 + (node.when?.length ?? 0) * 4, 0, 32);

  if (context.memory.openTopicId !== null && context.memory.openTopicId === node.topic) {
    score += 6;
  }
  const relationship = context.player.relationship;
  const closeness = (relationship.familiarity + relationship.affinity + relationship.trust) / 3;
  score += clamp(closeness / 25, 0, 4);

  const variantIndex = context.memory.recentVariantIds.indexOf(variant.id);
  if (variantIndex >= 0) score -= 8 * (3 - Math.min(variantIndex, 2));
  const nodeIndex = context.memory.recentNodeIds.indexOf(node.id);
  if (nodeIndex >= 0) score -= 4 * (3 - Math.min(nodeIndex, 2));

  return round(score);
}

function candidatesFor(
  catalog: CompiledCatalog,
  context: DialogueContext,
  intentId: string,
  restrictNodeId?: string,
): Candidate[] {
  const nodes =
    restrictNodeId === undefined
      ? (catalog.nodesByIntent.get(intentId) ?? [])
      : [catalog.nodes.get(restrictNodeId)].filter(
          (node): node is DialogueNode => node !== undefined && node.intentId === intentId,
        );
  const candidates: Candidate[] = [];
  for (const node of nodes) {
    if (!allConditionsPass(node.when, context)) continue;
    if (withinCooldown(context.memory, node)) continue;
    for (const variant of node.variants) {
      if (!allConditionsPass(variant.when, context)) continue;
      if (resolveVariantText(variant, context) === null) continue;
      candidates.push({ node, variant, score: variantScore(node, variant, context) });
    }
  }
  return candidates;
}

function pickCandidate(candidates: readonly Candidate[], context: DialogueContext): Candidate {
  const sorted = [...candidates].sort(
    (left, right) => right.score - left.score || left.variant.id.localeCompare(right.variant.id),
  );
  const best = sorted[0];
  if (best === undefined) throw new Error('pickCandidate necesita al menos una candidata');
  const pool = sorted.filter((candidate) => candidate.score >= best.score - SELECTION_WINDOW);
  const weights = pool.map((candidate) =>
    Math.max(1, Math.round((SELECTION_WINDOW + 1 - (best.score - candidate.score)) * 10)),
  );
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const rng = RngStream.create(
    `${context.worldId}:${context.conversationId}:${context.memory.turnIndex}`,
    'dialogue',
  );
  let draw = rng.nextInt(1, total);
  for (let index = 0; index < pool.length; index += 1) {
    draw -= weights[index] ?? 0;
    const candidate = pool[index];
    if (draw <= 0 && candidate !== undefined) return candidate;
  }
  return best;
}

function buildResult(input: {
  readonly source: DialogueTurnResult['source'];
  readonly context: DialogueContext;
  readonly intentId: string | null;
  readonly topic: string | null;
  readonly nodeId: string | null;
  readonly variantId: string | null;
  readonly text: string;
  readonly options: readonly DialogueOptionView[];
  readonly flags: readonly string[];
  readonly confidence: number;
  readonly intentCandidates: readonly IntentCandidate[];
  readonly variantCandidates: readonly ScoredVariant[];
  readonly explanation: string;
  readonly contentVersion: string;
}): DialogueTurnResult {
  const memory = updateMemory(input.context.memory, {
    intentId: input.intentId,
    nodeId: input.nodeId,
    variantId: input.variantId,
    topic: input.topic,
    flags: input.flags,
    options: input.options,
    source: input.source,
    nowMs: input.context.nowMs,
  });
  return {
    source: input.source,
    intentId: input.intentId,
    topic: input.topic,
    nodeId: input.nodeId,
    variantId: input.variantId,
    text: input.text,
    options: input.options,
    flags: input.flags,
    confidence: input.confidence,
    consideredIntents: input.intentCandidates,
    consideredVariants: input.variantCandidates,
    explanation: input.explanation,
    contentVersion: input.contentVersion,
    memory,
  };
}

export interface StoredOption {
  readonly intentId: string | null;
  readonly nodeId: string | null;
}

/** Una opción solo puede resolverse si el servidor la ofreció en el turno anterior. */
export function findStoredOption(
  memory: DialogueMemoryState,
  optionId: string,
): StoredOption | null {
  const option = memory.lastOptions.find((item) => item.id === optionId);
  if (option === undefined) return null;
  if (option.intentId === null && option.nodeId === null) return null;
  return { intentId: option.intentId, nodeId: option.nodeId };
}

export class DialogueEngine {
  readonly #catalog: CompiledCatalog;

  constructor(catalog: CompiledCatalog) {
    this.#catalog = catalog;
  }

  static fromPacks(packs: readonly DialoguePack[]): DialogueEngine {
    return new DialogueEngine(buildCatalog(packs));
  }

  get catalog(): CompiledCatalog {
    return this.#catalog;
  }

  get contentVersion(): string {
    return this.#catalog.contentVersion;
  }

  listIntents(): DialogueIntentDefinition[] {
    return [...this.#catalog.intents.values()].sort((left, right) =>
      left.id.localeCompare(right.id),
    );
  }

  respond(context: DialogueContext, input: DialogueInput): DialogueTurnResult {
    if (input.optionId !== undefined) {
      const stored = findStoredOption(context.memory, input.optionId);
      if (stored !== null) {
        return this.#respondToTarget(
          context,
          stored.intentId,
          stored.nodeId,
          'option',
          `option=${input.optionId}`,
          1,
          [],
        );
      }
    }

    if (input.text !== undefined && input.text.trim().length > 0) {
      const candidates = detectIntents(this.#catalog.intentIndex, input.text);
      if (candidates.length === 0) {
        return this.#fallback(context, candidates, 'sin intención por encima del umbral');
      }
      const top = candidates[0];
      const second = candidates[1];
      if (
        top !== undefined &&
        second !== undefined &&
        top.score - second.score < AMBIGUITY_MARGIN &&
        top.topic !== second.topic
      ) {
        return this.#clarify(
          context,
          candidates,
          `ambigüedad entre ${top.intentId} y ${second.intentId}`,
        );
      }
      if (top !== undefined && top.score >= INTENT_THRESHOLD) {
        return this.#respondToTarget(
          context,
          top.intentId,
          null,
          'text',
          `intent=${top.intentId}`,
          top.score,
          candidates,
        );
      }
      return this.#fallback(context, candidates, 'sin intención por encima del umbral');
    }

    return this.#fallback(context, [], 'entrada vacía');
  }

  #respondToTarget(
    context: DialogueContext,
    intentId: string | null,
    nodeId: string | null,
    source: 'text' | 'option',
    motive: string,
    confidence: number,
    intentCandidates: readonly IntentCandidate[],
  ): DialogueTurnResult {
    if (intentId === null) {
      return this.#fallback(context, [], 'opción sin intención');
    }
    const intent = this.#catalog.intents.get(intentId);
    if (intent === undefined) {
      return this.#fallback(context, [], `intención inexistente ${intentId}`);
    }
    if (!allConditionsPass(intent.requires, context)) {
      return this.#fallback(context, [], `la intención ${intentId} no aplica al contexto`);
    }
    const candidates = candidatesFor(this.#catalog, context, intentId, nodeId ?? undefined);
    if (candidates.length === 0) {
      if (nodeId !== null) {
        const node = this.#catalog.nodes.get(nodeId);
        if (node?.fallbackText !== undefined) {
          return buildResult({
            source,
            context,
            intentId,
            topic: intent.topic,
            nodeId,
            variantId: null,
            text: sanitizeOutgoingText(node.fallbackText),
            options: [],
            flags: [],
            confidence: 0,
            intentCandidates: [],
            variantCandidates: [],
            explanation: `${motive}; nodo ${nodeId} sin variante válida; fallbackText`,
            contentVersion: this.#catalog.contentVersion,
          });
        }
      }
      return this.#fallback(context, [], `${motive}; ninguna variante válida`);
    }

    const selected = pickCandidate(candidates, context);
    const text = resolveVariantText(selected.variant, context) ?? '';
    const options = (selected.variant.options ?? []).map(optionView);
    const variantCandidates = candidates
      .map((candidate) => ({
        nodeId: candidate.node.id,
        variantId: candidate.variant.id,
        score: candidate.score,
      }))
      .sort(
        (left, right) => right.score - left.score || left.variantId.localeCompare(right.variantId),
      );

    return buildResult({
      source,
      context,
      intentId,
      topic: selected.node.topic,
      nodeId: selected.node.id,
      variantId: selected.variant.id,
      text,
      options,
      flags: selected.variant.flags ?? [],
      confidence,
      intentCandidates,
      variantCandidates,
      explanation: `${motive}; nodo=${selected.node.id}; variante=${selected.variant.id}; ${candidates.length} candidatas; puntuación=${selected.score}`,
      contentVersion: this.#catalog.contentVersion,
    });
  }

  #clarify(
    context: DialogueContext,
    candidates: readonly IntentCandidate[],
    motive: string,
  ): DialogueTurnResult {
    const clarifyIntent = this.#catalog.intents.get(CLARIFY_INTENT_ID);
    let text = '¿A qué te refieres exactamente?';
    let nodeId: string | null = null;
    let variantId: string | null = null;
    let flags: readonly string[] = [];
    let variantCandidates: ScoredVariant[] = [];
    if (clarifyIntent !== undefined) {
      const clarifyCandidates = candidatesFor(this.#catalog, context, CLARIFY_INTENT_ID);
      if (clarifyCandidates.length > 0) {
        const selected = pickCandidate(clarifyCandidates, context);
        const resolved = resolveVariantText(selected.variant, context);
        if (resolved !== null) {
          text = resolved;
          nodeId = selected.node.id;
          variantId = selected.variant.id;
          flags = selected.variant.flags ?? [];
          variantCandidates = clarifyCandidates.map((candidate) => ({
            nodeId: candidate.node.id,
            variantId: candidate.variant.id,
            score: candidate.score,
          }));
        }
      }
    }
    const options: DialogueOptionView[] = candidates
      .filter((candidate) => candidate.intentId !== CLARIFY_INTENT_ID)
      .slice(0, MAX_CLARIFY_OPTIONS)
      .map((candidate) => ({
        id: `clarify:${candidate.intentId}`,
        label: candidate.label,
        intentId: candidate.intentId,
        nodeId: null,
        command: null,
      }));
    return buildResult({
      source: 'clarify',
      context,
      intentId: CLARIFY_INTENT_ID,
      topic: 'aclaracion',
      nodeId,
      variantId,
      text,
      options,
      flags,
      confidence: 0.5,
      intentCandidates: candidates,
      variantCandidates,
      explanation: `${motive}; aclaración con ${options.length} opciones`,
      contentVersion: this.#catalog.contentVersion,
    });
  }

  #fallback(
    context: DialogueContext,
    candidates: readonly IntentCandidate[],
    motive: string,
  ): DialogueTurnResult {
    const fallback = this.#catalog.fallback;
    const options = (fallback.options ?? []).map(optionView);
    return buildResult({
      source: 'fallback',
      context,
      intentId: null,
      topic: null,
      nodeId: fallback.id,
      variantId: null,
      text: sanitizeOutgoingText(fallback.text),
      options,
      flags: [],
      confidence: 0,
      intentCandidates: candidates,
      variantCandidates: [],
      explanation: motive,
      contentVersion: this.#catalog.contentVersion,
    });
  }
}
