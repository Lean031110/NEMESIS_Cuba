import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../api/client';
import { reportTransportOutcome, subscribeTransportOutcomes } from '../api/transportEvents';
import { ConnectivityMonitor, type MonitorEnvironment } from './index';

function fakeEnvironment() {
  const env: MonitorEnvironment = {
    isOnline: () => true,
    isVisible: () => true,
    onOnline: () => () => undefined,
    onOffline: () => () => undefined,
    onVisibility: () => () => undefined,
  };
  return env;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

async function flush(): Promise<void> {
  for (let index = 0; index < 6; index += 1) await Promise.resolve();
}

afterEach(() => vi.restoreAllMocks());

describe('connectivity — integración con ApiClient', () => {
  it('un 401 o 404 no marca desconexión; un fallo de transporte sí', async () => {
    const outcomes: ('online' | 'unreachable')[] = ['online', 'unreachable', 'online'];
    const client = new ApiClient({
      fetchImpl: async (input) => {
        const url = String(input);
        if (url.endsWith('/missing')) return json({ error: 'not_found' }, 404);
        if (url.endsWith('/denied')) return json({ error: 'unauthenticated' }, 401);
        throw new TypeError('network');
      },
    });
    const monitor = new ConnectivityMonitor({
      probe: async () => outcomes.shift() ?? 'online',
      environment: fakeEnvironment(),
      jitter: () => 0,
    });
    monitor.start();
    await flush();

    await client.request('/denied');
    expect(monitor.getSnapshot().status).toBe('online');
    await client.request('/missing');
    expect(monitor.getSnapshot().status).toBe('online');

    const down = await client.request('/worlds/w/players/me/wallet');
    expect(down).toEqual({ ok: false, status: 0, error: 'transport' });
    expect(monitor.getSnapshot().status).toBe('server_unavailable');
    expect(monitor.getSnapshot().failure).toBe('unreachable');
    monitor.stop();
  });

  it('un timeout y un 503 contribuyen al estado global con categorías distintas', async () => {
    const client = new ApiClient({
      fetchImpl: async (input) => {
        const url = String(input);
        if (url.endsWith('/timeout')) {
          return new Promise<Response>((_resolve, reject) => {
            setTimeout(() => reject(new DOMException('aborted', 'AbortError')), 100);
          });
        }
        return json({ status: 'not_ready' }, 503);
      },
      timeoutMs: 5,
    });
    const monitor = new ConnectivityMonitor({
      probe: async () => 'online',
      environment: fakeEnvironment(),
      subscribeTransport: true,
    });
    monitor.start();
    await flush();

    const timedOut = await client.request('/timeout');
    expect(timedOut).toEqual({ ok: false, status: 0, error: 'timeout' });
    expect(monitor.getSnapshot().status).toBe('server_unavailable');
    expect(monitor.getSnapshot().failure).toBe('timeout');

    await client.request('/ready-ish');
    expect(monitor.getSnapshot().failure).toBe('not_ready');
    monitor.stop();
  });

  it('un error de dominio 409 no altera el estado global', async () => {
    const client = new ApiClient({ fetchImpl: async () => json({ error: 'conflict' }, 409) });
    const monitor = new ConnectivityMonitor({
      probe: async () => 'online',
      environment: fakeEnvironment(),
    });
    monitor.start();
    await flush();
    const result = await client.request('/purchase', { method: 'POST', body: {} });
    expect(result.ok).toBe(false);
    expect(monitor.getSnapshot().status).toBe('online');
    monitor.stop();
  });

  it('el canal de eventos no rompe la petición si un suscriptor falla', () => {
    const unsubscribe = subscribeTransportOutcomes(() => {
      throw new Error('listener roto');
    });
    expect(() => reportTransportOutcome({ kind: 'cancelled' })).not.toThrow();
    unsubscribe();
  });
});
