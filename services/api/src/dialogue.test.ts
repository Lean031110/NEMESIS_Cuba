import { expect, it, vi } from 'vitest';
import { DialogueService, simulatedDialogue } from './dialogue.js';

it('aísla conversaciones, caduca memoria y solo entrega contexto anónimo', async () => {
  let now = 0;
  const choose = vi.fn(async ({ returning }: { returning: boolean }) => Number(returning));
  const chat = new DialogueService({ model: 'fixture', choose }, () => now);
  const ask = (player: string) => chat.respond('world', player, 'npc', 'working');
  const first = await ask('one');
  expect(await ask('one')).not.toEqual(first);
  expect(await ask('two')).toEqual(first);
  expect(choose.mock.calls[0]?.[0]).toEqual({ topic: 'working', returning: false });
  expect(choose).toHaveBeenCalledTimes(2);
  now = 300001;
  expect(await ask('one')).toEqual(first);
  expect(
    await new DialogueService(simulatedDialogue).respond('a', 'b', 'c', 'working'),
  ).not.toEqual(first);
});

it('comparte variantes y acota la concurrencia entre actividades', async () => {
  let active = 0,
    peak = 0;
  const choose = vi.fn(async () => {
    peak = Math.max(peak, ++active);
    await new Promise((resolve) => setTimeout(resolve, 5));
    active--;
    return 1;
  });
  const chat = new DialogueService({ model: 'fixture', choose });
  await Promise.all(
    ['working', 'working', 'resting', 'eating', 'idle'].map((a, i) =>
      chat.respond('w', String(i), 'n', a),
    ),
  );
  expect(peak).toBe(2);
  expect(choose).toHaveBeenCalledTimes(4);
});

it('rechaza efectos del proveedor, abre el circuito y recupera tras el enfriamiento', async () => {
  let now = 0;
  const choose = vi.fn(async (): Promise<unknown> => ({ money: 500 }));
  const chat = new DialogueService({ model: 'fixture', choose }, () => now);
  const ask = () => chat.respond('w', 'p', 'n', 'idle');
  for (let i = 0; i < 4; i++) expect(await ask()).toEqual({ text: '¡Hola!' });
  expect(choose).toHaveBeenCalledTimes(3);
  now = 30001;
  choose.mockResolvedValueOnce(1);
  expect(await ask()).toEqual({ text: '¡Qué bueno verte!' });
});

it('aborta ambos intentos lentos y devuelve texto local', async () => {
  vi.useFakeTimers();
  try {
    const aborted = vi.fn();
    const chat = new DialogueService({
      model: 'slow',
      choose: (_context, signal) => new Promise(() => signal.addEventListener('abort', aborted)),
    });
    const response = chat.respond('world', 'player', 'npc', 'working');
    await vi.advanceTimersByTimeAsync(501);
    expect(await response).toEqual({ text: 'Ahora estoy trabajando.' });
    expect(aborted).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});

it('no acumula llamadas aunque el adaptador ignore la cancelación', async () => {
  vi.useFakeTimers();
  try {
    const choose = vi.fn(() => new Promise<never>(() => {}));
    const service = new DialogueService({ model: 'blocked', choose });
    const requests = Array.from({ length: 100 }, (_, i) =>
      service.respond('w', String(i), 'n', ['resting', 'working', 'idle', 'eating'][i % 4]!),
    );
    await vi.advanceTimersByTimeAsync(1500);
    expect(await Promise.all(requests)).toHaveLength(100);
    expect(choose).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});
