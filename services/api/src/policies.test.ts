import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { buildApp } from './app.js';
import { StaticAdminResolver } from './admin.js';
import type { PolicyService } from './policies.js';
import type { PolicyEvaluationView, PolicyView } from '@nemesis/game-store';

const POLICY: PolicyView = {
  worldId: 'cuba',
  policyId: 'limite-transferencia',
  version: 1,
  status: 'draft',
  priority: 10,
  scope: 'economy.transfer',
  conditions: { field: 'amountMinor', op: 'gt', value: 100000 },
  actions: [{ type: 'deny', reason: 'excede el límite' }],
  effectiveFrom: '2026-12-08T00:00:00.000Z',
  effectiveTo: null,
  createdBy: 'admin',
  createdAt: '2026-12-08T00:00:00.000Z',
};

function fakeService(): PolicyService {
  return {
    createPolicy: vi.fn(async () => POLICY),
    activatePolicy: vi.fn(async (): Promise<PolicyView> => ({ ...POLICY, status: 'active' })),
    listPolicies: vi.fn(async () => [POLICY]),
    evaluatePolicy: vi.fn(async (): Promise<PolicyEvaluationView[]> => [
      {
        policyId: POLICY.policyId,
        version: 1,
        priority: 10,
        scope: POLICY.scope,
        matched: true,
        decision: 'deny',
        assignments: {},
        reason: 'excede el límite',
      },
    ]),
  };
}

function appWith(service: PolicyService) {
  return buildApp({
    pool: {} as Pool,
    nodeEnv: 'test',
    logger: false,
    expectedMigrations: [],
    policies: {
      service,
      admins: new StaticAdminResolver({ 'admin-token': 'admin' }),
    },
  });
}

describe('services/api — políticas', () => {
  it('exige token de administración', async () => {
    const app = appWith(fakeService());
    expect(
      (await app.inject({ method: 'GET', url: '/worlds/cuba/admin/policies' })).statusCode,
    ).toBe(403);
    await app.close();
  });

  it('crea una versión borrador', async () => {
    const service = fakeService();
    const app = appWith(service);
    const response = await app.inject({
      method: 'POST',
      url: '/worlds/cuba/admin/policies/limite-transferencia',
      headers: { authorization: 'Bearer admin-token' },
      payload: {
        scope: 'economy.transfer',
        priority: 10,
        conditions: { field: 'amountMinor', op: 'gt', value: 100000 },
        actions: [{ type: 'deny', reason: 'excede el límite' }],
      },
    });
    expect(response.statusCode).toBe(201);
    expect(response.json().version).toBe(1);
    expect(service.createPolicy).toHaveBeenCalledWith(
      expect.objectContaining({ policyId: 'limite-transferencia', createdBy: 'admin' }),
    );
    await app.close();
  });

  it('activa una versión y lista políticas', async () => {
    const service = fakeService();
    const app = appWith(service);
    const activated = await app.inject({
      method: 'POST',
      url: '/worlds/cuba/admin/policies/limite-transferencia/1/activate',
      headers: { authorization: 'Bearer admin-token' },
    });
    expect(activated.statusCode).toBe(200);
    expect(activated.json().status).toBe('active');
    const list = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/admin/policies?status=active',
      headers: { authorization: 'Bearer admin-token' },
    });
    expect(list.statusCode).toBe(200);
    expect(service.listPolicies).toHaveBeenCalledWith('cuba', 'active');
    await app.close();
  });

  it('evalúa un contexto y devuelve la traza', async () => {
    const service = fakeService();
    const app = appWith(service);
    const response = await app.inject({
      method: 'POST',
      url: '/worlds/cuba/admin/policies/evaluate',
      headers: { authorization: 'Bearer admin-token' },
      payload: { scope: 'economy.transfer', context: { amountMinor: 200000 } },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().trace[0].decision).toBe('deny');
    await app.close();
  });

  it('rechaza cuerpos inválidos', async () => {
    const app = appWith(fakeService());
    const response = await app.inject({
      method: 'POST',
      url: '/worlds/cuba/admin/policies/limite-transferencia',
      headers: { authorization: 'Bearer admin-token' },
      payload: { scope: 'economy.transfer' },
    });
    expect(response.statusCode).toBe(400);
    await app.close();
  });
});
