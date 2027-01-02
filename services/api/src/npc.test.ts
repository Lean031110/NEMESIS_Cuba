import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { buildApp } from './app.js';
import { StaticAdminResolver } from './admin.js';
import { createStaticTokenPrincipalResolver } from './identity.js';
import type {
  InstitutionPort,
  NarrativePort,
  NpcAutonomyPort,
  NpcHouseholdPort,
  NpcMarketPort,
  NpcSafetyPort,
  NpcService,
  NpcSocialPort,
  NpcStatePort,
} from './npc.js';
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

const INSTITUTION = {
  worldId: 'cuba',
  institutionId: 'bodega-la-esquina',
  placeId: 'bodega-la-esquina',
  name: 'Bodega La Esquina',
  kind: 'bodega',
  description: 'Productos de la canasta',
  active: true,
  memberCount: 1,
  members: [{ npcId: 'npc-1', displayName: 'Vecino', role: 'dependiente', active: true }],
};

function fakeInstitutions(): InstitutionPort {
  return {
    listInstitutions: vi.fn(async () => [INSTITUTION]),
    getInstitution: vi.fn(async (_worldId: string, institutionId: string) => {
      if (institutionId !== INSTITUTION.institutionId) throw new Error('not found');
      return INSTITUTION;
    }),
  };
}

function appWith(
  service: NpcService,
  institutions?: InstitutionPort,
  extras?: {
    social?: NpcSocialPort;
    narrative?: NarrativePort;
    safety?: NpcSafetyPort;
    market?: NpcMarketPort;
    state?: NpcStatePort;
    autonomy?: NpcAutonomyPort;
    households?: NpcHouseholdPort;
  },
) {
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
      ...(institutions === undefined ? {} : { institutions }),
      ...(extras?.social === undefined ? {} : { social: extras.social }),
      ...(extras?.narrative === undefined ? {} : { narrative: extras.narrative }),
      ...(extras?.safety === undefined ? {} : { safety: extras.safety }),
      ...(extras?.market === undefined ? {} : { market: extras.market }),
      ...(extras?.state === undefined ? {} : { state: extras.state }),
      ...(extras?.autonomy === undefined ? {} : { autonomy: extras.autonomy }),
      ...(extras?.households === undefined ? {} : { households: extras.households }),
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

  it('lista y obtiene instituciones con autenticación y aislamiento de mundo', async () => {
    const app = appWith(fakeService(), fakeInstitutions());
    const list = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/institutions',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(list.statusCode).toBe(200);
    expect(list.json().items[0]).toMatchObject({
      institutionId: 'bodega-la-esquina',
      memberCount: 1,
    });
    const one = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/institutions/bodega-la-esquina',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(one.statusCode).toBe(200);
    expect(one.json().members[0].role).toBe('dependiente');
    const missing = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/institutions/no-existe',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(missing.statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/worlds/cuba/institutions' })).statusCode).toBe(
      401,
    );
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/worlds/cuba/institutions',
          headers: { authorization: 'Bearer token-otro' },
        })
      ).statusCode,
    ).toBe(403);
    await app.close();
  });

  it('responde 503 si las instituciones no están configuradas', async () => {
    const app = appWith(fakeService());
    const response = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/institutions',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(response.statusCode).toBe(503);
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

describe('services/api — mundo autónomo', () => {
  const BOND = {
    partnerId: 'npc-2',
    direction: 'outgoing',
    level: 'conocido',
    familiarity: 24,
    trust: 8,
    affinity: 6,
    conflict: 0,
    meetings: 5,
    eventId: 'social:event',
    lastEventAtMs: 1_000,
    dayKey: '2026-12-25',
  };
  const BEAT = {
    beatKey: 'narrative:0',
    turn: 1,
    storyletId: 'apagon',
    title: 'Se fue la luz',
    summary: 'El bloque se queda sin corriente.',
    placeId: 'bodega-la-esquina',
    actorIds: ['npc-1'],
    tags: ['barrio'],
    tensionBefore: 0.2,
    tensionAfter: 0.28,
    reason: 'elegido apagon (5)',
    occurredAt: '2026-12-25T16:00:00.000Z',
  };

  function fakeSocial(): NpcSocialPort {
    return {
      listBonds: vi.fn(async () => [BOND]),
      recentEncounters: vi.fn(async () => []),
    };
  }

  function fakeNarrative(): NarrativePort {
    return {
      latest: vi.fn(async () => [BEAT]),
      state: vi.fn(async () => ({
        worldId: 'cuba',
        turn: 1,
        tension: 0.28,
        lastStoryletId: 'apagon',
      })),
    };
  }

  it('expone vínculos del NPC con autenticación', async () => {
    const app = appWith(fakeService(), undefined, { social: fakeSocial() });
    const denied = await app.inject({ method: 'GET', url: '/worlds/cuba/npcs/npc-1/bonds' });
    expect(denied.statusCode).toBe(401);
    const ok = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/npcs/npc-1/bonds?limit=5',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().bonds[0].partnerId).toBe('npc-2');
    await app.close();
  });

  it('publica la crónica narrativa y valida el límite', async () => {
    const app = appWith(fakeService(), undefined, { narrative: fakeNarrative() });
    const invalid = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/chronicle?limit=999',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(invalid.statusCode).toBe(400);
    const ok = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/chronicle',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().beats[0].storyletId).toBe('apagon');
    expect(ok.json().state.lastStoryletId).toBe('apagon');
    await app.close();
  });

  it('expone la evaluación de seguridad solo al administrador', async () => {
    const safety: NpcSafetyPort = {
      evaluate: vi.fn(async () => ({
        policyVersion: 'world-safety-v1',
        evaluatedAtMs: 1_000,
        status: 'attention',
        alerts: [{ code: 'npc.queue.backlog', severity: 'warning' }],
      })),
    };
    const app = appWith(fakeService(), undefined, { safety });
    const denied = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/admin/npcs/safety',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(denied.statusCode).toBe(403);
    const ok = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/admin/npcs/safety',
      headers: { authorization: 'Bearer admin-token' },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().status).toBe('attention');
    expect(safety.evaluate).toHaveBeenCalledWith('cuba', 1_000);
    await app.close();
  });

  it('expone el hogar NPC con autenticación y aislamiento de mundo', async () => {
    const households: NpcHouseholdPort = {
      householdForNpc: vi.fn(async (_worldId: string, npcId: string) =>
        npcId === 'npc-1'
          ? {
              householdId: 'hogar-1',
              displayName: 'Hogar de Vecino',
              homePlaceId: 'casa-de-barrio',
              members: [{ npcId: 'npc-1', role: 'jefe_de_hogar' }],
            }
          : null,
      ),
    };
    const app = appWith(fakeService(), undefined, { households });
    const denied = await app.inject({ method: 'GET', url: '/worlds/cuba/npcs/npc-1/household' });
    expect(denied.statusCode).toBe(401);
    const foreign = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/npcs/npc-1/household',
      headers: { authorization: 'Bearer token-otro' },
    });
    expect(foreign.statusCode).toBe(403);
    const ok = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/npcs/npc-1/household',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().household.members[0].role).toBe('jefe_de_hogar');
    const missing = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/npcs/npc-2/household',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(missing.statusCode).toBe(404);
    await app.close();
  });

  it('expone el resumen autónomo del mundo solo a administración', async () => {
    const autonomy: NpcAutonomyPort = {
      queueStats: vi.fn(async () => ({})),
      recentRuns: vi.fn(async () => []),
      worldOverview: vi.fn(async () => ({
        worldId: 'cuba',
        agents: 6,
        employed: 4,
        households: 2,
        workShifts: 3,
      })),
    };
    const app = appWith(fakeService(), undefined, { autonomy });
    const denied = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/admin/world/overview',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(denied.statusCode).toBe(403);
    const ok = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/admin/world/overview',
      headers: { authorization: 'Bearer admin-token' },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ agents: 6, employed: 4, households: 2, workShifts: 3 });
    await app.close();
  });

  it('degrada con 503 si los puertos no están cableados', async () => {
    const app = appWith(fakeService());
    const bonds = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/npcs/npc-1/bonds',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(bonds.statusCode).toBe(503);
    const chronicle = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/chronicle',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(chronicle.statusCode).toBe(503);
    const household = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/npcs/npc-1/household',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(household.statusCode).toBe(503);
    const overview = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/admin/world/overview',
      headers: { authorization: 'Bearer admin-token' },
    });
    expect(overview.statusCode).toBe(503);
    await app.close();
  });

  it('publica cotizaciones del mercado y exige autenticación', async () => {
    const market: NpcMarketPort = {
      latest: vi.fn(async () => [
        {
          productId: 'pan',
          priceMinor: 1_200,
          reason: 'escasez',
          policyVersion: 'npc-price-v1',
        },
      ]),
    };
    const app = appWith(fakeService(), undefined, { market });
    const denied = await app.inject({ method: 'GET', url: '/worlds/cuba/market/quotes' });
    expect(denied.statusCode).toBe(401);
    const response = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/market/quotes?limit=5',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().items).toHaveLength(1);
    expect(market.latest).toHaveBeenCalledWith('cuba', 5);
  });

  it('expone el Estado virtual solo a administración', async () => {
    const state: NpcStatePort = {
      latestPolicy: vi.fn(async () => ({ cycleKey: 'state:1' })),
      latestLegitimacy: vi.fn(async () => ({ score: 72, band: 'estable' })),
      listRequests: vi.fn(async () => [{ requestId: 'req-1', status: 'served' }]),
    };
    const app = appWith(fakeService(), undefined, { state });
    const denied = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/admin/state',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(denied.statusCode).toBe(403);
    const response = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/admin/state?limit=5',
      headers: { authorization: 'Bearer admin-token' },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      worldId: 'cuba',
      policy: { cycleKey: 'state:1' },
      legitimacy: { band: 'estable' },
    });
    expect(state.listRequests).toHaveBeenCalledWith('cuba', 5);
  });
});
