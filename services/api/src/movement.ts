/**
 * Contrato HTTP del movimiento autoritativo (P2).
 *
 * El cliente envía intención (`direction`, `sequence`), versión esperada
 * (`If-Match`) y clave de idempotencia. La posición final, la velocidad, el
 * tiempo transcurrido y la colisión los decide el servidor.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { isMovementDirection, type MovementDirection } from '@nemesis/domain';
import type { PlayerPrincipal, PlayerPrincipalResolver } from './identity.js';

export interface PlayerStateView {
  readonly worldId: string;
  readonly playerId: string;
  readonly x: number;
  readonly y: number;
  readonly facing: MovementDirection;
  readonly version: number;
  readonly sequence: number;
  readonly updatedAtMs: number;
}

export interface MovementRequest {
  readonly worldId: string;
  readonly principal: PlayerPrincipal;
  readonly direction: MovementDirection;
  readonly sequence: number;
  /** Versión exigida por `If-Match`; el cliente no puede elegir otra. */
  readonly expectedVersion: number;
  readonly idempotencyKey: string;
  /** Reloj del servidor, inyectable en pruebas. */
  readonly nowMs: number;
}

export type MoveOutcome =
  | { readonly kind: 'moved'; readonly state: PlayerStateView; readonly replayed: boolean }
  | { readonly kind: 'version_conflict'; readonly state: PlayerStateView }
  | { readonly kind: 'sequence_conflict'; readonly state: PlayerStateView }
  | { readonly kind: 'idempotency_conflict' }
  | { readonly kind: 'invalid'; readonly reason: string };

export interface MovementService {
  /** Crea el estado inicial en el punto de aparición si aún no existe. */
  getState(worldId: string, playerId: string, nowMs: number): Promise<PlayerStateView>;
  move(request: MovementRequest): Promise<MoveOutcome>;
}

export interface MovementRouteOptions {
  readonly service: MovementService;
  readonly principals: PlayerPrincipalResolver;
  readonly now?: () => number;
  readonly clock?: () => number;
}

export const WORLD_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;
export const MAX_IDEMPOTENCY_KEY_LENGTH = 128;
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;

export function parseIfMatch(
  value: string | string[] | undefined,
): { readonly version: number } | null {
  if (typeof value !== 'string') {
    return null;
  }
  const match = /^(?:W\/)?"?(\d{1,15})"?$/.exec(value.trim());
  if (match === null) {
    return null;
  }
  const version = Number(match[1]);
  return Number.isSafeInteger(version) && version >= 0 ? { version } : null;
}

export function parseIdempotencyKey(value: string | string[] | undefined): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return IDEMPOTENCY_KEY_PATTERN.test(trimmed) ? trimmed : null;
}

export function parseMoveBody(body: unknown): {
  direction: MovementDirection;
  sequence: number;
} | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return null;
  }
  const record = body as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  if (keys.length !== 2 || keys[0] !== 'direction' || keys[1] !== 'sequence') {
    return null;
  }
  const direction = record['direction'];
  const sequence = record['sequence'];
  if (!isMovementDirection(direction)) {
    return null;
  }
  if (typeof sequence !== 'number' || !Number.isSafeInteger(sequence) || sequence < 1) {
    return null;
  }
  return { direction, sequence };
}

function etag(version: number): string {
  return `"${version}"`;
}

function sendState(reply: FastifyReply, state: PlayerStateView, replayed: boolean): FastifyReply {
  return reply
    .header('ETag', etag(state.version))
    .header('Cache-Control', 'no-store')
    .header('Idempotency-Replayed', replayed ? 'true' : 'false')
    .send({
      worldId: state.worldId,
      playerId: state.playerId,
      x: state.x,
      y: state.y,
      facing: state.facing,
      version: state.version,
      sequence: state.sequence,
      updatedAtMs: state.updatedAtMs,
    });
}

async function authorize(
  request: FastifyRequest,
  principals: PlayerPrincipalResolver,
  worldId: string,
): Promise<
  | { readonly ok: true; readonly principal: PlayerPrincipal }
  | { readonly ok: false; readonly status: 401 | 403 }
> {
  const principal = await principals.resolve(request);
  if (principal === null) {
    return { ok: false, status: 401 };
  }
  if (principal.worldIds !== undefined && !principal.worldIds.includes(worldId)) {
    return { ok: false, status: 403 };
  }
  return { ok: true, principal };
}

export function registerMovementRoutes(app: FastifyInstance, options: MovementRouteOptions): void {
  const now = options.now ?? options.clock ?? (() => Date.now());
  const readNow = (): number => {
    const value = now();
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new Error(`reloj del servidor inválido: ${String(value)}`);
    }
    return value;
  };

  app.get<{ Params: { worldId: string } }>(
    '/worlds/:worldId/players/me/position',
    async (request, reply) => {
      const worldId = request.params.worldId;
      if (!WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const auth = await authorize(request, options.principals, worldId);
      if (!auth.ok) {
        return reply
          .code(auth.status)
          .send({ error: auth.status === 401 ? 'unauthenticated' : 'forbidden' });
      }

      const state = await options.service.getState(worldId, auth.principal.playerId, readNow());
      return sendState(reply, state, false);
    },
  );

  app.post<{ Params: { worldId: string }; Body: unknown }>(
    '/worlds/:worldId/players/me/movement',
    async (request, reply) => {
      const worldId = request.params.worldId;
      if (!WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const auth = await authorize(request, options.principals, worldId);
      if (!auth.ok) {
        return reply
          .code(auth.status)
          .send({ error: auth.status === 401 ? 'unauthenticated' : 'forbidden' });
      }

      const idempotencyKey = parseIdempotencyKey(request.headers['idempotency-key']);
      if (idempotencyKey === null) {
        return reply.code(400).send({
          error: 'invalid_request',
          reason: `Idempotency-Key obligatoria (8-${MAX_IDEMPOTENCY_KEY_LENGTH} caracteres seguros)`,
        });
      }

      const ifMatch = parseIfMatch(request.headers['if-match']);
      if (ifMatch === null) {
        return reply.code(428).send({
          error: 'precondition_required',
          reason: 'If-Match con la versión confirmada es obligatorio',
        });
      }

      const body = parseMoveBody(request.body);
      if (body === null) {
        return reply.code(400).send({
          error: 'invalid_request',
          reason:
            'se esperaba {direction, sequence} con dirección cardinal y secuencia entera >= 1',
        });
      }

      const outcome = await options.service.move({
        worldId,
        principal: auth.principal,
        direction: body.direction,
        sequence: body.sequence,
        expectedVersion: ifMatch.version,
        idempotencyKey,
        nowMs: readNow(),
      });

      switch (outcome.kind) {
        case 'moved':
          return sendState(reply, outcome.state, outcome.replayed);
        case 'version_conflict':
          return reply
            .code(409)
            .header('ETag', etag(outcome.state.version))
            .send({ error: 'version_conflict', current: outcome.state });
        case 'sequence_conflict':
          return reply
            .code(409)
            .header('ETag', etag(outcome.state.version))
            .send({ error: 'sequence_conflict', current: outcome.state });
        case 'idempotency_conflict':
          return reply.code(409).send({ error: 'idempotency_conflict' });
        case 'invalid':
          return reply.code(422).send({ error: 'invalid_move', reason: outcome.reason });
      }
    },
  );
}
