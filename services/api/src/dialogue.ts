/**
 * Diálogo NPC para jugadores.
 *
 * El servidor compone el contexto desde datos persistidos, verifica presencia,
 * selecciona una respuesta escrita y guarda solo memoria estructurada. El texto
 * del jugador nunca se almacena ni sale del proceso.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type {
  DialogueFactsPort,
  DialoguePresencePort,
  DialogueSessionPort,
} from './dialoguePorts.js';
import { GAME_WORLD_ID_PATTERN } from './game.js';
import type { PlayerPrincipalResolver } from './identity.js';
import { DialogueConflictError } from '@nemesis/game-store';
import {
  emptyMemory,
  getNpcDialogueEngine,
  MAX_INPUT_CHARS,
  profileForNpc,
  sanitizeOutgoingText,
  type DialogueContext,
  type DialogueInput,
  type DialogueMemoryState,
  type NpcActivityKind,
  type StockSignal,
} from '@nemesis/dialogue';
import { localMinuteOfWeek, resolveRoutineSlot, type NpcRoutine } from '@nemesis/npc';
import { FIRST_NEIGHBORHOOD } from '@nemesis/domain';
import { weatherFor } from '@nemesis/environment';
import type { NpcDialogueFacts, SaveDialogueTurnInput } from '@nemesis/game-store';

export interface DialogueRouteOptions {
  readonly service: DialogueSessionPort & DialogueFactsPort;
  readonly principals: PlayerPrincipalResolver;
  /** Verificación autoritativa de cercanía. Sin ella no se abre el diálogo. */
  readonly presence?: DialoguePresencePort;
  readonly now?: () => number;
}

const NPC_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{1,127}$/;
const OPTION_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,95}$/;
const MAX_BODY_BYTES = 2_048;

interface DialogueSession {
  readonly turnIndex: number;
  readonly memory: DialogueMemoryState;
}

async function authorize(
  request: FastifyRequest,
  principals: PlayerPrincipalResolver,
  worldId: string,
): Promise<{ ok: true; playerId: string } | { ok: false; status: 401 | 403 }> {
  const principal = await principals.resolve(request);
  if (principal === null) return { ok: false, status: 401 };
  if (principal.worldIds !== undefined && !principal.worldIds.includes(worldId)) {
    return { ok: false, status: 403 };
  }
  return { ok: true, playerId: principal.playerId };
}

function humanizePlace(placeId: string): string {
  return placeId
    .split(/[-_]/)
    .filter((part) => part.length > 0)
    .map((part) => part[0]?.toUpperCase() + part.slice(1))
    .join(' ');
}

function parseRoutine(value: unknown): NpcRoutine | null {
  if (typeof value !== 'object' || value === null) return null;
  const candidate = value as Partial<NpcRoutine>;
  if (
    typeof candidate.routineId !== 'string' ||
    candidate.timezone !== 'America/Havana' ||
    !Array.isArray(candidate.slots)
  ) {
    return null;
  }
  return candidate as NpcRoutine;
}

const ACTIVITY: Readonly<Record<string, NpcActivityKind>> = Object.freeze({
  wake: 'waking',
  prepare: 'preparing',
  commute: 'commuting',
  work: 'working',
  eat: 'eating',
  visit: 'visiting',
  socialize: 'socializing',
  return_home: 'returning',
  rest: 'resting',
});

function activityFor(
  facts: NpcDialogueFacts,
  nowMs: number,
): {
  activity: NpcActivityKind;
  activityLabel: string;
  onShift: boolean;
  scheduleLabel: string;
} {
  const routine = parseRoutine(facts.routineDefinition);
  if (routine === null) {
    return {
      activity: 'idle',
      activityLabel: 'sin actividad confirmada',
      onShift: false,
      scheduleLabel: 'sin horario confirmado',
    };
  }
  const slot = resolveRoutineSlot(routine, nowMs);
  if (slot === null) {
    return {
      activity: 'idle',
      activityLabel: 'sin actividad confirmada',
      onShift: false,
      scheduleLabel: 'sin horario confirmado',
    };
  }
  return {
    activity: ACTIVITY[slot.activity] ?? 'idle',
    activityLabel: slot.label,
    onShift: slot.activity === 'work',
    scheduleLabel: slot.label,
  };
}

function stockSignal(facts: NpcDialogueFacts): StockSignal {
  if (facts.products.length === 0) return 'unknown';
  const units = facts.products.reduce((sum, item) => sum + item.stockUnits, 0);
  if (units <= 0) return 'empty';
  if (units < 10) return 'scarce';
  if (units < 50) return 'available';
  return 'abundant';
}

function eventsFor(facts: NpcDialogueFacts, nowMs: number): DialogueContext['events'] {
  const state = facts.state as { memory?: unknown } | null;
  if (!Array.isArray(state?.memory)) return [];
  return state.memory
    .filter(
      (item): item is { id: string; kind: string; salience: number; note: string } =>
        typeof item === 'object' &&
        item !== null &&
        (item as { kind?: unknown }).kind === 'event' &&
        typeof (item as { id?: unknown }).id === 'string' &&
        typeof (item as { note?: unknown }).note === 'string' &&
        typeof (item as { salience?: unknown }).salience === 'number' &&
        (item as { salience: number }).salience >= 0.4 &&
        nowMs - ((item as { createdAtMs?: number }).createdAtMs ?? 0) <= 3 * 86_400_000,
    )
    .slice(0, 3)
    .map((item) => ({
      eventId: item.id,
      topic: 'memoria',
      summary: item.note,
      knownByNpc: true,
    }));
}

function relationshipSignal(
  facts: NpcDialogueFacts,
  turnIndex: number,
): DialogueContext['player']['relationship'] {
  const meetings = Math.max(0, turnIndex);
  switch (facts.relationshipKind) {
    case 'friend':
      return { familiarity: 45, trust: 40, affinity: 35, conflict: 0, meetings };
    case 'neighbor':
      return { familiarity: 20, trust: 20, affinity: 15, conflict: 0, meetings };
    case 'blocked':
      return { familiarity: 10, trust: 0, affinity: 0, conflict: 60, meetings };
    case null:
      return { familiarity: 0, trust: 0, affinity: 0, conflict: 0, meetings };
  }
}

export function buildDialogueContext(input: {
  worldId: string;
  playerId: string;
  facts: NpcDialogueFacts;
  memory: DialogueMemoryState;
  nowMs: number;
}): DialogueContext {
  const local = localMinuteOfWeek(input.nowMs, 'America/Havana');
  const profile = profileForNpc(input.facts.npcId);
  const stock = stockSignal(input.facts);
  const activity = activityFor(input.facts, input.nowMs);
  const shortages = input.facts.products
    .filter((product) => product.stockUnits <= 0)
    .map((product) => product.displayName)
    .slice(0, 8);
  const recentDelivery = input.facts.products.some(
    (product) => input.nowMs - product.updatedAtMs <= 6 * 3_600_000,
  );
  const place = FIRST_NEIGHBORHOOD.places.find((item) => item.id === input.facts.placeId);
  return {
    worldId: input.worldId,
    conversationId: `${input.worldId}:${input.playerId}:${input.facts.npcId}`,
    npcId: input.facts.npcId,
    playerId: input.playerId,
    nowMs: input.nowMs,
    localHour: local.hour,
    localWeekday: local.weekday,
    npc: {
      npcId: input.facts.npcId,
      displayName: input.facts.displayName,
      traits: profile?.traits ?? [],
      placeId: input.facts.placeId,
      placeName: humanizePlace(input.facts.placeId),
      activity: activity.activity,
      activityLabel: activity.activityLabel,
      onShift: activity.onShift,
      scheduleLabel: activity.scheduleLabel,
      knowsPlayer: input.facts.relationshipKind !== null || input.memory.turnIndex > 0,
    },
    player: {
      displayName: input.facts.playerDisplayName,
      isReturning: input.memory.turnIndex > 0,
      firstMeeting: input.memory.turnIndex === 0,
      relationship: relationshipSignal(input.facts, input.memory.turnIndex),
    },
    place: {
      placeId: input.facts.placeId,
      name: place?.name ?? humanizePlace(input.facts.placeId),
      kind: place?.kind ?? 'barrio',
      services: place === undefined ? [] : [place.actionLabel],
    },
    economy: {
      stock,
      recentDelivery,
      prices: input.facts.products.slice(0, 40).map((product) => ({
        productId: product.productId,
        displayName: product.displayName,
        priceMinor: product.priceMinor,
      })),
      shortages,
    },
    events: eventsFor(input.facts, input.nowMs),
    work: input.facts.work ?? null,
    weather: (() => {
      const weather = weatherFor({ worldId: input.worldId, nowMs: input.nowMs });
      return {
        condition: weather.condition,
        summary: weather.summary,
        isDaylight: weather.isDaylight,
      };
    })(),
    help: null,
    memory: input.memory,
  };
}

function parseInput(body: unknown): DialogueInput | null {
  if (typeof body !== 'object' || body === null) return null;
  const record = body as Record<string, unknown>;
  const text = record['text'];
  const optionId = record['optionId'];
  if ((text === undefined) === (optionId === undefined)) return null;
  if (typeof text === 'string') return text.trim().length > 0 ? { text } : null;
  if (typeof optionId === 'string' && OPTION_ID_PATTERN.test(optionId)) {
    return { optionId };
  }
  return null;
}

function sessionOf(
  loaded: { turnIndex: number; memory: DialogueMemoryState } | null,
  nowMs: number,
): DialogueSession {
  return loaded ?? { turnIndex: 0, memory: emptyMemory(nowMs) };
}

export function registerDialogueRoutes(app: FastifyInstance, options: DialogueRouteOptions): void {
  const now = options.now ?? (() => Date.now());

  async function prepare(
    request: FastifyRequest<{ Params: { worldId: string; npcId: string } }>,
  ): Promise<
    | { ok: true; playerId: string; facts: NpcDialogueFacts; session: DialogueSession }
    | { ok: false; status: number; error: string }
  > {
    const { worldId, npcId } = request.params;
    if (!GAME_WORLD_ID_PATTERN.test(worldId) || !NPC_ID_PATTERN.test(npcId)) {
      return { ok: false, status: 404, error: 'npc_not_found' };
    }
    const auth = await authorize(request, options.principals, worldId);
    if (!auth.ok) {
      return {
        ok: false,
        status: auth.status,
        error: auth.status === 401 ? 'unauthenticated' : 'forbidden',
      };
    }
    const facts = await options.service.facts(worldId, auth.playerId, npcId);
    if (facts === null) return { ok: false, status: 404, error: 'npc_not_found' };
    if (!facts.active) return { ok: false, status: 409, error: 'npc_inactive' };
    if (options.presence === undefined) {
      return { ok: false, status: 503, error: 'dialogue_presence_unavailable' };
    }
    const nearby = await options.presence.isPlayerAtPlace(worldId, auth.playerId, facts.placeId);
    if (!nearby) return { ok: false, status: 403, error: 'not_nearby' };
    const loaded = await options.service.load(worldId, auth.playerId, npcId, now());
    return { ok: true, playerId: auth.playerId, facts, session: sessionOf(loaded, now()) };
  }

  app.get<{ Params: { worldId: string; npcId: string } }>(
    '/worlds/:worldId/npcs/:npcId/dialogue',
    async (request, reply) => {
      const prepared = await prepare(request);
      if (!prepared.ok) return reply.code(prepared.status).send({ error: prepared.error });
      const engine = getNpcDialogueEngine(prepared.facts.npcId);
      if (engine === null) {
        return reply.code(404).send({ error: 'npc_dialogue_unavailable' });
      }
      const profile = profileForNpc(prepared.facts.npcId);
      return {
        npc: {
          npcId: prepared.facts.npcId,
          displayName: prepared.facts.displayName,
          placeId: prepared.facts.placeId,
        },
        contentVersion: engine.contentVersion,
        traits: profile?.traits ?? [],
        turnIndex: prepared.session.turnIndex,
        openTopicId: prepared.session.memory.openTopicId,
        lastOptions: prepared.session.memory.lastOptions,
        topics: engine.listIntents().map((intent) => ({
          id: intent.id,
          label: intent.label,
          topic: intent.topic,
        })),
      };
    },
  );

  app.post<{ Params: { worldId: string; npcId: string }; Body: unknown }>(
    '/worlds/:worldId/npcs/:npcId/dialogue',
    async (request, reply) => {
      if (request.headers['content-type']?.split(';')[0] !== 'application/json') {
        return reply.code(415).send({ error: 'unsupported_media_type' });
      }
      const raw = JSON.stringify(request.body ?? null);
      if (raw.length > MAX_BODY_BYTES) return reply.code(413).send({ error: 'payload_too_large' });
      const input = parseInput(request.body);
      if (input === null) return reply.code(400).send({ error: 'invalid_request' });
      if (input.text !== undefined && input.text.length > MAX_INPUT_CHARS) {
        return reply.code(400).send({ error: 'text_too_long' });
      }
      const prepared = await prepare(request);
      if (!prepared.ok) return reply.code(prepared.status).send({ error: prepared.error });
      const engine = getNpcDialogueEngine(prepared.facts.npcId);
      if (engine === null) {
        return reply.code(404).send({ error: 'npc_dialogue_unavailable' });
      }
      const nowMs = now();
      const context = buildDialogueContext({
        worldId: request.params.worldId,
        playerId: prepared.playerId,
        facts: prepared.facts,
        memory: prepared.session.memory,
        nowMs,
      });
      const turn = engine.respond(context, input);
      const save: SaveDialogueTurnInput = {
        worldId: request.params.worldId,
        playerId: prepared.playerId,
        npcId: prepared.facts.npcId,
        expectedTurnIndex: prepared.session.turnIndex,
        memory: turn.memory,
        contentVersion: turn.contentVersion,
        turn: {
          source: turn.source,
          intentId: turn.intentId,
          nodeId: turn.nodeId,
          variantId: turn.variantId,
        },
        nowMs,
      };
      try {
        await options.service.save(save);
      } catch (error) {
        if (error instanceof DialogueConflictError) {
          return reply.code(409).send({ error: 'dialogue_conflict' });
        }
        throw error;
      }
      return {
        npc: { npcId: prepared.facts.npcId, displayName: prepared.facts.displayName },
        source: turn.source,
        text: sanitizeOutgoingText(turn.text),
        options: turn.options,
        topic: turn.topic,
        contentVersion: turn.contentVersion,
        turnIndex: prepared.session.turnIndex + 1,
      };
    },
  );
}
