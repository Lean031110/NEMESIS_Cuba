import { afterEach, describe, expect, it, vi } from 'vitest';
import { PhoneApi } from './phoneApi';

function response(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('PhoneApi — sesión', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('notifica una sola vez un 401 y conserva el error', async () => {
    const onUnauthorized = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => response(401, { error: 'unauthenticated' })),
    );
    const api = new PhoneApi({
      worldId: 'cuba',
      characterId: 'character-1',
      onUnauthorized,
    });

    await expect(api.conversations()).rejects.toMatchObject({ status: 401 });
    await expect(api.wallet()).rejects.toMatchObject({ status: 401 });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('un 401 del barrio activa onUnauthorized y conserva el error original', async () => {
    const onUnauthorized = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => response(401, { error: 'unauthenticated' })),
    );
    const api = new PhoneApi({
      worldId: 'cuba',
      characterId: 'character-1',
      onUnauthorized,
    });

    await expect(api.neighborhood()).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
      code: 'unauthenticated',
    });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('varias solicitudes en vuelo con 401 notifican una sola vez', async () => {
    const onUnauthorized = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => response(401, { error: 'unauthenticated' })),
    );
    const api = new PhoneApi({
      worldId: 'cuba',
      characterId: 'character-1',
      onUnauthorized,
    });

    const results = await Promise.allSettled([
      api.neighborhood(),
      api.clock(),
      api.wallet(),
      api.conversations(),
    ]);
    expect(results.every((result) => result.status === 'rejected')).toBe(true);
    for (const result of results) {
      expect(result).toMatchObject({
        status: 'rejected',
        reason: { status: 401, code: 'unauthenticated' },
      });
    }
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('un 401 posterior no vuelve a cerrar una sesión ya invalidada', async () => {
    const onUnauthorized = vi.fn();
    let status = 401;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => response(status, { error: status === 401 ? 'unauthenticated' : 'ok' })),
    );
    const api = new PhoneApi({
      worldId: 'cuba',
      characterId: 'character-1',
      onUnauthorized,
    });

    await expect(api.neighborhood()).rejects.toMatchObject({ status: 401 });
    status = 200;
    await expect(api.clock()).resolves.toEqual({ error: 'ok' });
    status = 401;
    await expect(api.life()).rejects.toMatchObject({ status: 401 });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('no cierra la sesión ante 403, 409, 429 ni errores de red', async () => {
    const onUnauthorized = vi.fn();
    const statuses = [403, 409, 429];
    for (const status of statuses) {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => response(status, { error: 'denied' })),
      );
      const api = new PhoneApi({
        worldId: 'cuba',
        characterId: 'character-1',
        onUnauthorized,
      });
      await expect(api.inventory()).rejects.toMatchObject({ status });
      await expect(api.neighborhood()).rejects.toMatchObject({ status });
    }
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('network');
      }),
    );
    const api = new PhoneApi({
      worldId: 'cuba',
      characterId: 'character-1',
      onUnauthorized,
    });
    await expect(api.life()).rejects.toMatchObject({ status: 0 });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });
});
