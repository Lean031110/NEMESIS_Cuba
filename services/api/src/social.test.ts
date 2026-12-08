import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { buildApp } from './app.js';
import { createStaticTokenPrincipalResolver } from './identity.js';
import type { SocialService } from './social.js';
import type { RelationshipView } from '@nemesis/game-store';

const RELATION: RelationshipView = {
  worldId: 'cuba',
  ownerId: 'ana',
  targetId: 'luis',
  kind: 'friend',
  version: 1,
  createdAt: '2026-12-08T00:00:00.000Z',
  updatedAt: '2026-12-08T00:00:00.000Z',
};

function fakeService(): SocialService {
  return {
    listRelationships: vi.fn(async () => [RELATION]),
    upsertRelationship: vi.fn(async () => RELATION),
    removeRelationship: vi.fn(async () => true),
  };
}

function appWith(service: SocialService) {
  return buildApp({
    pool: {} as Pool,
    nodeEnv: 'test',
    logger: false,
    expectedMigrations: [],
    social: {
      service,
      principals: createStaticTokenPrincipalResolver({
        'token-ana': { playerId: 'ana', worldIds: ['cuba'] },
      }),
    },
  });
}

describe('services/api — social', () => {
  it('exige autenticación', async () => {
    const app = appWith(fakeService());
    expect(
      (await app.inject({ method: 'GET', url: '/worlds/cuba/players/me/relationships' }))
        .statusCode,
    ).toBe(401);
    await app.close();
  });

  it('lista y crea relaciones del personaje autenticado', async () => {
    const service = fakeService();
    const app = appWith(service);
    const list = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/players/me/relationships',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(list.statusCode).toBe(200);
    const created = await app.inject({
      method: 'PUT',
      url: '/worlds/cuba/players/me/relationships/luis',
      headers: { authorization: 'Bearer token-ana' },
      payload: { kind: 'friend' },
    });
    expect(created.statusCode).toBe(200);
    expect(service.upsertRelationship).toHaveBeenCalledWith(
      'cuba',
      'ana',
      'luis',
      'friend',
      expect.objectContaining({ action: 'social.relationship.upsert', subject: 'luis' }),
    );
    await app.close();
  });

  it('elimina una relación', async () => {
    const service = fakeService();
    const app = appWith(service);
    const removed = await app.inject({
      method: 'DELETE',
      url: '/worlds/cuba/players/me/relationships/luis?kind=friend',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(removed.statusCode).toBe(200);
    expect(removed.json().removed).toBe(true);
    await app.close();
  });

  it('rechaza tipos inválidos y autorrelación', async () => {
    const service = fakeService();
    const app = appWith(service);
    const invalid = await app.inject({
      method: 'PUT',
      url: '/worlds/cuba/players/me/relationships/luis',
      headers: { authorization: 'Bearer token-ana' },
      payload: { kind: 'enemy' },
    });
    expect(invalid.statusCode).toBe(400);
    service.upsertRelationship = vi.fn(async () => {
      const error = new Error('self') as Error & { code: string };
      error.code = 'relationship_self';
      throw error;
    });
    const self = await app.inject({
      method: 'PUT',
      url: '/worlds/cuba/players/me/relationships/ana',
      headers: { authorization: 'Bearer token-ana' },
      payload: { kind: 'friend' },
    });
    expect(self.statusCode).toBe(400);
    await app.close();
  });
});
