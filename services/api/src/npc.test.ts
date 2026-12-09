import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { buildApp } from './app.js';
import { StaticAdminResolver } from './admin.js';
import { createStaticTokenPrincipalResolver } from './identity.js';
import type { NpcService } from './npc.js';
import type { NpcAgentView, NpcPublicView } from '@nemesis/game-store';

const PUBLIC: NpcPublicView = {
  npcId: 'npc-1',
  displayName: 'Vecino',
  locationId: 'havana-centro',
  positionX: 2_000,
  positionY: 2_000,
  activityKind: 'resting',
  activityLabel: 'Descansando',
  activityStartedMs: 1_000,
  activityEndsMs: 2_000,
  routineId: 'routine-v1',
  routineVersion: 1,
  simulationLevel: 'detailed',
  visible: true,
  updatedAtMs: 1_000,
};

const AGENT: NpcAgentView = {
  worldId: 'cuba',
  npcId: 'npc-1',
  displayName: 'Vecino',
  locationId: 'havana-centro',
  state: {
    npcId: 'npc-1',
    locationId: 'havana-centro',
    needs: [
      { key: 'energy', value: 20, weight: 1 },
      { key: 'hunger', value: 20, weight: 1 },
    ],
    mood: 50,
    goals: [],
    memory: [],
    cooldownUntilMs: {},
  },
  policyVersion: 'npc-v1',
  active: true,
  version: 1,
  updatedAtMs: 1_000,
};

function fakeService(): NpcService {
  return {
    listNpcs: vi.fn(async () => [AGENT]),
    listPublic: vi.fn(async () => [PUBLIC]),
    getNpc: vi.fn(async () => AGENT),
    getPublic: vi.fn(async () => PUBLIC),
    upsertNpc: vi.fn(async () => AGENT),
    decideNpc: vi.fn(async () => ({
      decision: {
        npcId: 'npc-1',
        actionId: 'rest',
        score: 1,
        reason: 'energía baja',
        policyVersion: 'npc-v1',
        considered: [],
      },
      agent: AGENT,
    })),
    applyNpcAction: vi.fn(async () => ({ ...AGENT, version: 2 })),
    listNpcDecisions: vi.fn(async () => []),
  };
}

function appWith(service: NpcService) {
  return buildApp({
    pool: {} as Pool,
    nodeEnv: 'test',
    logger: false,
    expectedMigrations: [],
    npc: {
      service,
      principals: createStaticTokenPrincipalResolver({
        'token-ana': { playerId: 'ana', worldIds: ['cuba'] },
        'token-otro': { playerId: 'otro', worldIds: ['otro'] },
      }),
      admins: new StaticAdminResolver({ 'admin-token': 'admin' }),
      now: () => 1_000,
    },
  });
}

describe('services/api — NPC', () => {
  it('lista y obtiene NPC con autenticación', async () => {
    const app = appWith(fakeService());
    const list = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/npcs',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(list.statusCode).toBe(200);
    expect(list.json().items[0].npcId).toBe('npc-1');
    const one = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/npcs/npc-1',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(one.statusCode).toBe(200);
    expect(one.json().displayName).toBe('Vecino');
    await app.close();
  });

  it('la lista pública no expone estado interno ni objetivos', async () => {
    const app = appWith(fakeService());
    const list = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/npcs',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(list.statusCode).toBe(200);
    expect(list.json().items[0]).toMatchObject({ npcId: 'npc-1', activityLabel: 'Descansando' });
    expect(list.json().items[0].state).toBeUndefined();
    expect(list.body).not.toContain('goals');
    const one = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/npcs/npc-1',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(one.statusCode).toBe(200);
    expect(one.json().state).toBeUndefined();
    expect(one.body).not.toContain('goals');
    await app.close();
  });

  it('rechaza mundo ajeno y falta de autenticación', async () => {
    const app = appWith(fakeService());
    expect((await app.inject({ method: 'GET', url: '/worlds/cuba/npcs' })).statusCode).toBe(401);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/worlds/cuba/npcs',
          headers: { authorization: 'Bearer token-otro' },
        })
      ).statusCode,
    ).toBe(403);
    await app.close();
  });

  it('la administración de NPC exige token', async () => {
    const service = fakeService();
    const app = appWith(service);
    const denied = await app.inject({
      method: 'PUT',
      url: '/worlds/cuba/admin/npcs/npc-1',
      payload: { displayName: 'Vecino', state: AGENT.state },
    });
    expect(denied.statusCode).toBe(403);
    const ok = await app.inject({
      method: 'PUT',
      url: '/worlds/cuba/admin/npcs/npc-1',
      headers: { authorization: 'Bearer admin-token' },
      payload: { displayName: 'Vecino', state: AGENT.state },
    });
    expect(ok.statusCode).toBe(200);
    expect(service.upsertNpc).toHaveBeenCalled();
    await app.close();
  });

  it('decide y aplica acciones por administración', async () => {
    const app = appWith(fakeService());
    const decision = await app.inject({
      method: 'POST',
      url: '/worlds/cuba/admin/npcs/npc-1/decide',
      headers: { authorization: 'Bearer admin-token' },
      payload: {
        perception: {
          nowMs: 1_000,
          locationId: 'havana-centro',
          availableActions: [],
          nearbyNpcIds: [],
          moneyMinor: 0,
        },
      },
    });
    expect(decision.statusCode).toBe(200);
    expect(decision.json().decision.actionId).toBe('rest');
    const applied = await app.inject({
      method: 'POST',
      url: '/worlds/cuba/admin/npcs/npc-1/apply',
      headers: { authorization: 'Bearer admin-token' },
      payload: {
        action: { id: 'rest', kind: 'rest', durationMinutes: 30, effects: { energy: 30 } },
      },
    });
    expect(applied.statusCode).toBe(200);
    expect(applied.json().version).toBe(2);
    await app.close();
  });

  it('lista decisiones con límite validado', async () => {
    const app = appWith(fakeService());
    const invalid = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/admin/npcs/npc-1/decisions?limit=999',
      headers: { authorization: 'Bearer admin-token' },
    });
    expect(invalid.statusCode).toBe(400);
    const ok = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/admin/npcs/npc-1/decisions?limit=5',
      headers: { authorization: 'Bearer admin-token' },
    });
    expect(ok.statusCode).toBe(200);
    await app.close();
  });
});
