import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { buildApp } from './app.js';
import { StaticAdminResolver } from './admin.js';
import { createStaticTokenPrincipalResolver } from './identity.js';
import type { MissionService } from './missions.js';
import type { MissionClaimView, MissionDefinition, MissionProgressView } from '@nemesis/game-store';

const MISSION: MissionDefinition = {
  worldId: 'cuba',
  missionId: 'primera-compra',
  title: 'Primera compra',
  description: 'Compra un producto en el mercado estatal',
  condition: { type: 'purchase_count', min: 1 },
  rewardCupMinor: 500,
  active: true,
  version: 1,
  startsAtMs: null,
  expiresAtMs: null,
};

const PROGRESS: MissionProgressView = {
  ...MISSION,
  current: 1,
  target: 1,
  completed: true,
  availability: 'available',
  available: true,
  claimStatus: 'none',
  journalId: null,
};

function fakeService(): MissionService {
  return {
    listMissions: vi.fn(async () => [PROGRESS]),
    claimMission: vi.fn(async (): Promise<MissionClaimView> => ({
      missionId: MISSION.missionId,
      status: 'paid',
      rewardCupMinor: 500,
      journalId: 'journal-1',
      balances: { CUP: 1_000, NEM: 0, 'CUP-R': 0 },
      replayed: false,
    })),
    listMissionDefinitions: vi.fn(async () => [MISSION]),
    upsertMission: vi.fn(async () => MISSION),
  };
}

function appWith(service: MissionService) {
  return buildApp({
    pool: {} as Pool,
    nodeEnv: 'test',
    logger: false,
    expectedMigrations: [],
    missions: {
      service,
      principals: createStaticTokenPrincipalResolver({
        'token-ana': { playerId: 'ana', worldIds: ['cuba'] },
      }),
      admins: new StaticAdminResolver({ 'admin-token': 'admin' }),
    },
  });
}

describe('services/api — misiones', () => {
  it('lista progreso del personaje autenticado', async () => {
    const app = appWith(fakeService());
    const response = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/players/me/missions',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().items[0].completed).toBe(true);
    await app.close();
  });

  it('reclama una misión completada de forma idempotente', async () => {
    const service = fakeService();
    const app = appWith(service);
    const response = await app.inject({
      method: 'POST',
      url: '/worlds/cuba/players/me/missions/primera-compra/claim',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().rewardCupMinor).toBe(500);
    expect(service.claimMission).toHaveBeenCalledWith('cuba', 'ana', 'primera-compra');
    await app.close();
  });

  it('traduce misión incompleta y no encontrada', async () => {
    const service = fakeService();
    service.claimMission = vi.fn(async () => {
      const error = new Error('no completada') as Error & { code: string };
      error.code = 'mission_not_completed';
      throw error;
    });
    const app = appWith(service);
    const incomplete = await app.inject({
      method: 'POST',
      url: '/worlds/cuba/players/me/missions/primera-compra/claim',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(incomplete.statusCode).toBe(409);
    service.claimMission = vi.fn(async () => {
      const error = new Error('no existe') as Error & { code: string };
      error.code = 'mission_not_found';
      throw error;
    });
    const missing = await app.inject({
      method: 'POST',
      url: '/worlds/cuba/players/me/missions/primera-compra/claim',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(missing.statusCode).toBe(404);
    await app.close();
  });

  it('la administración de misiones exige token', async () => {
    const service = fakeService();
    const app = appWith(service);
    expect(
      (await app.inject({ method: 'GET', url: '/worlds/cuba/admin/missions' })).statusCode,
    ).toBe(403);
    const created = await app.inject({
      method: 'PUT',
      url: '/worlds/cuba/admin/missions/primera-compra',
      headers: { authorization: 'Bearer admin-token' },
      payload: {
        title: 'Primera compra',
        condition: { type: 'purchase_count', min: 1 },
        rewardCupMinor: 500,
      },
    });
    expect(created.statusCode).toBe(200);
    expect(service.upsertMission).toHaveBeenCalled();
    await app.close();
  });

  it('valida las ventanas antes de escribir la misión', async () => {
    const service = fakeService();
    const app = appWith(service);
    const response = await app.inject({
      method: 'PUT',
      url: '/worlds/cuba/admin/missions/primera-compra',
      headers: { authorization: 'Bearer admin-token' },
      payload: {
        title: 'Primera compra',
        condition: { type: 'purchase_count', min: 1 },
        startsAtMs: 200,
        expiresAtMs: 100,
      },
    });
    expect(response.statusCode).toBe(400);
    expect(service.upsertMission).not.toHaveBeenCalled();
    await app.close();
  });

  it('traduce misión programada y caducada a 409', async () => {
    const service = fakeService();
    const app = appWith(service);
    for (const code of ['mission_not_available', 'mission_expired']) {
      service.claimMission = vi.fn(async () => {
        const error = new Error(code) as Error & { code: string };
        error.code = code;
        throw error;
      });
      const response = await app.inject({
        method: 'POST',
        url: '/worlds/cuba/players/me/missions/primera-compra/claim',
        headers: { authorization: 'Bearer token-ana' },
      });
      expect(response.statusCode).toBe(409);
    }
    await app.close();
  });

  it('rechaza recompensas no enteras', async () => {
    const app = appWith(fakeService());
    const response = await app.inject({
      method: 'PUT',
      url: '/worlds/cuba/admin/missions/primera-compra',
      headers: { authorization: 'Bearer admin-token' },
      payload: {
        title: 'Primera compra',
        condition: { type: 'purchase_count', min: 1 },
        rewardCupMinor: 1.5,
      },
    });
    expect(response.statusCode).toBe(400);
    await app.close();
  });
});
