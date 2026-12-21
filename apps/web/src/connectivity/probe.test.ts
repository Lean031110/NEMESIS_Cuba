import { afterEach, describe, expect, it, vi } from 'vitest';
import { createReadinessProbe, READINESS_PATH } from './probe';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function signal(): AbortSignal {
  return new AbortController().signal;
}

afterEach(() => vi.useRealTimers());

describe('connectivity — sonda /ready', () => {
  it('usa el endpoint real /ready con credenciales del mismo origen y sin caché', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl: typeof fetch = async (input, init) => {
      calls.push({ url: String(input), init: init ?? {} });
      return json({ status: 'ready' });
    };
    const probe = createReadinessProbe({ baseUrl: 'https://api.test/', fetchImpl });

    await expect(probe(signal())).resolves.toBe('online');
    expect(calls[0]?.url).toBe(`https://api.test${READINESS_PATH}`);
    expect(calls[0]?.init).toMatchObject({
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
    });
  });

  it('distingue ready, not_ready de la API y respuestas no JSON', async () => {
    await expect(
      createReadinessProbe({ fetchImpl: async () => json({ status: 'not_ready' }, 503) })(signal()),
    ).resolves.toBe('not_ready');
    await expect(
      createReadinessProbe({ fetchImpl: async () => json({ status: 'starting' }) })(signal()),
    ).resolves.toBe('not_ready');
    await expect(
      createReadinessProbe({
        fetchImpl: async () => new Response('<html>proxy</html>', { status: 200 }),
      })(signal()),
    ).resolves.toBe('not_ready');
  });

  it('401, 403, 404 y 429 no se confunden con pérdida de conexión', async () => {
    for (const status of [401, 403, 404, 409, 429]) {
      const probe = createReadinessProbe({ fetchImpl: async () => json({ error: 'x' }, status) });
      await expect(probe(signal())).resolves.toBe('not_ready');
    }
  });

  it('502/504 son API inalcanzable; 500/503 son servicio no preparado', async () => {
    await expect(
      createReadinessProbe({ fetchImpl: async () => json({}, 502) })(signal()),
    ).resolves.toBe('unreachable');
    await expect(
      createReadinessProbe({ fetchImpl: async () => json({}, 500) })(signal()),
    ).resolves.toBe('not_ready');
  });

  it('un error de red es unreachable y un timeout es timeout', async () => {
    await expect(
      createReadinessProbe({
        fetchImpl: async () => {
          throw new TypeError('network');
        },
      })(signal()),
    ).resolves.toBe('unreachable');

    vi.useFakeTimers();
    const pending: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener(
          'abort',
          () => reject(new DOMException('aborted', 'AbortError')),
          { once: true },
        );
      });
    const probe = createReadinessProbe({ fetchImpl: pending, timeoutMs: 1_000 });
    const result = probe(signal());
    await vi.advanceTimersByTimeAsync(1_001);
    await expect(result).resolves.toBe('timeout');
  });
});
