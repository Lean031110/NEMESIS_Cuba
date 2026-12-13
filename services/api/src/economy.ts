/**
 * Contrato HTTP de la economía (P-ECON: núcleo contable, CADECA, mercados).
 *
 * El cliente jamás envía precios, impuestos, saldos ni resultados: solo
 * cantidades e identificadores. Toda operación mutadora exige
 * `Idempotency-Key`; repetir la misma clave con el mismo contenido devuelve
 * el recibo original, y con contenido distinto es un conflicto 409 (doc 45 §3).
 *
 * Divisas: CUP (transferencias, mercado estatal, Revolico, vivienda), NEM y
 * CUP-R solo a través de CADECA (NEM→CUP-R). No existe ruta hacia CUP desde
 * divisas premium (docs 25/41).
 *
 * Los tipos y el contrato del servicio viven en @nemesis/economy-store para
 * que la API y el worker compartan una sola definición.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { EconomyError } from '@nemesis/economy';
import type { PlayerPrincipal, PlayerPrincipalResolver } from './identity.js';

export type {
  AdminAdjustmentRequest,
  AdminAdjustmentView,
  AdminOverview,
  CadecaConversionView,
  CadecaConvertRequest,
  CadecaQuoteView,
  CadecaRatePublic,
  EconomyService,
  EconomyWalletView,
  HousingRequest,
  HousingTransferView,
  JournalTrace,
  JournalTraceLine,
  RevolicoBuyRequest,
  RevolicoCancelRequest,
  RevolicoListRequest,
  RevolicoListingView,
  RevolicoSaleView,
  StateBuyRequest,
  StatePurchaseView,
  StateProductView,
  TransferRequest,
  TransferView,
  WalletBalances,
} from '@nemesis/economy-store';

export interface EconomyAdminResolver {
  resolve(request: FastifyRequest, worldId: string): Promise<string | null>;
}

/** Producción: sin proveedor administrativo seguro, se rechaza todo. */
export class DenyAllAdminResolver implements EconomyAdminResolver {
  async resolve(): Promise<string | null> {
    return null;
  }
}

export function createDenyAllAdminResolver(): EconomyAdminResolver {
  return new DenyAllAdminResolver();
}

/** Solo pruebas: mapa estático token→adminActor por mundo. */
export class StaticAdminResolver implements EconomyAdminResolver {
  readonly #admins: ReadonlyMap<string, string>;

  constructor(entries: Readonly<Record<string, string>>) {
    this.#admins = new Map(Object.entries(entries));
  }

  async resolve(request: FastifyRequest): Promise<string | null> {
    const header = request.headers.authorization;
    if (typeof header !== 'string') {
      return null;
    }
    const match = /^Bearer ([^\s]+)$/.exec(header.trim());
    const token = match?.[1];
    return token === undefined ? null : (this.#admins.get(token) ?? null);
  }
}

export interface EconomyRouteOptions {
  readonly service: EconomyService;
  readonly principals: PlayerPrincipalResolver;
  readonly admins?: EconomyAdminResolver;
  readonly now?: () => number;
}

import type { EconomyService } from '@nemesis/economy-store';

export const ECONOMY_WORLD_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;

export function parseEconomyIdempotencyKey(value: string | string[] | undefined): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return IDEMPOTENCY_KEY_PATTERN.test(trimmed) ? trimmed : null;
}

interface AuthResult {
  readonly ok: boolean;
  readonly status: number;
  readonly principal?: PlayerPrincipal;
}

async function authorizePlayer(
  request: FastifyRequest,
  principals: PlayerPrincipalResolver,
  worldId: string,
): Promise<AuthResult> {
  const principal = await principals.resolve(request);
  if (principal === null) {
    return { ok: false, status: 401 };
  }
  if (principal.worldIds !== undefined && !principal.worldIds.includes(worldId)) {
    return { ok: false, status: 403 };
  }
  return { ok: true, status: 200, principal };
}

function errorResponse(error: unknown): { status: number; body: Record<string, unknown> } | null {
  if (!(error instanceof EconomyError)) {
    return null;
  }
  return { status: error.status, body: { error: error.code } };
}

export function registerEconomyRoutes(app: FastifyInstance, options: EconomyRouteOptions): void {
  const now = options.now ?? (() => Date.now());
  const admins = options.admins ?? new DenyAllAdminResolver();

  const requireWorld = (
    worldId: string,
  ): { ok: true } | { ok: false; status: number; body: Record<string, unknown> } => {
    if (!ECONOMY_WORLD_ID_PATTERN.test(worldId)) {
      return { ok: false, status: 404, body: { error: 'world_not_found' } };
    }
    return { ok: true };
  };

  const requireKey = (
    request: FastifyRequest,
  ): string | { error: true; status: number; body: Record<string, unknown> } => {
    const key = parseEconomyIdempotencyKey(request.headers['idempotency-key']);
    if (key === null) {
      return {
        error: true,
        status: 400,
        body: {
          error: 'invalid_request',
          reason: 'Idempotency-Key obligatoria (8-128 caracteres seguros)',
        },
      };
    }
    return key;
  };

  const guard = async (
    request: FastifyRequest,
    reply: { code: (status: number) => { send: (body: unknown) => void } },
    run: () => Promise<unknown>,
  ): Promise<unknown> => {
    try {
      return await run();
    } catch (error) {
      const mapped = errorResponse(error);
      if (mapped !== null) {
        return reply.code(mapped.status).send(mapped.body);
      }
      throw error;
    }
  };

  app.get<{ Params: { worldId: string } }>(
    '/worlds/:worldId/economy/me',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (!world.ok) {
        return reply.code(world.status).send(world.body);
      }
      const auth = await authorizePlayer(request, options.principals, worldId);
      if (!auth.ok) {
        return reply
          .code(auth.status)
          .send({ error: auth.status === 401 ? 'unauthenticated' : 'forbidden' });
      }
      return guard(request, reply, async () =>
        options.service.getWallet(worldId, auth.principal?.playerId ?? ''),
      );
    },
  );

  app.post<{ Params: { worldId: string }; Body: unknown }>(
    '/worlds/:worldId/economy/transfers',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (!world.ok) {
        return reply.code(world.status).send(world.body);
      }
      const auth = await authorizePlayer(request, options.principals, worldId);
      if (!auth.ok) {
        return reply
          .code(auth.status)
          .send({ error: auth.status === 401 ? 'unauthenticated' : 'forbidden' });
      }
      const key = requireKey(request);
      if (typeof key === 'object') {
        return reply.code(key.status).send(key.body);
      }
      const body = request.body as Record<string, unknown> | null;
      const toCharacterId =
        typeof body?.['toCharacterId'] === 'string' ? body['toCharacterId'] : null;
      const amountMinor =
        typeof body?.['amountMinor'] === 'number' ? body['amountMinor'] : Number.NaN;
      if (toCharacterId === null || !Number.isSafeInteger(amountMinor)) {
        return reply
          .code(400)
          .send({ error: 'invalid_request', reason: 'se esperaba {toCharacterId, amountMinor}' });
      }
      return guard(request, reply, async () =>
        options.service.transfer({
          worldId,
          characterId: auth.principal?.playerId ?? '',
          toCharacterId,
          amountMinor,
          idempotencyKey: key,
        }),
      );
    },
  );

  app.get<{ Params: { worldId: string } }>(
    '/worlds/:worldId/economy/cadeca/rate',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (!world.ok) {
        return reply.code(world.status).send(world.body);
      }
      return guard(request, reply, async () => options.service.getCadecaRate(worldId));
    },
  );

  app.post<{ Params: { worldId: string }; Body: unknown }>(
    '/worlds/:worldId/economy/cadeca/quotes',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (!world.ok) {
        return reply.code(world.status).send(world.body);
      }
      const body = request.body as Record<string, unknown> | null;
      const nem = typeof body?.['nem'] === 'number' ? body['nem'] : Number.NaN;
      if (!Number.isSafeInteger(nem)) {
        return reply.code(400).send({ error: 'invalid_request', reason: 'se esperaba {nem}' });
      }
      return guard(request, reply, async () => options.service.quoteCadeca(worldId, nem, now()));
    },
  );

  app.post<{ Params: { worldId: string }; Body: unknown }>(
    '/worlds/:worldId/economy/cadeca/conversions',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (!world.ok) {
        return reply.code(world.status).send(world.body);
      }
      const auth = await authorizePlayer(request, options.principals, worldId);
      if (!auth.ok) {
        return reply
          .code(auth.status)
          .send({ error: auth.status === 401 ? 'unauthenticated' : 'forbidden' });
      }
      const key = requireKey(request);
      if (typeof key === 'object') {
        return reply.code(key.status).send(key.body);
      }
      const body = request.body as Record<string, unknown> | null;
      const nem = typeof body?.['nem'] === 'number' ? body['nem'] : Number.NaN;
      if (!Number.isSafeInteger(nem)) {
        return reply.code(400).send({ error: 'invalid_request', reason: 'se esperaba {nem}' });
      }
      const quoteId = body?.['quoteId'];
      if (
        quoteId !== undefined &&
        (typeof quoteId !== 'string' || !/^[0-9]{1,16}:[a-f0-9]{64}$/.test(quoteId))
      )
        return reply.code(400).send({ error: 'invalid_request' });
      return guard(request, reply, async () =>
        options.service.convertCadeca(
          {
            worldId,
            characterId: auth.principal?.playerId ?? '',
            nem,
            ...(quoteId !== undefined && { quoteId }),
            idempotencyKey: key,
          },
          now(),
        ),
      );
    },
  );

  app.get<{ Params: { worldId: string } }>(
    '/worlds/:worldId/economy/state-market/products',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (!world.ok) {
        return reply.code(world.status).send(world.body);
      }
      return guard(request, reply, async () => options.service.listStateProducts(worldId));
    },
  );

  app.post<{ Params: { worldId: string }; Body: unknown }>(
    '/worlds/:worldId/economy/state-market/purchases',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (!world.ok) {
        return reply.code(world.status).send(world.body);
      }
      const auth = await authorizePlayer(request, options.principals, worldId);
      if (!auth.ok) {
        return reply
          .code(auth.status)
          .send({ error: auth.status === 401 ? 'unauthenticated' : 'forbidden' });
      }
      const key = requireKey(request);
      if (typeof key === 'object') {
        return reply.code(key.status).send(key.body);
      }
      const body = request.body as Record<string, unknown> | null;
      const productId = typeof body?.['productId'] === 'string' ? body['productId'] : null;
      const units = typeof body?.['units'] === 'number' ? body['units'] : Number.NaN;
      if (productId === null || !Number.isSafeInteger(units)) {
        return reply
          .code(400)
          .send({ error: 'invalid_request', reason: 'se esperaba {productId, units}' });
      }
      return guard(request, reply, async () =>
        options.service.buyStateProduct({
          worldId,
          characterId: auth.principal?.playerId ?? '',
          productId,
          units,
          idempotencyKey: key,
        }),
      );
    },
  );

  app.get<{ Params: { worldId: string }; Querystring: { product?: string } }>(
    '/worlds/:worldId/economy/revolico/listings',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (!world.ok) {
        return reply.code(world.status).send(world.body);
      }
      return guard(request, reply, async () =>
        options.service.listRevolico(worldId, request.query?.product),
      );
    },
  );

  app.post<{ Params: { worldId: string }; Body: unknown }>(
    '/worlds/:worldId/economy/revolico/listings',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (!world.ok) {
        return reply.code(world.status).send(world.body);
      }
      const auth = await authorizePlayer(request, options.principals, worldId);
      if (!auth.ok) {
        return reply
          .code(auth.status)
          .send({ error: auth.status === 401 ? 'unauthenticated' : 'forbidden' });
      }
      const key = requireKey(request);
      if (typeof key === 'object') {
        return reply.code(key.status).send(key.body);
      }
      const body = request.body as Record<string, unknown> | null;
      const productId = typeof body?.['productId'] === 'string' ? body['productId'] : null;
      const units = typeof body?.['units'] === 'number' ? body['units'] : Number.NaN;
      const unitPriceMinor =
        typeof body?.['unitPriceMinor'] === 'number' ? body['unitPriceMinor'] : Number.NaN;
      if (
        productId === null ||
        !Number.isSafeInteger(units) ||
        !Number.isSafeInteger(unitPriceMinor)
      ) {
        return reply.code(400).send({
          error: 'invalid_request',
          reason: 'se esperaba {productId, units, unitPriceMinor}',
        });
      }
      return guard(request, reply, async () =>
        options.service.createRevolicoListing({
          worldId,
          sellerId: auth.principal?.playerId ?? '',
          productId,
          units,
          unitPriceMinor,
          idempotencyKey: key,
        }),
      );
    },
  );

  app.post<{ Params: { worldId: string; listingId: string }; Body: unknown }>(
    '/worlds/:worldId/economy/revolico/listings/:listingId/purchases',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (!world.ok) {
        return reply.code(world.status).send(world.body);
      }
      const auth = await authorizePlayer(request, options.principals, worldId);
      if (!auth.ok) {
        return reply
          .code(auth.status)
          .send({ error: auth.status === 401 ? 'unauthenticated' : 'forbidden' });
      }
      const key = requireKey(request);
      if (typeof key === 'object') {
        return reply.code(key.status).send(key.body);
      }
      const body = request.body as Record<string, unknown> | null;
      const units = typeof body?.['units'] === 'number' ? body['units'] : Number.NaN;
      if (!Number.isSafeInteger(units)) {
        return reply.code(400).send({ error: 'invalid_request', reason: 'se esperaba {units}' });
      }
      return guard(request, reply, async () =>
        options.service.buyRevolicoListing({
          worldId,
          buyerId: auth.principal?.playerId ?? '',
          listingId: request.params.listingId,
          units,
          idempotencyKey: key,
        }),
      );
    },
  );

  app.post<{ Params: { worldId: string; listingId: string } }>(
    '/worlds/:worldId/economy/revolico/listings/:listingId/cancellation',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (!world.ok) {
        return reply.code(world.status).send(world.body);
      }
      const auth = await authorizePlayer(request, options.principals, worldId);
      if (!auth.ok) {
        return reply
          .code(auth.status)
          .send({ error: auth.status === 401 ? 'unauthenticated' : 'forbidden' });
      }
      const key = requireKey(request);
      if (typeof key === 'object') {
        return reply.code(key.status).send(key.body);
      }
      return guard(request, reply, async () =>
        options.service.cancelRevolicoListing({
          worldId,
          sellerId: auth.principal?.playerId ?? '',
          listingId: request.params.listingId,
          idempotencyKey: key,
        }),
      );
    },
  );

  app.post<{ Params: { worldId: string }; Body: unknown }>(
    '/worlds/:worldId/economy/housing/transfers',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (!world.ok) {
        return reply.code(world.status).send(world.body);
      }
      const auth = await authorizePlayer(request, options.principals, worldId);
      if (!auth.ok) {
        return reply
          .code(auth.status)
          .send({ error: auth.status === 401 ? 'unauthenticated' : 'forbidden' });
      }
      const key = requireKey(request);
      if (typeof key === 'object') {
        return reply.code(key.status).send(key.body);
      }
      const body = request.body as Record<string, unknown> | null;
      const propertyRef = typeof body?.['propertyRef'] === 'string' ? body['propertyRef'] : null;
      const sellerId =
        typeof body?.['sellerCharacterId'] === 'string' ? body['sellerCharacterId'] : null;
      const priceMinor = typeof body?.['priceMinor'] === 'number' ? body['priceMinor'] : Number.NaN;
      if (propertyRef === null || sellerId === null || !Number.isSafeInteger(priceMinor)) {
        return reply.code(400).send({
          error: 'invalid_request',
          reason: 'se esperaba {propertyRef, sellerCharacterId, priceMinor}',
        });
      }
      return guard(request, reply, async () =>
        options.service.housingTransfer({
          worldId,
          buyerId: auth.principal?.playerId ?? '',
          sellerId,
          propertyRef,
          priceMinor,
          idempotencyKey: key,
        }),
      );
    },
  );

  // ── Administración: proveedor propio, deny-by-default (doc 45 §6) ──

  app.get<{ Params: { worldId: string } }>(
    '/worlds/:worldId/economy/admin/overview',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (!world.ok) {
        return reply.code(world.status).send(world.body);
      }
      const adminActor = await admins.resolve(request, worldId);
      if (adminActor === null) {
        return reply.code(403).send({ error: 'forbidden' });
      }
      return guard(request, reply, async () => options.service.adminOverview(worldId));
    },
  );

  app.get<{ Params: { worldId: string; journalId: string } }>(
    '/worlds/:worldId/economy/admin/journals/:journalId',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (!world.ok) {
        return reply.code(world.status).send(world.body);
      }
      const adminActor = await admins.resolve(request, worldId);
      if (adminActor === null) {
        return reply.code(403).send({ error: 'forbidden' });
      }
      return guard(request, reply, async () =>
        options.service.journalTrace(worldId, request.params.journalId),
      );
    },
  );

  app.post<{ Params: { worldId: string }; Body: unknown }>(
    '/worlds/:worldId/economy/admin/adjustments',
    async (request, reply) => {
      const worldId = request.params.worldId;
      const world = requireWorld(worldId);
      if (!world.ok) {
        return reply.code(world.status).send(world.body);
      }
      const adminActor = await admins.resolve(request, worldId);
      if (adminActor === null) {
        return reply.code(403).send({ error: 'forbidden' });
      }
      const key = requireKey(request);
      if (typeof key === 'object') {
        return reply.code(key.status).send(key.body);
      }
      const body = request.body as Record<string, unknown> | null;
      const targetCharacterId =
        typeof body?.['targetCharacterId'] === 'string' ? body['targetCharacterId'] : null;
      const currency = body?.['currency'];
      const deltaMinor = typeof body?.['deltaMinor'] === 'number' ? body['deltaMinor'] : Number.NaN;
      const reason = typeof body?.['reason'] === 'string' ? body['reason'] : '';
      const category = typeof body?.['category'] === 'string' ? body['category'] : '';
      if (
        targetCharacterId === null ||
        (currency !== 'CUP' && currency !== 'NEM' && currency !== 'CUP-R') ||
        !Number.isSafeInteger(deltaMinor) ||
        deltaMinor === 0 ||
        reason.trim().length < 8 ||
        category.trim().length < 3
      ) {
        return reply.code(400).send({
          error: 'invalid_request',
          reason: 'se esperaba {targetCharacterId, currency, deltaMinor≠0, reason≥8, category≥3}',
        });
      }
      return guard(request, reply, async () =>
        options.service.adminAdjust({
          worldId,
          adminActor,
          targetCharacterId,
          currency,
          deltaMinor,
          reason: reason.trim(),
          category: category.trim(),
          idempotencyKey: key,
        }),
      );
    },
  );
}
