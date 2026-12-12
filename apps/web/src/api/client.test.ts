import { describe, expect, it } from 'vitest';
import { ApiClient } from './client';

interface Call {
  readonly url: string;
  readonly init: RequestInit;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function harness(
  responder: (call: Call) => Response | Promise<Response>,
  csrf: string | null = null,
) {
  const calls: Call[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const call: Call = { url: String(input), init: init ?? {} };
    calls.push(call);
    return responder(call);
  };
  const client = new ApiClient({
    baseUrl: 'https://api.test/',
    fetchImpl,
    csrfToken: () => csrf,
  });
  return { client, calls };
}

describe('api — cliente HTTP compartido', () => {
  it('GET devuelve el JSON tipado y usa credenciales del mismo origen', async () => {
    const { client, calls } = harness(() => jsonResponse({ worldId: 'w1', energy: 80 }));

    const result = await client.request<{ worldId: string; energy: number }>('/life');

    expect(result).toEqual({ ok: true, data: { worldId: 'w1', energy: 80 } });
    expect(calls[0]?.url).toBe('https://api.test/life');
    expect(calls[0]?.init.credentials).toBe('same-origin');
    expect(calls[0]?.init.headers).toMatchObject({ accept: 'application/json' });
    expect((calls[0]?.init.headers as Record<string, string>)['x-csrf-token']).toBeUndefined();
  });

  it('POST serializa el cuerpo y añade CSRF, idempotencia y versión', async () => {
    const { client, calls } = harness(() => jsonResponse({ ok: true }), 'csrf-123');

    await client.request('/movement', {
      method: 'POST',
      body: { direction: 'east' },
      idempotencyKey: 'key-1',
      ifMatch: '"7"',
    });

    const headers = calls[0]?.init.headers as Record<string, string>;
    expect(calls[0]?.init.method).toBe('POST');
    expect(calls[0]?.init.body).toBe(JSON.stringify({ direction: 'east' }));
    expect(headers['content-type']).toBe('application/json');
    expect(headers['x-csrf-token']).toBe('csrf-123');
    expect(headers['idempotency-key']).toBe('key-1');
    expect(headers['if-match']).toBe('"7"');
  });

  it('también envía CSRF en DELETE', async () => {
    const { client, calls } = harness(() => new Response(null, { status: 204 }), 'csrf-456');

    const result = await client.request('/session/device', { method: 'DELETE' });

    expect(result).toEqual({ ok: true, data: undefined });
    const headers = calls[0]?.init.headers as Record<string, string>;
    expect(headers['x-csrf-token']).toBe('csrf-456');
  });

  it('traduce un error de API conservando estado, código y motivo', async () => {
    const { client } = harness(() =>
      jsonResponse({ error: 'insufficient_funds', reason: 'saldo insuficiente' }, 409),
    );

    const result = await client.request('/purchase', { method: 'POST', body: {} });

    expect(result).toEqual({
      ok: false,
      status: 409,
      error: 'insufficient_funds',
      reason: 'saldo insuficiente',
    });
  });

  it('un 204 sin cuerpo es éxito y no intenta leer JSON', async () => {
    const { client } = harness(() => new Response(null, { status: 204 }));

    const result = await client.request<void>('/logout', { method: 'POST' });

    expect(result).toEqual({ ok: true, data: undefined });
  });

  it('una caída de red se declara como transporte, no como éxito', async () => {
    const { client } = harness(() => {
      throw new Error('network down');
    });

    const result = await client.request('/life');

    expect(result).toEqual({ ok: false, status: 0, error: 'transport' });
  });

  it('una respuesta 200 que no es JSON no se presenta como dato válido', async () => {
    const { client } = harness(
      () =>
        new Response('<html>proxy</html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        }),
    );

    const result = await client.request('/life');

    expect(result).toEqual({ ok: false, status: 200, error: 'invalid_response' });
  });

  it('propaga la cancelación sin convertirla en dato', async () => {
    const controller = new AbortController();
    controller.abort();
    const { client } = harness(() => {
      throw new DOMException('aborted', 'AbortError');
    });

    const result = await client.request('/life', { signal: controller.signal });

    expect(result).toEqual({ ok: false, status: 0, error: 'cancelled' });
  });

  it('el timeout incluye el cuerpo aunque ya llegaron las cabeceras', async () => {
    const client = new ApiClient({
      timeoutMs: 10,
      fetchImpl: async (_url, init) => {
        const stream = new ReadableStream<Uint8Array>({
          start(s) {
            s.enqueue(new TextEncoder().encode('{"pending":'));
            init?.signal?.addEventListener(
              'abort',
              () => s.error(new DOMException('aborted', 'AbortError')),
              { once: true },
            );
          },
        });
        return new Response(stream);
      },
    });
    expect(await client.request('/slow')).toEqual({ ok: false, status: 0, error: 'timeout' });
  });

  it('distingue un timeout de una cancelación voluntaria', async () => {
    const pending: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        const signal = init?.signal;
        if (signal?.aborted === true) {
          reject(new DOMException('aborted', 'AbortError'));
          return;
        }
        signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), {
          once: true,
        });
      });
    const client = new ApiClient({ fetchImpl: pending, timeoutMs: 5 });

    const result = await client.request('/life');

    expect(result).toEqual({ ok: false, status: 0, error: 'timeout' });
  });

  it('cancela una petición en curso al abortar la señal externa', async () => {
    const controller = new AbortController();
    const pending: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener(
          'abort',
          () => reject(new DOMException('aborted', 'AbortError')),
          { once: true },
        );
      });
    const client = new ApiClient({ fetchImpl: pending, timeoutMs: 0 });

    const request = client.request('/life', { signal: controller.signal });
    controller.abort();
    const result = await request;

    expect(result).toEqual({ ok: false, status: 0, error: 'cancelled' });
  });

  it('un validador de respuesta convierte una forma inesperada en invalid_response', async () => {
    const { client } = harness(() => jsonResponse({ worldId: 'w1' }));

    const result = await client.request('/life', {
      parse: (body) => {
        const value = body as { energy?: unknown };
        if (typeof value.energy !== 'number') {
          throw new Error('falta energy');
        }
        return value;
      },
    });

    expect(result).toEqual({ ok: false, status: 200, error: 'invalid_response' });
  });

  it('un validador correcto devuelve el dato tipado', async () => {
    const { client } = harness(() => jsonResponse({ worldId: 'w1', energy: 80 }));

    const result = await client.request<{ worldId: string; energy: number }>('/life', {
      parse: (body) => {
        const value = body as { worldId: string; energy: number };
        return { worldId: value.worldId, energy: value.energy };
      },
    });

    expect(result).toEqual({ ok: true, data: { worldId: 'w1', energy: 80 } });
  });
});
