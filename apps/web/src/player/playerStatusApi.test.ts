import { describe, expect, it } from 'vitest';
import { ApiClient } from '../api/client';
import { HttpPlayerStatusApi } from './playerStatusApi';

const life = {
  worldId: 'nemesis-cuba',
  characterId: 'char-1',
  energy: 65,
  hunger: 92,
  mood: 'bien',
  siesta: null,
  timeOffsetMs: 0,
  siestaWorldStartMs: null,
  version: 3,
  updatedAtMs: 1_796_737_000_000,
  worldTimeMs: 1_796_737_000_000,
};

const wallet = {
  worldId: 'nemesis-cuba',
  characterId: 'char-1',
  balances: { CUP: 12_600, NEM: 0, 'CUP-R': 0 },
};

const clock = {
  worldId: 'nemesis-cuba',
  worldTimeMs: 1_796_737_000_000,
  tick: 42,
  tickMs: 1_000,
  paused: false,
  pausedAtMs: null,
  pauseReason: null,
  version: 1,
};

function clientFor(
  responder: (url: string) => Response,
  calls: string[] = [],
): HttpPlayerStatusApi {
  const fetchImpl: typeof fetch = async (input) => {
    const url = String(input);
    calls.push(url);
    return responder(url);
  };
  return new HttpPlayerStatusApi(new ApiClient({ baseUrl: '', fetchImpl }));
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('player — carga del estado del jugador', () => {
  it('consulta vida, cartera y reloj del mundo autenticado', async () => {
    const calls: string[] = [];
    const api = clientFor((url) => {
      if (url.endsWith('/life')) return json(life);
      if (url.endsWith('/economy/me')) return json(wallet);
      if (url.endsWith('/world-clock')) return json(clock);
      return json({ error: 'not_found' }, 404);
    }, calls);

    const result = await api.load('nemesis-cuba', new AbortController().signal);

    expect(result.life).toEqual({ ok: true, data: life });
    expect(result.wallet).toEqual({ ok: true, data: wallet });
    expect(result.clock).toEqual({ ok: true, data: clock });
    expect(calls.sort()).toEqual([
      '/worlds/nemesis-cuba/economy/me',
      '/worlds/nemesis-cuba/players/me/life',
      '/worlds/nemesis-cuba/world-clock',
    ]);
  });

  it('una sección caída no oculta las demás', async () => {
    const api = clientFor((url) => {
      if (url.endsWith('/life')) return json({ error: 'unauthenticated' }, 401);
      if (url.endsWith('/economy/me')) return json(wallet);
      return json(clock);
    });

    const result = await api.load('nemesis-cuba', new AbortController().signal);

    expect(result.life).toMatchObject({ ok: false, status: 401, error: 'unauthenticated' });
    expect(result.wallet.ok).toBe(true);
    expect(result.clock.ok).toBe(true);
  });

  it('una respuesta con forma inválida no se presenta como estado del jugador', async () => {
    const api = clientFor((url) => {
      if (url.endsWith('/life')) return json({ ...life, energy: 'alta' });
      if (url.endsWith('/economy/me')) return json(wallet);
      return json(clock);
    });

    const result = await api.load('nemesis-cuba', new AbortController().signal);

    expect(result.life).toEqual({ ok: false, status: 200, error: 'invalid_response' });
    expect(result.wallet.ok).toBe(true);
    expect(result.clock.ok).toBe(true);
  });

  it('codifica el identificador de mundo en la ruta', async () => {
    const calls: string[] = [];
    const api = clientFor(() => json(life), calls);

    await api.load('mundo con espacios', new AbortController().signal);

    expect(calls[0]).toContain('/worlds/mundo%20con%20espacios/');
  });
});
