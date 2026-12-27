import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { DialogueConflictError, type NpcDialogueFacts } from '@nemesis/game-store';

import { buildDialogueContext, registerDialogueRoutes } from './dialogue.js';
import { createStaticTokenPrincipalResolver } from './identity.js';
import { emptyMemory } from '@nemesis/dialogue';
import type {
  DialoguePresencePort,
  DialogueSessionPort,
  StoredDialogueSession,
} from './dialoguePorts.js';

const TOKEN = 'test-token';
const WORLD = 'cuba';
const NPC = 'npc-marta-bodega';
const PLAYER = 'player-ana';
const NOW = Date.UTC(2026, 11, 25, 16, 0, 0);
const HOUR = 3_600_000;

function facts(overrides: Partial<NpcDialogueFacts> = {}): NpcDialogueFacts {
  return {
    npcId: NPC,
    displayName: 'Marta',
    active: true,
    placeId: 'bodega-la-esquina',
    state: { needs: [] },
    routineDefinition: null,
    provisions: [
      { productId: 'arroz', units: 40, updatedAtMs: NOW - 30 * 60_000 },
      { productId: 'aceite', units: 5, updatedAtMs: NOW - 30 * 60_000 },
    ],
    products: [
      {
        productId: 'arroz',
        displayName: 'Arroz',
        priceMinor: 2_500,
        stockUnits: 40,
        updatedAtMs: NOW - HOUR,
      },
      {
        productId: 'aceite',
        displayName: 'Aceite',
        priceMinor: 4_800,
        stockUnits: 0,
        updatedAtMs: NOW - HOUR,
      },
    ],
    playerDisplayName: 'Ana',
    relationshipKind: null,
    ...overrides,
  };
}

class MemorySessions implements DialogueSessionPort {
  readonly map = new Map<string, StoredDialogueSession>();
  readonly saved: Parameters<DialogueSessionPort['save']>[0][] = [];
  failNext = false;

  async load(
    _worldId: string,
    _playerId: string,
    _npcId: string,
    _nowMs: number,
  ): Promise<StoredDialogueSession | null> {
    return this.map.get('session') ?? null;
  }

  async save(input: Parameters<DialogueSessionPort['save']>[0]): Promise<void> {
    if (this.failNext) throw new DialogueConflictError('conflicto de prueba');
    const current = this.map.get('session');
    const currentTurn = current?.turnIndex ?? 0;
    if (input.expectedTurnIndex !== currentTurn) throw new DialogueConflictError('turno');
    this.saved.push(input);
    this.map.set('session', {
      turnIndex: currentTurn + 1,
      memory: { ...input.memory, turnIndex: currentTurn + 1 },
      contentVersion: input.contentVersion,
    });
  }
}

async function appWith(options: {
  sessions?: MemorySessions;
  nearby?: boolean;
  factsValue?: NpcDialogueFacts | null;
  presence?: boolean;
  now?: () => number;
}): Promise<FastifyInstance> {
  const sessions = options.sessions ?? new MemorySessions();
  const presence: DialoguePresencePort = {
    async isPlayerAtPlace() {
      return options.nearby ?? true;
    },
  };
  const app = Fastify();
  registerDialogueRoutes(app, {
    service: {
      load: (world, player, npc, nowMs) => sessions.load(world, player, npc, nowMs),
      save: (input) => sessions.save(input),
      facts: async () => (options.factsValue === undefined ? facts() : options.factsValue),
    },
    principals: createStaticTokenPrincipalResolver({
      [TOKEN]: { playerId: PLAYER, worldIds: [WORLD] },
    }),
    ...(options.presence === false ? {} : { presence }),
    now: options.now ?? (() => NOW),
  });
  await app.ready();
  return app;
}

function auth(): { authorization: string } {
  return { authorization: `Bearer ${TOKEN}` };
}

describe('API de diálogo NPC', () => {
  let app: FastifyInstance | null = null;
  afterEach(async () => {
    if (app !== null) await app.close();
    app = null;
  });

  it('exige autenticación y mundo permitido', async () => {
    app = await appWith({});
    const anonymous = await app.inject({
      method: 'GET',
      url: `/worlds/${WORLD}/npcs/${NPC}/dialogue`,
    });
    expect(anonymous.statusCode).toBe(401);
    const otherWorld = await app.inject({
      method: 'GET',
      url: '/worlds/otro/npcs/' + NPC + '/dialogue',
      headers: auth(),
    });
    expect(otherWorld.statusCode).toBe(403);
  });

  it('entrega temas y estado sin abrir turno', async () => {
    app = await appWith({});
    const response = await app.inject({
      method: 'GET',
      url: `/worlds/${WORLD}/npcs/${NPC}/dialogue`,
      headers: auth(),
    });
    expect(response.statusCode).toBe(200);
    const body = response.json() as {
      npc: { displayName: string };
      topics: { id: string }[];
      contentVersion: string;
      turnIndex: number;
    };
    expect(body.npc.displayName).toBe('Marta');
    expect(body.topics.length).toBeGreaterThan(0);
    expect(body.contentVersion).toMatch(/^[a-f0-9]{16}$/);
    expect(body.turnIndex).toBe(0);
  });

  it('no abre diálogo sin verificación de presencia', async () => {
    app = await appWith({ presence: false });
    const response = await app.inject({
      method: 'GET',
      url: `/worlds/${WORLD}/npcs/${NPC}/dialogue`,
      headers: auth(),
    });
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ error: 'dialogue_presence_unavailable' });
  });

  it('rechaza si el jugador no está en el lugar', async () => {
    app = await appWith({ nearby: false });
    const response = await app.inject({
      method: 'GET',
      url: `/worlds/${WORLD}/npcs/${NPC}/dialogue`,
      headers: auth(),
    });
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ error: 'not_nearby' });
  });

  it('usa existencias del mercado, no la despensa personal del NPC', () => {
    const context = buildDialogueContext({
      worldId: WORLD,
      playerId: PLAYER,
      facts: facts({
        provisions: [{ productId: 'arroz', units: 40, updatedAtMs: NOW - 30 * 60_000 }],
        products: [
          {
            productId: 'arroz',
            displayName: 'Arroz',
            priceMinor: 2_500,
            stockUnits: 0,
            updatedAtMs: NOW - 7 * HOUR,
          },
        ],
      }),
      memory: emptyMemory(NOW),
      nowMs: NOW,
    });
    expect(context.economy.stock).toBe('empty');
    expect(context.economy.recentDelivery).toBe(false);
  });

  it('marca entrega reciente cuando el catálogo se movió hace menos de seis horas', () => {
    const context = buildDialogueContext({
      worldId: WORLD,
      playerId: PLAYER,
      facts: facts({
        products: [
          {
            productId: 'arroz',
            displayName: 'Arroz',
            priceMinor: 2500,
            stockUnits: 12,
            updatedAtMs: NOW - HOUR,
          },
        ],
      }),
      memory: emptyMemory(NOW),
      nowMs: NOW,
    });
    expect(context.economy.recentDelivery).toBe(true);
  });

  it('expone vacantes y servicios reales del lugar', () => {
    const context = buildDialogueContext({
      worldId: WORLD,
      playerId: PLAYER,
      facts: facts({
        work: { vacancies: 2, professions: ['dependienta'], wageMinor: 1_500 },
      }),
      memory: emptyMemory(NOW),
      nowMs: NOW,
    });
    expect(context.work?.vacancies).toBe(2);
    expect(context.place?.name).toBe('Bodega La Esquina');
    expect(context.place?.kind).toBe('bodega');
    expect(context.place?.services.length).toBeGreaterThan(0);
  });

  it('compone el clima determinista del mundo en el contexto', () => {
    const context = buildDialogueContext({
      worldId: WORLD,
      playerId: PLAYER,
      facts: facts(),
      memory: emptyMemory(NOW),
      nowMs: NOW,
    });
    expect(context.weather).not.toBeNull();
    expect(context.weather?.summary).toContain('°C');
    expect(context.weather?.condition).toMatch(/^(clear|partly_cloudy|cloudy|rain|storm|heat)$/);
    expect(context.weather?.isDaylight).toBe(true);
  });

  it('responde texto y persiste solo memoria, no el texto', async () => {
    const sessions = new MemorySessions();
    app = await appWith({ sessions });
    const response = await app.inject({
      method: 'POST',
      url: `/worlds/${WORLD}/npcs/${NPC}/dialogue`,
      headers: { ...auth(), 'content-type': 'application/json' },
      payload: { text: 'hola, ¿cómo está la bodega?' },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json() as {
      text: string;
      source: string;
      turnIndex: number;
      options: unknown[];
    };
    expect(body.text.length).toBeGreaterThan(10);
    expect(body.source).toBe('text');
    expect(body.turnIndex).toBe(1);
    expect(Array.isArray(body.options)).toBe(true);
    expect(sessions.saved).toHaveLength(1);
    const stored = JSON.stringify(sessions.saved[0]);
    expect(stored).not.toContain('cómo está la bodega');
    expect(sessions.saved[0]?.turn.intentId).not.toBeNull();
  });

  it('permite responder con una opción ofrecida', async () => {
    const sessions = new MemorySessions();
    app = await appWith({ sessions });
    const first = await app.inject({
      method: 'POST',
      url: `/worlds/${WORLD}/npcs/${NPC}/dialogue`,
      headers: { ...auth(), 'content-type': 'application/json' },
      payload: { text: 'hola' },
    });
    const firstBody = first.json() as { options: { id: string }[] };
    expect(firstBody.options.length).toBeGreaterThan(0);
    const optionId = firstBody.options[0]?.id ?? '';
    const second = await app.inject({
      method: 'POST',
      url: `/worlds/${WORLD}/npcs/${NPC}/dialogue`,
      headers: { ...auth(), 'content-type': 'application/json' },
      payload: { optionId },
    });
    expect(second.statusCode).toBe(200);
    expect(second.json()).toMatchObject({ source: 'option', turnIndex: 2 });
  });

  it('valida cuerpo, tipo de contenido y tamaño', async () => {
    app = await appWith({});
    const empty = await app.inject({
      method: 'POST',
      url: `/worlds/${WORLD}/npcs/${NPC}/dialogue`,
      headers: { ...auth(), 'content-type': 'application/json' },
      payload: {},
    });
    expect(empty.statusCode).toBe(400);
    const both = await app.inject({
      method: 'POST',
      url: `/worlds/${WORLD}/npcs/${NPC}/dialogue`,
      headers: { ...auth(), 'content-type': 'application/json' },
      payload: { text: 'hola', optionId: 'x' },
    });
    expect(both.statusCode).toBe(400);
    const noJson = await app.inject({
      method: 'POST',
      url: `/worlds/${WORLD}/npcs/${NPC}/dialogue`,
      headers: { ...auth(), 'content-type': 'text/plain' },
      payload: 'hola',
    });
    expect(noJson.statusCode).toBe(415);
    const long = await app.inject({
      method: 'POST',
      url: `/worlds/${WORLD}/npcs/${NPC}/dialogue`,
      headers: { ...auth(), 'content-type': 'application/json' },
      payload: { text: 'a'.repeat(500) },
    });
    expect(long.statusCode).toBe(400);
    expect(long.json()).toEqual({ error: 'text_too_long' });
  });

  it('devuelve 409 ante escritura concurrente', async () => {
    const sessions = new MemorySessions();
    sessions.failNext = true;
    app = await appWith({ sessions });
    const response = await app.inject({
      method: 'POST',
      url: `/worlds/${WORLD}/npcs/${NPC}/dialogue`,
      headers: { ...auth(), 'content-type': 'application/json' },
      payload: { text: 'hola' },
    });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: 'dialogue_conflict' });
  });

  it('oculta un NPC inactivo o inexistente', async () => {
    app = await appWith({ factsValue: null });
    const missing = await app.inject({
      method: 'GET',
      url: `/worlds/${WORLD}/npcs/${NPC}/dialogue`,
      headers: auth(),
    });
    expect(missing.statusCode).toBe(404);
    await app.close();
    app = await appWith({ factsValue: facts({ active: false }) });
    const inactive = await app.inject({
      method: 'GET',
      url: `/worlds/${WORLD}/npcs/${NPC}/dialogue`,
      headers: auth(),
    });
    expect(inactive.statusCode).toBe(409);
    expect(inactive.json()).toEqual({ error: 'npc_inactive' });
  });
});
