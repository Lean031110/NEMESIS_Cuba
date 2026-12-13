/**
 * Contrato HTTP de la economía nacional viva: catálogo, producción, empresas,
 * empleo, hogares, logística, precios e indicadores.
 *
 * El cliente envía identificadores y cantidades; precios, impuestos, salarios,
 * capacidades y resultados se calculan en el servidor. Toda mutación exige
 * `Idempotency-Key` y queda registrada en `economy_operation`.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { EconomyError } from '@nemesis/economy';
import type { WorldEconomyService } from '@nemesis/economy-world';
import type { PlayerPrincipalResolver } from './identity.js';
import {
  DenyAllAdminResolver,
  ECONOMY_WORLD_ID_PATTERN,
  parseEconomyIdempotencyKey,
  type EconomyAdminResolver,
} from './economy.js';

export interface EconomyWorldRouteOptions {
  readonly service: WorldEconomyService;
  readonly principals: PlayerPrincipalResolver;
  readonly admins?: EconomyAdminResolver;
}

function errorResponse(error: unknown): { status: number; body: Record<string, unknown> } | null {
  if (!(error instanceof EconomyError)) {
    return null;
  }
  return { status: error.status, body: { error: error.code } };
}

function stringField(body: unknown, key: string): string | null {
  const value = (body as Record<string, unknown> | null)?.[key];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function intField(body: unknown, key: string): number | null {
  const value = (body as Record<string, unknown> | null)?.[key];
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : null;
}

function boolField(body: unknown, key: string): boolean | null {
  const value = (body as Record<string, unknown> | null)?.[key];
  return typeof value === 'boolean' ? value : null;
}

export function registerEconomyWorldRoutes(
  app: FastifyInstance,
  options: EconomyWorldRouteOptions,
): void {
  const admins = options.admins ?? new DenyAllAdminResolver();

  const requireWorld = (worldId: string) =>
    ECONOMY_WORLD_ID_PATTERN.test(worldId)
      ? null
      : { status: 404, body: { error: 'world_not_found' } };

  const requireKey = (request: FastifyRequest): string | { status: number; body: unknown } => {
    const key = parseEconomyIdempotencyKey(request.headers['idempotency-key']);
    return (
      key ?? {
        status: 400,
        body: { error: 'invalid_request', reason: 'Idempotency-Key obligatoria' },
      }
    );
  };

  const guard = async (
    reply: { code: (status: number) => { send: (body: unknown) => void } },
    run: () => Promise<unknown>,
  ): Promise<unknown> => {
    try {
      return await run();
    } catch (error) {
      const mapped = errorResponse(error);
      if (mapped !== null) return reply.code(mapped.status).send(mapped.body);
      throw error;
    }
  };

  const player = async (
    request: FastifyRequest,
    worldId: string,
    reply: { code: (status: number) => { send: (body: unknown) => void } },
  ): Promise<string | null> => {
    const principal = await options.principals.resolve(request);
    if (principal === null) {
      reply.code(401).send({ error: 'unauthenticated' });
      return null;
    }
    if (principal.worldIds !== undefined && !principal.worldIds.includes(worldId)) {
      reply.code(403).send({ error: 'forbidden' });
      return null;
    }
    return principal.playerId;
  };

  const admin = async (
    request: FastifyRequest,
    worldId: string,
    reply: { code: (status: number) => { send: (body: unknown) => void } },
  ): Promise<string | null> => {
    const actor = await admins.resolve(request, worldId);
    if (actor === null) {
      reply.code(403).send({ error: 'forbidden' });
      return null;
    }
    return actor;
  };

  const read = <P extends { worldId: string }>(
    path: string,
    handler: (worldId: string, params: P) => Promise<unknown>,
  ) => {
    app.get<{ Params: P }>(path, async (request, reply) => {
      const params = request.params as unknown as P;
      const world = requireWorld(params.worldId);
      if (world !== null) return reply.code(world.status).send(world.body);
      return guard(reply, () => handler(params.worldId, params));
    });
  };

  read('/worlds/:worldId/economy-world/goods', (worldId) => options.service.listGoods(worldId));
  read('/worlds/:worldId/economy-world/recipes', (worldId) => options.service.listRecipes(worldId));
  read('/worlds/:worldId/economy-world/prices', (worldId) => options.service.listPrices(worldId));
  read('/worlds/:worldId/economy-world/households', (worldId) =>
    options.service.listHouseholds(worldId),
  );

  app.get<{ Params: { worldId: string } }>(
    '/worlds/:worldId/economy-world/vacancies',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (world !== null) return reply.code(world.status).send(world.body);
      const characterId = await player(request, worldId, reply);
      if (characterId === null) return;
      return guard(reply, () => options.service.listVacancies(worldId));
    },
  );

  app.get<{ Params: { worldId: string }; Querystring: { limit?: string } }>(
    '/worlds/:worldId/economy-world/indicators',
    async (request, reply) => {
      const world = requireWorld(request.params.worldId);
      if (world !== null) return reply.code(world.status).send(world.body);
      const limit = Number.parseInt(request.query.limit ?? '30', 10);
      return guard(reply, () =>
        options.service.listIndicators(request.params.worldId, Number.isFinite(limit) ? limit : 30),
      );
    },
  );

  app.get<{ Params: { worldId: string } }>(
    '/worlds/:worldId/economy-world/companies',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (world !== null) return reply.code(world.status).send(world.body);
      const characterId = await player(request, worldId, reply);
      if (characterId === null) return;
      return guard(reply, () => options.service.listCompanies(worldId, characterId));
    },
  );

  app.get<{ Params: { worldId: string; companyId: string } }>(
    '/worlds/:worldId/economy-world/companies/:companyId/dashboard',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (world !== null) return reply.code(world.status).send(world.body);
      const characterId = await player(request, worldId, reply);
      if (characterId === null) return;
      return guard(reply, () =>
        options.service.companyDashboard(worldId, request.params.companyId, characterId),
      );
    },
  );

  app.get<{ Params: { worldId: string; companyId: string } }>(
    '/worlds/:worldId/economy-world/companies/:companyId/shipments',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (world !== null) return reply.code(world.status).send(world.body);
      const characterId = await player(request, worldId, reply);
      if (characterId === null) return;
      return guard(reply, () =>
        options.service.listShipments(worldId, request.params.companyId, characterId),
      );
    },
  );

  app.get<{ Params: { worldId: string; companyId: string }; Querystring: { goodId?: string } }>(
    '/worlds/:worldId/economy-world/companies/:companyId/suppliers',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (world !== null) return reply.code(world.status).send(world.body);
      const characterId = await player(request, worldId, reply);
      if (characterId === null) return;
      const goodId = request.query.goodId;
      return guard(reply, () =>
        options.service.listSuppliers(
          worldId,
          request.params.companyId,
          characterId,
          typeof goodId === 'string' && goodId.length > 0 ? goodId : undefined,
        ),
      );
    },
  );

  app.get<{ Params: { worldId: string; companyId: string } }>(
    '/worlds/:worldId/economy-world/companies/:companyId/supplier-orders',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (world !== null) return reply.code(world.status).send(world.body);
      const characterId = await player(request, worldId, reply);
      if (characterId === null) return;
      return guard(reply, () =>
        options.service.listSupplierOrders(worldId, request.params.companyId, characterId),
      );
    },
  );

  app.post<{ Params: { worldId: string; companyId: string }; Body: unknown }>(
    '/worlds/:worldId/economy-world/companies/:companyId/acquisition',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (world !== null) return reply.code(world.status).send(world.body);
      const characterId = await player(request, worldId, reply);
      if (characterId === null) return;
      const key = requireKey(request);
      if (typeof key === 'object') return reply.code(key.status).send(key.body);
      return guard(reply, () =>
        options.service.acquireCompany({
          worldId,
          companyId: request.params.companyId,
          characterId,
          idempotencyKey: key,
        }),
      );
    },
  );

  app.post<{ Params: { worldId: string; companyId: string }; Body: unknown }>(
    '/worlds/:worldId/economy-world/companies/:companyId/reservations',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (world !== null) return reply.code(world.status).send(world.body);
      const characterId = await player(request, worldId, reply);
      if (characterId === null) return;
      const key = requireKey(request);
      if (typeof key === 'object') return reply.code(key.status).send(key.body);
      const goodId = stringField(request.body, 'goodId');
      const units = intField(request.body, 'units');
      if (goodId === null || units === null) {
        return reply.code(400).send({
          error: 'invalid_request',
          reason: 'se esperaba {goodId, units}',
        });
      }
      const warehouseId = stringField(request.body, 'warehouseId') ?? undefined;
      const sourceRef = stringField(request.body, 'sourceRef') ?? undefined;
      return guard(reply, () =>
        options.service.reserveInventory({
          worldId,
          companyId: request.params.companyId,
          characterId,
          goodId,
          units,
          ...(warehouseId === undefined ? {} : { warehouseId }),
          ...(sourceRef === undefined ? {} : { sourceRef }),
          idempotencyKey: key,
        }),
      );
    },
  );

  app.post<{ Params: { worldId: string; reservationId: string } }>(
    '/worlds/:worldId/economy-world/reservations/:reservationId/release',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (world !== null) return reply.code(world.status).send(world.body);
      const characterId = await player(request, worldId, reply);
      if (characterId === null) return;
      const key = requireKey(request);
      if (typeof key === 'object') return reply.code(key.status).send(key.body);
      return guard(reply, () =>
        options.service.releaseInventory({
          worldId,
          characterId,
          reservationId: request.params.reservationId,
          idempotencyKey: key,
        }),
      );
    },
  );

  app.post<{ Params: { worldId: string; companyId: string }; Body: unknown }>(
    '/worlds/:worldId/economy-world/companies/:companyId/production-orders',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (world !== null) return reply.code(world.status).send(world.body);
      const characterId = await player(request, worldId, reply);
      if (characterId === null) return;
      const key = requireKey(request);
      if (typeof key === 'object') return reply.code(key.status).send(key.body);
      const facilityId = stringField(request.body, 'facilityId');
      const recipeId = stringField(request.body, 'recipeId');
      const plannedUnits = intField(request.body, 'plannedUnits');
      if (facilityId === null || recipeId === null || plannedUnits === null) {
        return reply.code(400).send({
          error: 'invalid_request',
          reason: 'se esperaba {facilityId, recipeId, plannedUnits}',
        });
      }
      return guard(reply, () =>
        options.service.createProductionOrder({
          worldId,
          companyId: request.params.companyId,
          characterId,
          facilityId,
          recipeId,
          plannedUnits,
          idempotencyKey: key,
        }),
      );
    },
  );

  app.post<{ Params: { worldId: string; orderId: string } }>(
    '/worlds/:worldId/economy-world/production-orders/:orderId/schedule',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (world !== null) return reply.code(world.status).send(world.body);
      const characterId = await player(request, worldId, reply);
      if (characterId === null) return;
      const key = requireKey(request);
      if (typeof key === 'object') return reply.code(key.status).send(key.body);
      return guard(reply, () =>
        options.service.scheduleProductionOrder({
          worldId,
          characterId,
          orderId: request.params.orderId,
          idempotencyKey: key,
        }),
      );
    },
  );

  app.post<{ Params: { worldId: string; companyId: string }; Body: unknown }>(
    '/worlds/:worldId/economy-world/companies/:companyId/supplier-orders',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (world !== null) return reply.code(world.status).send(world.body);
      const characterId = await player(request, worldId, reply);
      if (characterId === null) return;
      const key = requireKey(request);
      if (typeof key === 'object') return reply.code(key.status).send(key.body);
      const supplierCompanyId = stringField(request.body, 'supplierCompanyId');
      const goodId = stringField(request.body, 'goodId');
      const units = intField(request.body, 'units');
      if (supplierCompanyId === null || goodId === null || units === null) {
        return reply.code(400).send({
          error: 'invalid_request',
          reason: 'se esperaba {supplierCompanyId, goodId, units}',
        });
      }
      return guard(reply, () =>
        options.service.createSupplierOrder({
          worldId,
          characterId,
          buyerCompanyId: request.params.companyId,
          supplierCompanyId,
          goodId,
          units,
          idempotencyKey: key,
        }),
      );
    },
  );

  app.post<{ Params: { worldId: string; companyId: string }; Body: unknown }>(
    '/worlds/:worldId/economy-world/companies/:companyId/retail-purchases',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (world !== null) return reply.code(world.status).send(world.body);
      const characterId = await player(request, worldId, reply);
      if (characterId === null) return;
      const key = requireKey(request);
      if (typeof key === 'object') return reply.code(key.status).send(key.body);
      const goodId = stringField(request.body, 'goodId');
      const units = intField(request.body, 'units');
      if (goodId === null || units === null) {
        return reply
          .code(400)
          .send({ error: 'invalid_request', reason: 'se esperaba {goodId, units}' });
      }
      return guard(reply, () =>
        options.service.buyRetail({
          worldId,
          characterId,
          companyId: request.params.companyId,
          goodId,
          units,
          idempotencyKey: key,
        }),
      );
    },
  );

  app.post<{ Params: { worldId: string; companyId: string }; Body: unknown }>(
    '/worlds/:worldId/economy-world/companies/:companyId/foreign-trade-orders',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (world !== null) return reply.code(world.status).send(world.body);
      const characterId = await player(request, worldId, reply);
      if (characterId === null) return;
      const key = requireKey(request);
      if (typeof key === 'object') return reply.code(key.status).send(key.body);
      const direction = stringField(request.body, 'direction');
      const goodId = stringField(request.body, 'goodId');
      const units = intField(request.body, 'units');
      if ((direction !== 'import' && direction !== 'export') || goodId === null || units === null) {
        return reply
          .code(400)
          .send({ error: 'invalid_request', reason: 'se esperaba {direction, goodId, units}' });
      }
      return guard(reply, () =>
        // El store lee el reloj persistido (`runtime_world`) como el worker.
        // La API no debe imponer una duración de tick local.
        options.service.createForeignTradeOrder({
          worldId,
          characterId,
          companyId: request.params.companyId,
          direction,
          goodId,
          units,
          idempotencyKey: key,
        }),
      );
    },
  );

  app.post<{ Params: { worldId: string; jobId: string } }>(
    '/worlds/:worldId/economy-world/jobs/:jobId/applications',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (world !== null) return reply.code(world.status).send(world.body);
      const characterId = await player(request, worldId, reply);
      if (characterId === null) return;
      const key = requireKey(request);
      if (typeof key === 'object') return reply.code(key.status).send(key.body);
      return guard(reply, () =>
        options.service.applyForJob({
          worldId,
          characterId,
          jobId: request.params.jobId,
          idempotencyKey: key,
        }),
      );
    },
  );

  app.post<{ Params: { worldId: string; shipmentId: string }; Body: unknown }>(
    '/worlds/:worldId/economy-world/shipments/:shipmentId/receive',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (world !== null) return reply.code(world.status).send(world.body);
      const characterId = await player(request, worldId, reply);
      if (characterId === null) return;
      const key = requireKey(request);
      if (typeof key === 'object') return reply.code(key.status).send(key.body);
      const accept = boolField(request.body, 'accept');
      if (accept === null) {
        return reply.code(400).send({ error: 'invalid_request', reason: 'se esperaba {accept}' });
      }
      return guard(reply, () =>
        options.service.receiveShipment({
          worldId,
          characterId,
          shipmentId: request.params.shipmentId,
          accept,
          idempotencyKey: key,
        }),
      );
    },
  );

  app.get<{ Params: { worldId: string } }>(
    '/worlds/:worldId/economy-world/admin/overview',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (world !== null) return reply.code(world.status).send(world.body);
      const actor = await admin(request, worldId, reply);
      if (actor === null) return;
      return guard(reply, () => options.service.adminOverview(worldId));
    },
  );

  app.post<{ Params: { worldId: string; companyId: string }; Body: unknown }>(
    '/worlds/:worldId/economy-world/admin/companies/:companyId/admins',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (world !== null) return reply.code(world.status).send(world.body);
      const actor = await admin(request, worldId, reply);
      if (actor === null) return;
      const key = requireKey(request);
      if (typeof key === 'object') return reply.code(key.status).send(key.body);
      const characterId = stringField(request.body, 'characterId');
      const roleValue = stringField(request.body, 'role') ?? 'manager';
      if (characterId === null || !['owner', 'manager', 'accountant'].includes(roleValue)) {
        return reply
          .code(400)
          .send({ error: 'invalid_request', reason: 'se esperaba {characterId, role}' });
      }
      const role = roleValue as 'owner' | 'manager' | 'accountant';
      return guard(reply, () =>
        options.service.grantCompanyAdmin({
          worldId,
          companyId: request.params.companyId,
          characterId,
          role,
          adminActor: actor,
          idempotencyKey: key,
        }),
      );
    },
  );

  app.post<{ Params: { worldId: string }; Body: unknown }>(
    '/worlds/:worldId/economy-world/admin/procurement',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (world !== null) return reply.code(world.status).send(world.body);
      const actor = await admin(request, worldId, reply);
      if (actor === null) return;
      const key = requireKey(request);
      if (typeof key === 'object') return reply.code(key.status).send(key.body);
      const companyId = stringField(request.body, 'companyId');
      const goodId = stringField(request.body, 'goodId');
      const units = intField(request.body, 'units');
      const budgetLine = stringField(request.body, 'budgetLine') ?? 'compras';
      if (companyId === null || goodId === null || units === null) {
        return reply.code(400).send({
          error: 'invalid_request',
          reason: 'se esperaba {companyId, goodId, units, budgetLine}',
        });
      }
      return guard(reply, () =>
        options.service.publicProcurement({
          worldId,
          companyId,
          goodId,
          units,
          budgetLine,
          adminActor: actor,
          idempotencyKey: key,
        }),
      );
    },
  );
}
