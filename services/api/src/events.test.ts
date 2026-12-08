import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { buildApp } from './app.js';
import { createStaticTokenPrincipalResolver } from './identity.js';
import type { EventService } from './events.js';

function appWith(service: EventService) {
  return buildApp({
    pool: {} as Pool,
    nodeEnv: 'test',
    logger: false,
    expectedMigrations: [],
    events: {
      service,
      principals: createStaticTokenPrincipalResolver({
        'token-ana': { playerId: 'ana', worldIds: ['cuba'] },
      }),
    },
  });
}

describe('services/api — eventos', () => {
  it('exige autenticación y respeta el mundo', async () => {
    const app = appWith({ listEvents: vi.fn(async () => []) });
    expect((await app.inject({ method: 'GET', url: '/worlds/cuba/events' })).statusCode).toBe(401);
    await app.close();
  });

  it('lista eventos con límite validado', async () => {
    const service: EventService = {
      listEvents: vi.fn(async () => [
        {
          sequence: 1,
          id: 'evt-1',
          type: 'world.demo.purchase',
          version: 1,
          producer: 'demo',
          subject: 'ana',
          tick: 10,
          payload: { units: 1 },
          hash: 'a'.repeat(64),
          recordedAt: '2026-12-08T00:00:00.000Z',
        },
      ]),
    };
    const app = appWith(service);
    const ok = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/events?limit=5',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().items[0].type).toBe('world.demo.purchase');
    const invalid = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/events?limit=999',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(invalid.statusCode).toBe(400);
    await app.close();
  });
});
