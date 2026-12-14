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
    listVacancies: vi.fn(async () => [
      {
        jobId: 'job-1',
        companyId: 'comercio_nacional',
        companyDisplayName: 'Comercio Nacional',
        facilityId: null,
        facilityDisplayName: null,
        profession: 'Dependiente',
        positions: 1,
        filled: 0,
        wageMinor: 1_500,
        shift: 'day',
        status: 'open',
      },
    ]),
    listSuppliers: vi.fn(async () => [
      {
        supplierCompanyId: 'panaderia',
        supplierDisplayName: 'Panadería',
        goodId: 'pan',
        goodDisplayName: 'Pan',
        availableUnits: 20,
        unitPriceMinor: 10,
        updatedCycle: 2,
      },
    ]),
    listSupplierOrders: vi.fn(async () => []),
    listHouseholds: vi.fn(async () => []),
    listIndicators: vi.fn(async () => []),
    listCompanies: vi.fn(async () => []),
    companyDashboard: vi.fn(),
    listShipments: vi.fn(async () => []),
    reserveInventory: vi.fn(async () => ({
      reservationId: 'reservation-1',
      lotId: 'lot-1',
      warehouseId: 'raw_coop',
      goodId: 'madera',
      ownerKind: 'firm',
      ownerId: 'muebles_coop',
      units: 5,
      status: 'active',
      sourceRef: '',
      createdAt: new Date().toISOString(),
    })),
    releaseInventory: vi.fn(async () => ({
      reservationId: 'reservation-1',
      lotId: 'lot-1',
      warehouseId: 'raw_coop',
      goodId: 'madera',
      ownerKind: 'firm',
      ownerId: 'muebles_coop',
      units: 5,
      status: 'released',
      sourceRef: '',
      createdAt: new Date().toISOString(),
    })),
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

  it('permite consultar vacantes sin administrar una empresa', async () => {
    const service = fakeService();
    const server = app(service);
    const response = await server.inject({
      method: 'GET',
      url: `/worlds/${WORLD}/economy-world/vacancies`,
      headers: { authorization: 'Bearer player-token' },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([
      expect.objectContaining({ jobId: 'job-1', profession: 'Dependiente' }),
    ]);
    expect(service.listVacancies).toHaveBeenCalledWith(WORLD);
  });

  it('expone proveedores y órdenes solo con sesión y empresa administrada', async () => {
    const service = fakeService();
    const server = app(service);
    const suppliers = await server.inject({
      method: 'GET',
      url: `/worlds/${WORLD}/economy-world/companies/muebles_coop/suppliers?goodId=madera`,
      headers: { authorization: 'Bearer player-token' },
    });
    const orders = await server.inject({
      method: 'GET',
      url: `/worlds/${WORLD}/economy-world/companies/muebles_coop/supplier-orders`,
      headers: { authorization: 'Bearer player-token' },
    });
    expect(suppliers.statusCode).toBe(200);
    expect(orders.statusCode).toBe(200);
    expect(service.listSuppliers).toHaveBeenCalledWith(WORLD, 'muebles_coop', CHARACTER, 'madera');
    expect(service.listSupplierOrders).toHaveBeenCalledWith(WORLD, 'muebles_coop', CHARACTER);
  });

  it('delega el reloj persistido al store en comercio exterior', async () => {
    const service = fakeService();
    const server = app(service);
    const response = await server.inject({
      method: 'POST',
      url: `/worlds/${WORLD}/economy-world/companies/importadora_nacional/foreign-trade-orders`,
      headers: {
        authorization: 'Bearer player-token',
        'idempotency-key': 'test-foreign-1',
      },
      payload: { direction: 'import', goodId: 'combustible', units: 2 },
    });
    expect(response.statusCode).toBe(200);
    expect(service.createForeignTradeOrder).toHaveBeenCalledTimes(1);
    const args = vi.mocked(service.createForeignTradeOrder).mock.calls[0];
    expect(args).toHaveLength(1);
    expect(args?.[0]).toMatchObject({
      worldId: WORLD,
      characterId: CHARACTER,
      companyId: 'importadora_nacional',
      direction: 'import',
      goodId: 'combustible',
      units: 2,
    });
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

  it('reserva y libera existencias con idempotencia', async () => {
    const service = fakeService();
    const server = app(service);
    const reserved = await server.inject({
      method: 'POST',
      url: `/worlds/${WORLD}/economy-world/companies/muebles_coop/reservations`,
      headers: {
        authorization: 'Bearer player-token',
        'idempotency-key': 'test-reserve-1',
      },
      payload: { goodId: 'madera', units: 5 },
    });
    expect(reserved.statusCode).toBe(200);
    expect(reserved.json().reservationId).toBe('reservation-1');
    expect(service.reserveInventory).toHaveBeenCalledWith(
      expect.objectContaining({ worldId: WORLD, companyId: 'muebles_coop', units: 5 }),
    );
    const released = await server.inject({
      method: 'POST',
      url: `/worlds/${WORLD}/economy-world/reservations/reservation-1/release`,
      headers: {
        authorization: 'Bearer player-token',
        'idempotency-key': 'test-release-1',
      },
    });
    expect(released.statusCode).toBe(200);
    expect(released.json().status).toBe('released');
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
