import { describe, expect, it, vi } from 'vitest';
import { recoverChatBacklog } from './chatBacklog';

interface Item {
  readonly seq: number;
}

function fakeHistory(total: number) {
  return async (afterSeq: number, limit: number) => {
    const start = afterSeq + 1;
    const end = Math.min(total, afterSeq + limit);
    const items = Array.from({ length: Math.max(0, end - start + 1) }, (_, index) => ({
      seq: start + index,
    }));
    return { items, hasMore: end < total };
  };
}

describe('recoverChatBacklog', () => {
  it('recupera 10.500 mensajes sin perder ni duplicar secuencias', async () => {
    const fetchPage = vi.fn(fakeHistory(10_500));
    const seen: number[] = [];
    const result = await recoverChatBacklog<Item>({
      afterSeq: 0,
      fetchPage,
      seqOf: (item) => item.seq,
      onPage: (items) => seen.push(...items.map((item) => item.seq)),
    });
    expect(result).toEqual({ cursor: 10_500, pages: 105, exhaustion: 'complete' });
    expect(seen).toHaveLength(10_500);
    expect(new Set(seen).size).toBe(10_500);
    expect(seen.at(0)).toBe(1);
    expect(seen.at(-1)).toBe(10_500);
  });

  it('reanuda desde un cursor ya confirmado', async () => {
    const seen: number[] = [];
    const result = await recoverChatBacklog<Item>({
      afterSeq: 10_000,
      fetchPage: fakeHistory(10_500),
      seqOf: (item) => item.seq,
      onPage: (items) => seen.push(...items.map((item) => item.seq)),
    });
    expect(result.cursor).toBe(10_500);
    expect(seen).toHaveLength(500);
    expect(seen[0]).toBe(10_001);
  });

  it('se detiene en el límite por ciclo sin declarar el historial completo', async () => {
    const result = await recoverChatBacklog<Item>({
      afterSeq: 0,
      fetchPage: fakeHistory(10_500),
      seqOf: (item) => item.seq,
      onPage: () => undefined,
      maxPages: 20,
    });
    expect(result.exhaustion).toBe('cycle_limit');
    expect(result.pages).toBe(20);
    expect(result.cursor).toBe(2_000);
  });

  it('rechaza un servidor que repite página sin avanzar', async () => {
    await expect(
      recoverChatBacklog<Item>({
        afterSeq: 10,
        fetchPage: async () => ({ items: [{ seq: 10 }], hasMore: true }),
        seqOf: (item) => item.seq,
        onPage: () => undefined,
      }),
    ).rejects.toThrow(/no avanzó/);
  });
});
