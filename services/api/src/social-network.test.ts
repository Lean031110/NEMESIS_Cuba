import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { buildApp } from './app.js';
import { createStaticTokenPrincipalResolver } from './identity.js';
import type { SocialNetworkService } from './social-network.js';

function fakeService(): SocialNetworkService {
  return {
    searchPlayers: vi.fn(async () => []),
    sendFriendRequest: vi.fn(async () => ({
      requestId: '00000000-0000-4000-8000-000000000001',
      worldId: 'cuba',
      fromId: 'ana',
      toId: 'luis',
      status: 'pending',
      message: null,
      version: 1,
      createdAt: '2026-12-08T00:00:00.000Z',
      updatedAt: '2026-12-08T00:00:00.000Z',
    })),
  } as unknown as SocialNetworkService;
}

function appWith(service: SocialNetworkService) {
  return buildApp({
    pool: {} as Pool,
    nodeEnv: 'test',
    logger: false,
    expectedMigrations: [],
    socialNetwork: {
      service,
      principals: createStaticTokenPrincipalResolver({
        'token-ana': { playerId: 'ana', worldIds: ['cuba'] },
      }),
      now: () => 1_000,
    },
  });
}

const TARGET = '00000000-0000-4000-8000-000000000002';

describe('services/api — red social', () => {
  it('acepta una solicitud sin mensaje opcional', async () => {
    const service = fakeService();
    const app = appWith(service);
    const response = await app.inject({
      method: 'POST',
      url: '/worlds/cuba/players/me/friend-requests',
      headers: { authorization: 'Bearer token-ana' },
      payload: { targetId: TARGET },
    });
    expect(response.statusCode).toBe(201);
    expect(service.sendFriendRequest).toHaveBeenCalledWith(
      'cuba',
      'ana',
      TARGET,
      undefined,
      expect.objectContaining({ action: 'social.friend_request.send', subject: TARGET }),
    );
    await app.close();
  });

  it('rechaza un mensaje presente pero inválido', async () => {
    const service = fakeService();
    const app = appWith(service);
    const response = await app.inject({
      method: 'POST',
      url: '/worlds/cuba/players/me/friend-requests',
      headers: { authorization: 'Bearer token-ana' },
      payload: { targetId: TARGET, message: 'x'.repeat(281) },
    });
    expect(response.statusCode).toBe(400);
    expect(service.sendFriendRequest).not.toHaveBeenCalled();
    await app.close();
  });

  it('no consume cuota con solicitudes inválidas', async () => {
    const service = fakeService();
    const app = appWith(service);
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const invalid = await app.inject({
        method: 'GET',
        url: '/worlds/cuba/players/search?q=x',
        headers: { authorization: 'Bearer token-ana' },
      });
      expect(invalid.statusCode).toBe(400);
    }
    const valid = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/players/search?q=lu',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(valid.statusCode).toBe(200);
    expect(service.searchPlayers).toHaveBeenCalledTimes(1);
    await app.close();
  });

  it('rechaza parámetros de búsqueda no textuales sin romper', async () => {
    const service = fakeService();
    const app = appWith(service);
    const duplicated = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/players/search?q=lu&q=is',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(duplicated.statusCode).toBe(400);
    const badLimit = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/players/search?q=lu&limit=abc',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(badLimit.statusCode).toBe(400);
    expect(service.searchPlayers).not.toHaveBeenCalled();
    await app.close();
  });

  it('limita la búsqueda por jugador', async () => {
    const service = fakeService();
    const app = appWith(service);
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const response = await app.inject({
        method: 'GET',
        url: '/worlds/cuba/players/search?q=lu',
        headers: { authorization: 'Bearer token-ana' },
      });
      expect(response.statusCode).toBe(200);
    }
    const limited = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/players/search?q=lu',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(limited.statusCode).toBe(429);
    expect(limited.json().error).toBe('rate_limited');
    await app.close();
  });
});
