import { describe, expect, it } from 'vitest';
import { MEMORY_WINDOW, decodeMemoryState, emptyMemory, updateMemory } from '../src/index.js';

const NOW = 1_700_000_000_000;

describe('memoria conversacional acotada', () => {
  it('empieza vacía y sin lastOptions', () => {
    const memory = emptyMemory(NOW);
    expect(memory.turnIndex).toBe(0);
    expect(memory.recentIntentIds).toEqual([]);
    expect(memory.lastOptions).toEqual([]);
    expect(memory.startedAtMs).toBe(NOW);
  });

  it('conserva una ventana corta, ordenada de más reciente a más antiguo', () => {
    let memory = emptyMemory(NOW);
    for (let index = 0; index < MEMORY_WINDOW + 4; index += 1) {
      memory = updateMemory(memory, {
        intentId: `intent-${index}`,
        nodeId: `node-${index}`,
        variantId: `variant-${index}`,
        topic: 'tema',
        flags: [],
        options: [],
        source: 'text',
        nowMs: NOW + index,
      });
    }
    expect(memory.recentIntentIds).toHaveLength(MEMORY_WINDOW);
    expect(memory.recentIntentIds[0]).toBe(`intent-${MEMORY_WINDOW + 3}`);
    expect(memory.turnIndex).toBe(MEMORY_WINDOW + 4);
  });

  it('registra banderas con el turno en que ocurrieron', () => {
    const memory = updateMemory(emptyMemory(NOW), {
      intentId: 'social.invitation',
      nodeId: 'node',
      variantId: 'variant',
      topic: 'relacion',
      flags: ['marta_invited'],
      options: [],
      source: 'text',
      nowMs: NOW,
    });
    expect(memory.flags['marta_invited']).toBe(1);
  });

  it('decodifica un estado corrupto sin romper la conversación', () => {
    const corrupted = decodeMemoryState(
      {
        turnIndex: -5,
        recentIntentIds: 'no-es-lista',
        visitedIntentCounts: { x: -1, y: 3, z: 'mucho' },
        flags: { ok: true, mal: { nested: 1 } },
        lastOptions: [{ id: 1 }, { id: 'a', label: 'A', intentId: 'npc.identity' }],
      },
      NOW,
    );
    expect(corrupted.turnIndex).toBe(0);
    expect(corrupted.recentIntentIds).toEqual([]);
    expect(corrupted.visitedIntentCounts).toEqual({ y: 3 });
    expect(corrupted.flags).toEqual({ ok: true });
    expect(corrupted.lastOptions).toHaveLength(1);
    expect(corrupted.startedAtMs).toBe(NOW);
  });

  it('limita banderas para no crecer sin control', () => {
    let memory = emptyMemory(NOW);
    for (let index = 0; index < 40; index += 1) {
      memory = updateMemory(memory, {
        intentId: null,
        nodeId: null,
        variantId: null,
        topic: null,
        flags: [`flag-${index}`],
        options: [],
        source: 'fallback',
        nowMs: NOW + index,
      });
    }
    expect(Object.keys(memory.flags).length).toBeLessThanOrEqual(24);
    expect(memory.flags['flag-39']).toBeDefined();
  });
});
