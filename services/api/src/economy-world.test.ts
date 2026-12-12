import type { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import type { WorldEconomyService } from '@nemesis/economy-world';
import { buildApp } from './app.js';
import { StaticAdminResolver } from './economy.js';
import { createStaticTokenPrincipalResolver } from './identity.js';

const WORLD = 'test-zone-01';
const CHARACTER = '11111111-1111-4111-8111-111111111111';

function fakePool(): Pool {
  return {
    async query() {
      return { rows: [] };
    },
  } as unknown as Pool;
}

const PRINCIPALS = createStaticTokenPrincipalResolver({
  'player-token': { playerId: CHARACTER, worldIds: [WORLD] },
});

function fakeService(): WorldEconomyService {
  return {
    listGoods: vi.fn(async () => []),
    listRecipes: vi.fn(async () => []),
    listPrices: vi.fn(async () => []),
    listHouseholds: vi.fn(async () => []),
    listIndicators: vi.fn(async () => []),
    listCompanies: vi.fn(async () => []),
    companyDashboard: vi.fn(),
    listShipments: vi.fn(async () => []),
    acquireCompany: vi.fn(),
    createProductionOrder: vi.fn(async () => ({
      orderId: 'order-1',
      companyId: 'muebles_coop',
      facilityId: 'carpinteria_coop',
      recipeId: 'carpinteria',
      plannedUnits: 20,
      producedUnits: 0,
      status: 'scheduled',
      costMinor: 0,
      lastError: '',
      createdAt: new Date().toISOString(),
    })),
    scheduleProductionOrder: vi.fn(),
    createSupplierOrder: vi.fn(),
    buyRetail: vi.fn(),
    createForeignTradeOrder: vi.fn(),
    applyForJob: vi.fn(),
    receiveShipment: vi.fn(),
    grantCompanyAdmin: vi.fn(),
    publicProcurement: vi.fn(),
    adminOverview: vi.fn(async () => ({ companies: { active: 1 } })),
  } as unknown as WorldEconomyService;
}

function app(service: WorldEconomyService) {
  return buildApp({
    pool: fakePool(),
    nodeEnv: 'test',
    logger: false,
    expectedMigrations: [{ version: '0001', name: '0001_a.sql', checksum: 'a'.repeat(64) }],
    economyWorld: {
      service,
      principals: PRINCIPALS,
      admins: new StaticAdminResolver({ 'admin-token': 'admin-1' }),
    },
  });
}

describe('services/api — economía nacional viva', () => {
  it('expone catálogo y precios sin sesión', async () => {
    const service = fakeService();
    const server = app(service);
    const goods = await server.inject({
      method: 'GET',
      url: `/worlds/${WORLD}/economy-world/goods`,
    });
    const prices = await server.inject({
      method: 'GET',
      url: `/worlds/${WORLD}/economy-world/prices`,
    });
    expect(goods.statusCode).toBe(200);
    expect(prices.statusCode).toBe(200);
  });

  it('exige sesión para la cartera de empresas', async () => {
    const server = app(fakeService());
    const anonymous = await server.inject({
      method: 'GET',
      url: `/worlds/${WORLD}/economy-world/companies`,
    });
    const authenticated = await server.inject({
      method: 'GET',
      url: `/worlds/${WORLD}/economy-world/companies`,
      headers: { authorization: 'Bearer player-token' },
    });
    expect(anonymous.statusCode).toBe(401);
    expect(authenticated.statusCode).toBe(200);
  });

  it('rechaza mutaciones sin Idempotency-Key', async () => {
    const server = app(fakeService());
    const response = await server.inject({
      method: 'POST',
      url: `/worlds/${WORLD}/economy-world/companies/muebles_coop/production-orders`,
      headers: { authorization: 'Bearer player-token' },
      payload: { facilityId: 'carpinteria_coop', recipeId: 'carpinteria', plannedUnits: 20 },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().error).toBe('invalid_request');
  });

  it('crea una orden de producción con clave idempotente', async () => {
    const service = fakeService();
    const server = app(service);
    const response = await server.inject({
      method: 'POST',
      url: `/worlds/${WORLD}/economy-world/companies/muebles_coop/production-orders`,
      headers: {
        authorization: 'Bearer player-token',
        'idempotency-key': 'test-production-1',
      },
      payload: { facilityId: 'carpinteria_coop', recipeId: 'carpinteria', plannedUnits: 20 },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().orderId).toBe('order-1');
    expect(service.createProductionOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        worldId: WORLD,
        companyId: 'muebles_coop',
        characterId: CHARACTER,
        plannedUnits: 20,
      }),
    );
  });

  it('protege la observabilidad administrativa', async () => {
    const server = app(fakeService());
    const anonymous = await server.inject({
      method: 'GET',
      url: `/worlds/${WORLD}/economy-world/admin/overview`,
    });
    const admin = await server.inject({
      method: 'GET',
      url: `/worlds/${WORLD}/economy-world/admin/overview`,
      headers: { authorization: 'Bearer admin-token' },
    });
    expect(anonymous.statusCode).toBe(403);
    expect(admin.statusCode).toBe(200);
  });

  it('rechaza mundos inválidos', async () => {
    const server = app(fakeService());
    const response = await server.inject({
      method: 'GET',
      url: '/worlds/INVALID!/economy-world/goods',
    });
    expect(response.statusCode).toBe(404);
  });
});
