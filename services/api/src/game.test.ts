import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { buildApp } from './app.js';
import { StaticAdminResolver } from './admin.js';
import { createStaticTokenPrincipalResolver } from './identity.js';
import type { GameService } from './game.js';
import { MetabolismError, type ClockView, type LifeSnapshot } from '@nemesis/game-store';

const CLOCK: ClockView = {
  worldId: 'cuba',
  worldTimeMs: 1_000,
  tick: 0,
  tickMs: 60_000,
  paused: false,
  pausedAtMs: null,
  pauseReason: null,
  version: 1,
};

const LIFE: LifeSnapshot = {
  worldId: 'cuba',
  characterId: 'ana',
  energy: 80,
  hunger: 90,
  mood: 'bien',
  siesta: null,
  timeOffsetMs: 0,
  siestaWorldStartMs: null,
  version: 1,
  updatedAtMs: 1_000,
  worldTimeMs: 1_000,
};

function fakeService(): GameService {
  return {
    getClock: vi.fn(async () => CLOCK),
    getLife: vi.fn(async () => LIFE),
    startSiesta: vi.fn(async () => ({
      ...LIFE,
      siesta: { startedAtMs: 1_000, endsAtMs: 31_000 },
    })),
    listInventory: vi.fn(async () => [
      {
        productId: 'pan',
        displayName: 'Pan (unidad)',
        category: 'alimentos',
        unit: 'u',
        units: 2,
        version: 1,
        edible: true,
        satietyPerUnit: 12,
        energyPerUnit: 2,
      },
    ]),
    eat: vi.fn(async (_worldId, characterId, input) => ({
      life: { ...LIFE, characterId, hunger: Math.min(100, LIFE.hunger + 12) },
      worldTimeMs: 1_000,
      inventory: [],
      consumed: {
        productId: input.productId,
        units: input.units ?? 1,
        satietyDelta: 12,
        energyDelta: 2,
        replayed: false,
      },
    })),
    listAudit: vi.fn(async () => ({ items: [], total: 0 })),
    pauseClock: vi.fn(async () => ({ ...CLOCK, paused: true, version: 2 })),
    resumeClock: vi.fn(async () => CLOCK),
    appendAudit: vi.fn(async (input) => ({
      id: 'audit-1',
      worldId: input.worldId,
      actorId: input.actorId,
      actorKind: input.actorKind,
      action: input.action,
      subject: input.subject ?? null,
      details: input.details ?? {},
      correlationId: input.correlationId ?? null,
      createdAt: '2026-12-08T00:00:00.000Z',
    })),
  };
}

function appWith(service: GameService) {
  return buildApp({
    pool: {} as Pool,
    nodeEnv: 'test',
    logger: false,
    expectedMigrations: [],
    game: {
      service,
      principals: createStaticTokenPrincipalResolver({
        'token-ana': { playerId: 'ana', worldIds: ['cuba'] },
        'token-otro': { playerId: 'otro', worldIds: ['otro-mundo'] },
      }),
      admins: new StaticAdminResolver({ 'admin-token': 'admin' }),
      now: () => 1_000,
    },
  });
}

describe('services/api — rutas de juego', () => {
  it('expone el reloj del mundo sin autenticación', async () => {
    const app = appWith(fakeService());
    const response = await app.inject({ method: 'GET', url: '/worlds/cuba/world-clock' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ worldId: 'cuba', worldTimeMs: 1_000 });
    await app.close();
  });

  it('exige autenticación y respeta el mundo del principal', async () => {
    const app = appWith(fakeService());
    const missing = await app.inject({ method: 'GET', url: '/worlds/cuba/players/me/life' });
    expect(missing.statusCode).toBe(401);
    const forbidden = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/players/me/life',
      headers: { authorization: 'Bearer token-otro' },
    });
    expect(forbidden.statusCode).toBe(403);
    await app.close();
  });

  it('devuelve vida e inventario del personaje autenticado', async () => {
    const app = appWith(fakeService());
    const life = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/players/me/life',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(life.statusCode).toBe(200);
    expect(life.json()).toMatchObject({ characterId: 'ana', energy: 80 });
    const inventory = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/players/me/inventory',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(inventory.statusCode).toBe(200);
    expect(inventory.json()).toMatchObject({ characterId: 'ana', items: [{ productId: 'pan' }] });
    await app.close();
  });

  it.each(['life', 'rest'] as const)(
    'devuelve 503 sin auditar con una política inválida (%s)',
    async (path) => {
      const service = fakeService();
      const error = new MetabolismError('invalid_metabolism_policy', 'política inválida', 503);
      vi.mocked(service.getLife).mockRejectedValue(error);
      vi.mocked(service.startSiesta).mockRejectedValue(error);
      const app = appWith(service);
      try {
        const response = await app.inject({
          method: path === 'life' ? 'GET' : 'POST',
          url: '/worlds/cuba/players/me/' + path,
          headers: { authorization: 'Bearer token-ana' },
        });
        expect(response.statusCode).toBe(503);
        expect(response.json()).toEqual({ error: 'invalid_metabolism_policy' });
        expect(service.appendAudit).not.toHaveBeenCalled();
      } finally {
        await app.close();
      }
    },
  );

  it('registra auditoría al iniciar una siesta', async () => {
    const service = fakeService();
    const app = appWith(service);
    const response = await app.inject({
      method: 'POST',
      url: '/worlds/cuba/players/me/rest',
      headers: { authorization: 'Bearer token-ana' },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().siesta.endsAtMs - response.json().siesta.startedAtMs).toBe(30_000);
    expect(service.appendAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'game.life.siesta.start', actorId: 'ana' }),
    );
    await app.close();
  });

  it('come un alimento del inventario propio y deriva el personaje de la sesión', async () => {
    const service = fakeService();
    const app = appWith(service);
    const response = await app.inject({
      method: 'POST',
      url: '/worlds/cuba/players/me/eat',
      headers: { authorization: 'Bearer token-ana', 'idempotency-key': 'eat-key-0001' },
      payload: { productId: 'pan', units: 1 },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      life: { characterId: 'ana' },
      consumed: { productId: 'pan', satietyDelta: 12 },
    });
    expect(service.eat).toHaveBeenCalledWith(
      'cuba',
      'ana',
      { productId: 'pan', units: 1 },
      'eat-key-0001',
      1_000,
    );
    await app.close();
  });

  it('rechaza el consumo sin clave de idempotencia o con campos prohibidos', async () => {
    const app = appWith(fakeService());
    const noKey = await app.inject({
      method: 'POST',
      url: '/worlds/cuba/players/me/eat',
      headers: { authorization: 'Bearer token-ana' },
      payload: { productId: 'pan' },
    });
    expect(noKey.statusCode).toBe(400);
    expect(noKey.json().error).toBe('invalid_idempotency_key');

    for (const payload of [
      { productId: 'pan', characterId: 'otro' },
      { productId: 'pan', satiety: 100 },
      { productId: 'pan', energyDelta: 100 },
      { productId: 'pan', units: 0 },
      { productId: 'pan', units: 999 },
      { productId: 'PAN!' },
      {},
    ]) {
      const response = await app.inject({
        method: 'POST',
        url: '/worlds/cuba/players/me/eat',
        headers: { authorization: 'Bearer token-ana', 'idempotency-key': 'eat-key-0002' },
        payload,
      });
      expect(response.statusCode, JSON.stringify(payload)).toBe(400);
      expect(response.json().error).toBe('invalid_request');
    }
    await app.close();
  });

  it('no permite comer en el mundo de otro principal ni sin sesión', async () => {
    const app = appWith(fakeService());
    const forbidden = await app.inject({
      method: 'POST',
      url: '/worlds/cuba/players/me/eat',
      headers: { authorization: 'Bearer token-otro', 'idempotency-key': 'eat-key-0003' },
      payload: { productId: 'pan' },
    });
    expect(forbidden.statusCode).toBe(403);
    const missing = await app.inject({
      method: 'POST',
      url: '/worlds/cuba/players/me/eat',
      headers: { 'idempotency-key': 'eat-key-0004' },
      payload: { productId: 'pan' },
    });
    expect(missing.statusCode).toBe(401);
    await app.close();
  });

  it('protege la administración y valida el motivo de pausa', async () => {
    const app = appWith(fakeService());
    const denied = await app.inject({ method: 'GET', url: '/worlds/cuba/admin/audit' });
    expect(denied.statusCode).toBe(403);
    const invalid = await app.inject({
      method: 'POST',
      url: '/worlds/cuba/admin/world-clock/pause',
      headers: { authorization: 'Bearer admin-token' },
      payload: { reason: '' },
    });
    expect(invalid.statusCode).toBe(400);
    const audit = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/admin/audit?limit=10',
      headers: { authorization: 'Bearer admin-token' },
    });
    expect(audit.statusCode).toBe(200);
    expect(audit.json()).toEqual({ items: [], total: 0 });
    await app.close();
  });
});
