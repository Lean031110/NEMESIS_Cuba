/**
 * Contrato HTTP del movimiento autoritativo (P2).
 *
 * El cliente envía intención (`direction`, `sequence`), versión esperada
 * (`If-Match`) y clave de idempotencia. La posición final, la velocidad, el
 * tiempo transcurrido y la colisión los decide el servidor.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  FIRST_NEIGHBORHOOD,
  isMovementDirection,
  type MovementDirection,
  type PlayerPosition,
} from '@nemesis/domain';
import type { AccessMode } from '@nemesis/geography';
import type { GeographyZoneView } from './geography-zone.js';
import type { PlayerPrincipal, PlayerPrincipalResolver } from './identity.js';

const compareStrings = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

export type DestinationRouteStatus = 'active' | 'arrived' | 'cancelled' | 'replaced';

/** Ruta canónica que calcula, persiste y avanza el servidor. */
export interface DestinationRouteView {
  readonly routeId: string;
  readonly status: DestinationRouteStatus;
  readonly destination: PlayerPosition;
  readonly path: readonly PlayerPosition[];
  readonly routeLength: number;
  readonly travelled: number;
  readonly remaining: number;
  readonly startedAtMs: number;
  readonly updatedAtMs: number;
  readonly arrivedAtMs: number | null;
}

export interface PlayerStateView {
  readonly worldId: string;
  readonly playerId: string;
  readonly x: number;
  readonly y: number;
  readonly facing: MovementDirection;
  readonly version: number;
  readonly sequence: number;
  readonly updatedAtMs: number;
  /** Ruta activa o última ruta conocida. Ausente en servicios heredados. */
  readonly route?: DestinationRouteView | null;
  /** Municipio y escala de la zona jugable actual. */
  readonly zone?: GeographyZoneView;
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

export interface DestinationRequest {
  readonly worldId: string;
  readonly principal: PlayerPrincipal;
  readonly destination: PlayerPosition;
  readonly sequence: number;
  readonly expectedVersion: number;
  readonly idempotencyKey: string;
  readonly nowMs: number;
}

export interface TravelRequest {
  readonly worldId: string;
  readonly principal: PlayerPrincipal;
  /** Código administrativo del municipio de destino. */
  readonly destination: string;
  readonly mode: AccessMode;
  readonly sequence: number;
  readonly expectedVersion: number;
  readonly idempotencyKey: string;
  readonly nowMs: number;
}

export interface InteriorEntryRequest {
  readonly worldId: string;
  readonly principal: PlayerPrincipal;
  /** Edificio interactivo al que el jugador pide entrar. */
  readonly buildingId: string;
  readonly sequence: number;
  readonly expectedVersion: number;
  readonly idempotencyKey: string;
  readonly nowMs: number;
}

export interface InteriorExitRequest {
  readonly worldId: string;
  readonly principal: PlayerPrincipal;
  readonly sequence: number;
  readonly expectedVersion: number;
  readonly idempotencyKey: string;
  readonly nowMs: number;
}

export interface CancelDestinationRequest {
  readonly worldId: string;
  readonly principal: PlayerPrincipal;
  readonly sequence: number;
  readonly expectedVersion: number;
  readonly idempotencyKey: string;
  readonly nowMs: number;
}

export type DestinationOutcome =
  | { readonly kind: 'ok'; readonly state: PlayerStateView; readonly replayed: boolean }
  | { readonly kind: 'version_conflict'; readonly state: PlayerStateView }
  | { readonly kind: 'sequence_conflict'; readonly state: PlayerStateView }
  | { readonly kind: 'idempotency_conflict' }
  | { readonly kind: 'invalid'; readonly reason: string };

export type InteriorOutcome =
  | { readonly kind: 'ok'; readonly state: PlayerStateView; readonly replayed: boolean }
  | { readonly kind: 'version_conflict'; readonly state: PlayerStateView }
  | { readonly kind: 'sequence_conflict'; readonly state: PlayerStateView }
  | { readonly kind: 'idempotency_conflict' }
  | { readonly kind: 'invalid'; readonly reason: string };

export type TravelOutcome =
  | { readonly kind: 'ok'; readonly state: PlayerStateView; readonly replayed: boolean }
  | { readonly kind: 'version_conflict'; readonly state: PlayerStateView }
  | { readonly kind: 'sequence_conflict'; readonly state: PlayerStateView }
  | { readonly kind: 'idempotency_conflict' }
  | { readonly kind: 'invalid'; readonly reason: string };

export interface MovementService {
  /** Crea el estado inicial en el punto de aparición si aún no existe. */
  getState(worldId: string, playerId: string, nowMs: number): Promise<PlayerStateView>;
  move(request: MovementRequest): Promise<MoveOutcome>;
  /** Crea o sustituye atómicamente la ruta activa (NC-103). */
  setDestination?(request: DestinationRequest): Promise<DestinationOutcome>;
  /** Cancela la ruta activa sin mover al personaje. */
  cancelDestination?(request: CancelDestinationRequest): Promise<DestinationOutcome>;
  /** Cambia de municipio con una ruta nacional validada por el servidor. */
  travel?(request: TravelRequest): Promise<TravelOutcome>;
  /** Entra en un interior si el servidor confirma acceso y distancia. */
  enterInterior?(request: InteriorEntryRequest): Promise<InteriorOutcome>;
  /** Sale del interior actual al acceso exterior del edificio. */
  exitInterior?(request: InteriorExitRequest): Promise<InteriorOutcome>;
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

/**
 * Resultado de interpretar `If-Match`.
 *
 * Se distingue **ausente** (428 `precondition_required`) de **inválido** (400):
 * RFC 9110 exige 428 cuando falta la precondición y 400 cuando la cabecera no
 * se puede interpretar. Solo se aceptan ETags **fuertes** con el formato exacto
 * `"<versión>"`; `W/"12"` no es una coincidencia válida de versión.
 */
export type IfMatchParse =
  | { readonly kind: 'version'; readonly version: number }
  | { readonly kind: 'missing' }
  | { readonly kind: 'invalid' };

export function parseIfMatch(value: string | string[] | undefined): IfMatchParse {
  if (value === undefined) {
    return { kind: 'missing' };
  }
  if (typeof value !== 'string') {
    return { kind: 'invalid' };
  }
  // ETag fuerte únicamente: comillas dobles, dígitos y nada más.
  const match = /^"(\d{1,15})"$/.exec(value.trim());
  if (match === null) {
    return { kind: 'invalid' };
  }
  const version = Number(match[1]);
  if (!Number.isSafeInteger(version) || version < 0) {
    return { kind: 'invalid' };
  }
  return { kind: 'version', version };
}

export function parseIdempotencyKey(value: string | string[] | undefined): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return IDEMPOTENCY_KEY_PATTERN.test(trimmed) ? trimmed : null;
}

export function parseDestinationBody(body: unknown): {
  destination: PlayerPosition;
  sequence: number;
} | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  const record = body as Record<string, unknown>;
  const keys = Object.keys(record).sort(compareStrings);
  if (keys.length !== 2 || keys[0] !== 'destination' || keys[1] !== 'sequence') return null;
  const destination = record['destination'];
  const sequence = record['sequence'];
  if (typeof sequence !== 'number' || !Number.isSafeInteger(sequence) || sequence < 1) {
    return null;
  }
  if (typeof destination !== 'object' || destination === null || Array.isArray(destination)) {
    return null;
  }
  const point = destination as Record<string, unknown>;
  const pointKeys = Object.keys(point).sort();
  if (pointKeys.length !== 2 || pointKeys[0] !== 'x' || pointKeys[1] !== 'y') return null;
  const x = point['x'];
  const y = point['y'];
  if (
    typeof x !== 'number' ||
    typeof y !== 'number' ||
    !Number.isSafeInteger(x) ||
    !Number.isSafeInteger(y) ||
    x < 0 ||
    y < 0
  ) {
    return null;
  }
  return { destination: { x, y }, sequence };
}

export function parseCancelBody(body: unknown): { sequence: number } | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  const record = body as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length !== 1 || keys[0] !== 'sequence') return null;
  const sequence = record['sequence'];
  if (typeof sequence !== 'number' || !Number.isSafeInteger(sequence) || sequence < 1) {
    return null;
  }
  return { sequence };
}

export function parseTravelBody(body: unknown): {
  destination: string;
  mode: AccessMode;
  sequence: number;
} | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  const record = body as Record<string, unknown>;
  const keys = Object.keys(record).sort(compareStrings);
  if (
    keys.length !== 3 ||
    keys[0] !== 'destination' ||
    keys[1] !== 'mode' ||
    keys[2] !== 'sequence'
  ) {
    return null;
  }
  const destination = record['destination'];
  const mode = record['mode'];
  const sequence = record['sequence'];
  if (typeof destination !== 'string' || !/^[0-9]{4}$/.test(destination)) return null;
  if (
    typeof mode !== 'string' ||
    !['walk', 'bike', 'motorcycle', 'car', 'bus', 'train', 'ferry', 'boat', 'air'].includes(mode)
  ) {
    return null;
  }
  if (typeof sequence !== 'number' || !Number.isSafeInteger(sequence) || sequence < 1) {
    return null;
  }
  return { destination, mode: mode as AccessMode, sequence };
}

export function parseInteriorEntryBody(body: unknown): {
  buildingId: string;
  sequence: number;
} | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  const record = body as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  if (keys.length !== 2 || keys[0] !== 'buildingId' || keys[1] !== 'sequence') return null;
  const buildingId = record['buildingId'];
  const sequence = record['sequence'];
  if (
    typeof buildingId !== 'string' ||
    !/^[a-z0-9][a-z0-9-]{2,95}$/.test(buildingId) ||
    typeof sequence !== 'number' ||
    !Number.isSafeInteger(sequence) ||
    sequence < 1
  ) {
    return null;
  }
  return { buildingId, sequence };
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
      ...(state.route === undefined ? {} : { route: state.route }),
      ...(state.zone === undefined ? {} : { zone: state.zone }),
    });
}

function sendOutcome(
  reply: FastifyReply,
  outcome: MoveOutcome | DestinationOutcome | TravelOutcome | InteriorOutcome,
): FastifyReply {
  switch (outcome.kind) {
    case 'moved':
    case 'ok':
      return sendState(reply, outcome.state, outcome.replayed);
    case 'version_conflict':
      // RFC 9110 §15.5.13: precondición no satisfecha → 412.
      return reply
        .code(412)
        .header('ETag', etag(outcome.state.version))
        .header('Cache-Control', 'no-store')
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
    '/worlds/:worldId/neighborhood',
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
      return reply.header('Cache-Control', 'private, max-age=60').send({
        id: FIRST_NEIGHBORHOOD.id,
        name: FIRST_NEIGHBORHOOD.name,
        municipality: FIRST_NEIGHBORHOOD.municipality,
        testOnly: FIRST_NEIGHBORHOOD.testOnly,
        width: FIRST_NEIGHBORHOOD.width,
        height: FIRST_NEIGHBORHOOD.height,
        spawn: FIRST_NEIGHBORHOOD.spawn,
        obstacles: FIRST_NEIGHBORHOOD.obstacles,
        places: FIRST_NEIGHBORHOOD.places,
      });
    },
  );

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

      // RFC 9110: falta la precondición → 428; cabecera ilegible → 400.
      const ifMatch = parseIfMatch(request.headers['if-match']);
      if (ifMatch.kind === 'missing') {
        return reply.code(428).send({
          error: 'precondition_required',
          reason: 'If-Match con la versión confirmada es obligatorio',
        });
      }
      if (ifMatch.kind === 'invalid') {
        return reply.code(400).send({
          error: 'invalid_request',
          reason: 'If-Match debe ser un ETag fuerte con el formato "<versión>"',
        });
      }

      const idempotencyKey = parseIdempotencyKey(request.headers['idempotency-key']);
      if (idempotencyKey === null) {
        return reply.code(400).send({
          error: 'invalid_request',
          reason: `Idempotency-Key obligatoria (8-${MAX_IDEMPOTENCY_KEY_LENGTH} caracteres seguros)`,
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

      return sendOutcome(reply, outcome);
    },
  );

  app.post<{ Params: { worldId: string }; Body: unknown }>(
    '/worlds/:worldId/players/me/movement/destination',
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
      if (options.service.setDestination === undefined) {
        return reply.code(503).send({ error: 'movement_destination_unavailable' });
      }
      const ifMatch = parseIfMatch(request.headers['if-match']);
      if (ifMatch.kind === 'missing') {
        return reply.code(428).send({ error: 'precondition_required' });
      }
      if (ifMatch.kind === 'invalid') {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      const idempotencyKey = parseIdempotencyKey(request.headers['idempotency-key']);
      if (idempotencyKey === null) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      const body = parseDestinationBody(request.body);
      if (body === null) {
        return reply.code(400).send({
          error: 'invalid_request',
          reason: 'se esperaba {destination:{x,y}, sequence} con enteros >= 0',
        });
      }
      const outcome = await options.service.setDestination({
        worldId,
        principal: auth.principal,
        destination: body.destination,
        sequence: body.sequence,
        expectedVersion: ifMatch.version,
        idempotencyKey,
        nowMs: readNow(),
      });
      return sendOutcome(reply, outcome);
    },
  );

  app.post<{ Params: { worldId: string }; Body: unknown }>(
    '/worlds/:worldId/players/me/movement/destination/cancel',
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
      if (options.service.cancelDestination === undefined) {
        return reply.code(503).send({ error: 'movement_destination_unavailable' });
      }
      const ifMatch = parseIfMatch(request.headers['if-match']);
      if (ifMatch.kind === 'missing') {
        return reply.code(428).send({ error: 'precondition_required' });
      }
      if (ifMatch.kind === 'invalid') {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      const idempotencyKey = parseIdempotencyKey(request.headers['idempotency-key']);
      if (idempotencyKey === null) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      const body = parseCancelBody(request.body);
      if (body === null) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      const outcome = await options.service.cancelDestination({
        worldId,
        principal: auth.principal,
        sequence: body.sequence,
        expectedVersion: ifMatch.version,
        idempotencyKey,
        nowMs: readNow(),
      });
      return sendOutcome(reply, outcome);
    },
  );

  app.post<{ Params: { worldId: string }; Body: unknown }>(
    '/worlds/:worldId/players/me/interiors/enter',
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
      if (options.service.enterInterior === undefined) {
        return reply.code(503).send({ error: 'interiors_unavailable' });
      }
      const ifMatch = parseIfMatch(request.headers['if-match']);
      if (ifMatch.kind === 'missing') {
        return reply.code(428).send({ error: 'precondition_required' });
      }
      if (ifMatch.kind === 'invalid') {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      const idempotencyKey = parseIdempotencyKey(request.headers['idempotency-key']);
      if (idempotencyKey === null) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      const body = parseInteriorEntryBody(request.body);
      if (body === null) {
        return reply.code(400).send({
          error: 'invalid_request',
          reason: 'se esperaba {buildingId, sequence} con identificador válido',
        });
      }
      const outcome = await options.service.enterInterior({
        worldId,
        principal: auth.principal,
        buildingId: body.buildingId,
        sequence: body.sequence,
        expectedVersion: ifMatch.version,
        idempotencyKey,
        nowMs: readNow(),
      });
      return sendOutcome(reply, outcome);
    },
  );

  app.post<{ Params: { worldId: string }; Body: unknown }>(
    '/worlds/:worldId/players/me/interiors/exit',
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
      if (options.service.exitInterior === undefined) {
        return reply.code(503).send({ error: 'interiors_unavailable' });
      }
      const ifMatch = parseIfMatch(request.headers['if-match']);
      if (ifMatch.kind === 'missing') {
        return reply.code(428).send({ error: 'precondition_required' });
      }
      if (ifMatch.kind === 'invalid') {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      const idempotencyKey = parseIdempotencyKey(request.headers['idempotency-key']);
      if (idempotencyKey === null) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      const body = parseCancelBody(request.body);
      if (body === null) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      const outcome = await options.service.exitInterior({
        worldId,
        principal: auth.principal,
        sequence: body.sequence,
        expectedVersion: ifMatch.version,
        idempotencyKey,
        nowMs: readNow(),
      });
      return sendOutcome(reply, outcome);
    },
  );

  app.post<{ Params: { worldId: string }; Body: unknown }>(
    '/worlds/:worldId/players/me/travel',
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
      if (options.service.travel === undefined) {
        return reply.code(503).send({ error: 'travel_unavailable' });
      }
      const ifMatch = parseIfMatch(request.headers['if-match']);
      if (ifMatch.kind === 'missing') {
        return reply.code(428).send({ error: 'precondition_required' });
      }
      if (ifMatch.kind === 'invalid') {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      const idempotencyKey = parseIdempotencyKey(request.headers['idempotency-key']);
      if (idempotencyKey === null) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      const body = parseTravelBody(request.body);
      if (body === null) {
        return reply.code(400).send({
          error: 'invalid_request',
          reason: 'se esperaba {destination:"NNNN", mode, sequence}',
        });
      }
      const outcome = await options.service.travel({
        worldId,
        principal: auth.principal,
        destination: body.destination,
        mode: body.mode,
        sequence: body.sequence,
        expectedVersion: ifMatch.version,
        idempotencyKey,
        nowMs: readNow(),
      });
      return sendOutcome(reply, outcome);
    },
  );
}
