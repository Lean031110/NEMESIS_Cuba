/**
 * Detección determinista de intención.
 *
 * Construye una vez un índice invertido (token → intents) y un índice de
 * frases (primer token → frases). Solo evalúa candidatas con evidencia léxica:
 * una frase desconocida no se convierte en una intención por azar.
 */
import {
  boundedLevenshtein,
  contentTokens,
  isStopword,
  normalizeText,
  tokenize,
} from './normalize.js';
import type { DialogueIntentDefinition, IntentCandidate } from './types.js';

export const INTENT_THRESHOLD = 0.42;
export const AMBIGUITY_MARGIN = 0.07;

interface CompiledIntent {
  readonly definition: DialogueIntentDefinition;
  readonly phrases: readonly { readonly tokens: readonly string[]; readonly weight: number }[];
  readonly keywords: readonly string[];
  readonly negatives: readonly (readonly string[])[];
  readonly allTokens: readonly string[];
  readonly priority: number;
}

export interface IntentIndex {
  readonly intents: readonly CompiledIntent[];
  readonly byToken: ReadonlyMap<string, ReadonlySet<number>>;
  readonly byFirstToken: ReadonlyMap<string, ReadonlySet<number>>;
  readonly fuzzyBuckets: ReadonlyMap<string, readonly string[]>;
}

function phraseWeight(tokenCount: number): number {
  return Math.min(1, 0.6 + tokenCount * 0.08);
}

export function buildIntentIndex(intents: readonly DialogueIntentDefinition[]): IntentIndex {
  const compiled: CompiledIntent[] = [];
  const byToken = new Map<string, Set<number>>();
  const byFirstToken = new Map<string, Set<number>>();
  const tokenDictionary = new Set<string>();

  const register = (map: Map<string, Set<number>>, key: string, index: number): void => {
    const set = map.get(key);
    if (set === undefined) map.set(key, new Set([index]));
    else set.add(index);
  };

  for (const definition of intents) {
    const index = compiled.length;
    const phrases = definition.patterns.map((pattern) => {
      const tokens = tokenize(pattern);
      for (const token of tokens) {
        if (!isStopword(token)) tokenDictionary.add(token);
      }
      if (tokens.length === 0) {
        throw new Error(`el patrón de ${definition.id} no contiene tokens: "${pattern}"`);
      }
      register(byFirstToken, tokens[0] ?? '', index);
      return { tokens, weight: phraseWeight(tokens.length) };
    });
    const keywords = (definition.keywords ?? []).flatMap((keyword) => tokenize(keyword));
    const negatives = (definition.negativePatterns ?? []).map((pattern) => tokenize(pattern));
    const vocabulary = new Set<string>();
    for (const phrase of phrases) for (const token of phrase.tokens) vocabulary.add(token);
    for (const keyword of keywords) vocabulary.add(keyword);
    for (const token of vocabulary) {
      if (isStopword(token)) continue;
      tokenDictionary.add(token);
      register(byToken, token, index);
    }
    compiled.push({
      definition,
      phrases,
      keywords,
      negatives,
      allTokens: [...vocabulary],
      priority: definition.priority ?? 0,
    });
  }

  const fuzzyBuckets = new Map<string, string[]>();
  for (const token of tokenDictionary) {
    if (token.length < 5) continue;
    const key = token.slice(0, 2);
    const bucket = fuzzyBuckets.get(key);
    if (bucket === undefined) fuzzyBuckets.set(key, [token]);
    else bucket.push(token);
  }
  for (const bucket of fuzzyBuckets.values()) {
    bucket.sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
  }

  return { intents: compiled, byToken, byFirstToken, fuzzyBuckets };
}

function containsSequence(haystack: readonly string[], needle: readonly string[]): boolean {
  if (needle.length === 0) return false;
  for (let start = 0; start <= haystack.length - needle.length; start += 1) {
    let match = true;
    for (let offset = 0; offset < needle.length; offset += 1) {
      if (haystack[start + offset] !== needle[offset]) {
        match = false;
        break;
      }
    }
    if (match) return true;
  }
  return false;
}

interface Evidence {
  readonly score: number;
  readonly matchedBy: IntentCandidate['matchedBy'];
}

function evidenceFor(
  intent: CompiledIntent,
  tokens: readonly string[],
  content: readonly string[],
): Evidence | null {
  let best: Evidence | null = null;
  for (const negative of intent.negatives) {
    if (containsSequence(tokens, negative)) return null;
  }

  const contentSet = new Set(content);
  for (const phrase of intent.phrases) {
    if (containsSequence(tokens, phrase.tokens)) {
      const coverage = phrase.tokens.length / Math.max(1, tokens.length);
      const score = Math.min(0.99, phrase.weight + coverage * 0.15 + intent.priority / 1_000);
      if (best === null || score > best.score) best = { score, matchedBy: 'phrase' };
    }
  }
  if (best !== null && best.score >= 0.9) return best;

  if (intent.keywords.length > 0) {
    let hits = 0;
    for (const keyword of intent.keywords) {
      if (contentSet.has(keyword)) hits += 1;
    }
    if (hits > 0) {
      const score = Math.min(0.86, 0.5 + hits * 0.08 + intent.priority / 1_000);
      if (best === null || score > best.score) best = { score, matchedBy: 'keyword' };
    }
  }

  const phraseTokens = new Set(intent.allTokens.filter((token) => !isStopword(token)));
  const contentWithoutStop = content;
  if (phraseTokens.size > 0 && contentWithoutStop.length > 0) {
    let matched = 0;
    for (const token of contentWithoutStop) {
      if (phraseTokens.has(token)) matched += 0.5;
      else if (token.length >= 5) {
        for (const candidate of phraseTokens) {
          if (candidate.length < 5) continue;
          if (
            Math.abs(candidate.length - token.length) <= 1 &&
            boundedLevenshtein(token, candidate, 1) <= 1
          ) {
            matched += 0.35;
            break;
          }
        }
      }
    }
    const coverage = Math.min(1, matched / Math.max(1, Math.min(4, contentWithoutStop.length)));
    if (coverage > 0) {
      const score = Math.min(0.84, 0.3 + coverage * 0.55 + intent.priority / 1_000);
      if (best === null || score > best.score) best = { score, matchedBy: 'fuzzy' };
    }
  }

  return best;
}

export interface DetectOptions {
  readonly maxCandidates?: number;
}

/** Devuelve las intenciones candidatas ordenadas por puntuación descendente. */
export function detectIntents(
  index: IntentIndex,
  input: string,
  options: DetectOptions = {},
): IntentCandidate[] {
  const tokens = tokenize(input);
  if (tokens.length === 0) return [];
  const content = contentTokens(input);

  const candidateIndexes = new Set<number>();
  for (const token of tokens) {
    for (const indexEntry of index.byToken.get(token) ?? []) candidateIndexes.add(indexEntry);
  }
  const first = tokens[0];
  if (first !== undefined) {
    for (const indexEntry of index.byFirstToken.get(first) ?? []) candidateIndexes.add(indexEntry);
  }
  for (const token of tokens) {
    if (token.length < 5) continue;
    const bucket = index.fuzzyBuckets.get(token.slice(0, 2)) ?? [];
    for (const known of bucket) {
      if (Math.abs(known.length - token.length) > 1) continue;
      if (boundedLevenshtein(token, known, 1) > 1) continue;
      for (const indexEntry of index.byToken.get(known) ?? []) candidateIndexes.add(indexEntry);
    }
  }

  const results: IntentCandidate[] = [];
  for (const candidateIndex of candidateIndexes) {
    const intent = index.intents[candidateIndex];
    if (intent === undefined) continue;
    const evidence = evidenceFor(intent, tokens, content);
    if (evidence === null || evidence.score < INTENT_THRESHOLD) continue;
    results.push({
      intentId: intent.definition.id,
      label: intent.definition.label,
      topic: intent.definition.topic,
      score: Math.round(evidence.score * 1_000) / 1_000,
      matchedBy: evidence.matchedBy,
    });
  }
  results.sort(
    (left, right) => right.score - left.score || left.intentId.localeCompare(right.intentId),
  );
  const limit = options.maxCandidates ?? 6;
  return results.slice(0, limit);
}

export function normalizedKey(value: string): string {
  return normalizeText(value);
}
