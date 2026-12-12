/**
 * Configuración inicial del personaje.
 *
 * El registro ya crea un personaje por cuenta. Esta superficie no crea
 * personajes: completa el que existe con nombre visible, apariencia y origen
 * territorial, y lo bloquea después de la primera confirmación para que una
 * sesión no pueda reescribirlo en silencio.
 *
 * El origen se valida contra el catálogo administrativo compartido
 * (`@nemesis/territory`); la apariencia, contra el catálogo de dominio. El
 * cliente nunca decide qué valores son válidos.
 */
import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import {
  DEFAULT_APPEARANCE,
  isOriginTerritoryId,
  validateAppearance,
  type CharacterAppearance,
  type OriginTerritoryId,
} from '@nemesis/domain';
import { TERRITORY_CATALOG, getTerritory, validateOrigin } from '@nemesis/territory';
import { GAME_WORLD_ID_PATTERN } from './game.js';
import type { PlayerPrincipalResolver } from './identity.js';

export interface CharacterOriginView {
  /** Territorio de primer nivel: única fuente del origen. */
  readonly originTerritoryId: string;
  /** Municipio subordinado, validado contra ese territorio. */
  readonly municipalityId: string | null;
  readonly territoryName: string;
  readonly municipalityName: string | null;
  readonly label: string;
  readonly catalogVersion: string;
}

export interface OnboardingView {
  readonly worldId: string;
  readonly characterId: string;
  readonly displayName: string;
  readonly origin: CharacterOriginView | null;
  readonly appearance: CharacterAppearance | null;
  readonly completed: boolean;
  readonly completedAt: string | null;
  readonly version: number;
}

export type SaveOnboardingResult =
  | { readonly kind: 'saved'; readonly view: OnboardingView }
  | { readonly kind: 'unchanged'; readonly view: OnboardingView }
  | { readonly kind: 'locked'; readonly view: OnboardingView }
  | { readonly kind: 'not_found' };

export interface OnboardingService {
  get(worldId: string, characterId: string): Promise<OnboardingView | null>;
  save(
    worldId: string,
    characterId: string,
    input: ParsedOnboardingInput,
  ): Promise<SaveOnboardingResult>;
}

export interface OnboardingRouteOptions {
  readonly service: OnboardingService;
  readonly principals: PlayerPrincipalResolver;
}

export interface ParsedOnboardingInput {
  readonly displayName: string | null;
  readonly originTerritoryId: OriginTerritoryId;
  readonly municipalityId: string | null;
  readonly appearance: CharacterAppearance;
}

const DISPLAY_NAME_PATTERN = /^[\p{L}\p{M}][\p{L}\p{M} '.-]{1,30}$/u;

export function validateDisplayName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().replace(/\s+/g, ' ');
  if (trimmed.length < 3 || trimmed.length > 32) return null;
  if (!DISPLAY_NAME_PATTERN.test(trimmed)) return null;
  if (/ {2,}/.test(trimmed)) return null;
  return trimmed;
}

export type OnboardingInputError =
  'invalid_display_name' | 'invalid_origin' | 'invalid_appearance' | 'invalid_request';

export type OnboardingInputResult =
  | { readonly ok: true; readonly input: ParsedOnboardingInput }
  | { readonly ok: false; readonly error: OnboardingInputError; readonly field?: string };

function exactKeys(body: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(body).every((key) => allowed.includes(key));
}

export function parseOnboardingInput(body: unknown): OnboardingInputResult {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, error: 'invalid_request' };
  }
  const record = body as Record<string, unknown>;
  if (!exactKeys(record, ['displayName', 'origin', 'appearance'])) {
    return { ok: false, error: 'invalid_request' };
  }

  let displayName: string | null = null;
  if (record['displayName'] !== undefined) {
    displayName = validateDisplayName(record['displayName']);
    if (displayName === null) {
      return { ok: false, error: 'invalid_display_name', field: 'displayName' };
    }
  }

  const origin = record['origin'];
  if (typeof origin !== 'object' || origin === null || Array.isArray(origin)) {
    return { ok: false, error: 'invalid_origin', field: 'origin' };
  }
  const originRecord = origin as Record<string, unknown>;
  if (!exactKeys(originRecord, ['originTerritoryId', 'municipalityId'])) {
    return { ok: false, error: 'invalid_origin', field: 'origin' };
  }
  const originTerritoryId = originRecord['originTerritoryId'];
  const municipalityId = originRecord['municipalityId'] ?? null;
  if (
    !isOriginTerritoryId(originTerritoryId) ||
    (municipalityId !== null && typeof municipalityId !== 'string')
  ) {
    return { ok: false, error: 'invalid_origin', field: 'origin' };
  }
  const originValidation = validateOrigin(originTerritoryId, municipalityId);
  if (!originValidation.ok) {
    return { ok: false, error: 'invalid_origin', field: 'origin' };
  }

  const appearanceValidation = validateAppearance(record['appearance']);
  if (!appearanceValidation.ok) {
    return { ok: false, error: 'invalid_appearance', field: appearanceValidation.field };
  }

  return {
    ok: true,
    input: {
      displayName,
      originTerritoryId,
      municipalityId,
      appearance: appearanceValidation.appearance,
    },
  };
}

function originView(
  originTerritoryId: string,
  municipalityId: string | null,
): CharacterOriginView | null {
  if (!isOriginTerritoryId(originTerritoryId)) return null;
  const province = getTerritory(originTerritoryId);
  if (province === null) return null;
  let municipality: { name: string } | null = null;
  if (municipalityId !== null) {
    const candidate = getTerritory(municipalityId);
    if (
      candidate === null ||
      candidate.type !== 'municipality' ||
      candidate.parentId !== province.id
    ) {
      return null;
    }
    municipality = candidate;
  }
  return {
    originTerritoryId,
    municipalityId,
    territoryName: province.name,
    municipalityName: municipality?.name ?? null,
    label: municipality !== null ? `${municipality.name}, ${province.name}` : province.name,
    catalogVersion: TERRITORY_CATALOG.contentVersion,
  };
}

interface OnboardingRow {
  character_name: string;
  origin_territory_id: string | null;
  municipality_id: string | null;
  catalog_version: string | null;
  origin_updated_at: Date | null;
  skin: string | null;
  hair_style: string | null;
  hair_color: string | null;
  outfit: string | null;
  accessory: string | null;
  appearance_updated_at: Date | null;
}

function viewFromRow(worldId: string, characterId: string, row: OnboardingRow): OnboardingView {
  const hasOrigin = row.origin_territory_id !== null && row.origin_updated_at !== null;
  const hasAppearance =
    row.skin !== null &&
    row.hair_style !== null &&
    row.hair_color !== null &&
    row.outfit !== null &&
    row.accessory !== null;
  const completed = hasOrigin && hasAppearance;
  const dates = [row.origin_updated_at, row.appearance_updated_at].filter(
    (value): value is Date => value instanceof Date,
  );
  const completedAt =
    completed && dates.length > 0
      ? new Date(Math.max(...dates.map((value) => value.getTime()))).toISOString()
      : null;
  return {
    worldId,
    characterId,
    displayName: row.character_name,
    origin:
      row.origin_territory_id !== null
        ? originView(row.origin_territory_id, row.municipality_id)
        : null,
    appearance: hasAppearance
      ? {
          skin: row.skin!,
          hairStyle: row.hair_style!,
          hairColor: row.hair_color!,
          outfit: row.outfit!,
          accessory: row.accessory!,
        }
      : null,
    completed,
    completedAt,
    version: 1,
  };
}

const SELECT_SQL = `
  SELECT c.name AS character_name,
         c.origin_territory_id,
         o.municipality_id, o.catalog_version,
         o.updated_at AS origin_updated_at,
         a.skin, a.hair_style, a.hair_color, a.outfit, a.accessory,
         a.updated_at AS appearance_updated_at
    FROM character c
    LEFT JOIN character_origin o
      ON o.world_id = c.world_id AND o.character_id = c.character_id
    LEFT JOIN character_appearance a
      ON a.world_id = c.world_id AND a.character_id = c.character_id
   WHERE c.character_id = $1 AND c.world_id = $2`;

function sameAppearance(left: CharacterAppearance, right: CharacterAppearance): boolean {
  return (
    left.skin === right.skin &&
    left.hairStyle === right.hairStyle &&
    left.hairColor === right.hairColor &&
    left.outfit === right.outfit &&
    left.accessory === right.accessory
  );
}

export class CharacterOnboardingStore implements OnboardingService {
  readonly #pool: Pool;

  constructor(pool: Pool) {
    this.#pool = pool;
  }

  async get(worldId: string, characterId: string): Promise<OnboardingView | null> {
    const result = await this.#pool.query<OnboardingRow>(SELECT_SQL, [characterId, worldId]);
    const row = result.rows[0];
    return row === undefined ? null : viewFromRow(worldId, characterId, row);
  }

  async save(
    worldId: string,
    characterId: string,
    input: ParsedOnboardingInput,
  ): Promise<SaveOnboardingResult> {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      // Adquirir primero el bloqueo; el SELECT posterior ve también las filas
      // subordinadas que haya confirmado la transacción que nos hizo esperar.
      await client.query(
        'SELECT character_id FROM character WHERE character_id = $1 AND world_id = $2 FOR UPDATE',
        [characterId, worldId],
      );
      const current = await client.query<OnboardingRow>(SELECT_SQL, [characterId, worldId]);
      const row = current.rows[0];
      if (row === undefined) {
        await client.query('ROLLBACK');
        return { kind: 'not_found' };
      }

      const existing = viewFromRow(worldId, characterId, row);
      if (existing.completed) {
        const unchanged =
          existing.origin?.originTerritoryId === input.originTerritoryId &&
          existing.origin?.municipalityId === input.municipalityId &&
          existing.appearance !== null &&
          sameAppearance(existing.appearance, input.appearance) &&
          (input.displayName === null || input.displayName === existing.displayName);
        await client.query('COMMIT');
        return unchanged
          ? { kind: 'unchanged', view: existing }
          : { kind: 'locked', view: existing };
      }

      // Personajes anteriores (versión previa a 0025) pueden tener
      // `origin_territory_id` establecido pero sin fila en `character_origin`.
      // En ese caso se conserva el origen previo y solo se completan los
      // campos faltantes (municipio, apariencia, nombre). Intentar cambiar
      // un origen ya establecido se rechaza.
      const originLocked = row.origin_territory_id !== null;
      if (originLocked && row.origin_territory_id !== input.originTerritoryId) {
        await client.query('COMMIT');
        return { kind: 'locked', view: existing };
      }

      const now = new Date();
      const catalogVersion = TERRITORY_CATALOG.contentVersion;
      // La columna canónica vive en `character`; `character_origin` solo guarda
      // el municipio subordinado. El WHERE evita sobrescribir un origen fijado
      // por una petición concurrente. Si el origen ya estaba fijado (personaje
      // anterior) no se toca.
      if (!originLocked) {
        const originUpdate = await client.query(
          `UPDATE character
              SET origin_territory_id = $3, updated_at = $4
            WHERE character_id = $1 AND world_id = $2 AND origin_territory_id IS NULL`,
          [characterId, worldId, input.originTerritoryId, now],
        );
        if (originUpdate.rowCount === 0) {
          await client.query('ROLLBACK');
          return { kind: 'locked', view: existing };
        }
      }
      await client.query(
        `INSERT INTO character_origin
           (world_id, character_id, municipality_id, catalog_version, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $5)
         ON CONFLICT (world_id, character_id) DO UPDATE
           SET municipality_id = EXCLUDED.municipality_id,
               catalog_version = EXCLUDED.catalog_version,
               updated_at = EXCLUDED.updated_at`,
        [worldId, characterId, input.municipalityId, catalogVersion, now],
      );
      await client.query(
        `INSERT INTO character_appearance
           (world_id, character_id, skin, hair_style, hair_color, outfit, accessory, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8)
         ON CONFLICT (world_id, character_id) DO UPDATE
           SET skin = EXCLUDED.skin,
               hair_style = EXCLUDED.hair_style,
               hair_color = EXCLUDED.hair_color,
               outfit = EXCLUDED.outfit,
               accessory = EXCLUDED.accessory,
               version = character_appearance.version + 1,
               updated_at = EXCLUDED.updated_at`,
        [
          worldId,
          characterId,
          input.appearance.skin,
          input.appearance.hairStyle,
          input.appearance.hairColor,
          input.appearance.outfit,
          input.appearance.accessory,
          now,
        ],
      );
      if (input.displayName !== null && input.displayName !== row.character_name) {
        await client.query(
          `UPDATE character SET name = $3, updated_at = $4 WHERE character_id = $1 AND world_id = $2`,
          [characterId, worldId, input.displayName, now],
        );
      }
      await client.query(
        `INSERT INTO game_audit_log
           (id, world_id, actor_id, actor_kind, action, subject, details)
         VALUES ($1, $2, $3, 'player', 'character.onboarding.complete', $3, $4::jsonb)`,
        [
          randomUUID(),
          worldId,
          characterId,
          JSON.stringify({
            originTerritoryId: input.originTerritoryId,
            municipalityId: input.municipalityId,
            catalogVersion,
          }),
        ],
      );
      const saved = await client.query<OnboardingRow>(SELECT_SQL, [characterId, worldId]);
      const view = viewFromRow(worldId, characterId, saved.rows[0]!);
      await client.query('COMMIT');
      return { kind: 'saved', view };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
}

type AuthOk = { ok: true; playerId: string };
type AuthFail = { ok: false; status: 401 | 403 };

async function authorize(
  request: FastifyRequest,
  principals: PlayerPrincipalResolver,
  worldId: string,
): Promise<AuthOk | AuthFail> {
  const principal = await principals.resolve(request);
  if (principal === null) return { ok: false, status: 401 };
  if (principal.worldIds !== undefined && !principal.worldIds.includes(worldId)) {
    return { ok: false, status: 403 };
  }
  return { ok: true, playerId: principal.playerId };
}

export function registerOnboardingRoutes(
  app: FastifyInstance,
  options: OnboardingRouteOptions,
): void {
  const path = '/worlds/:worldId/players/me/onboarding';

  app.get<{ Params: { worldId: string } }>(path, async (request, reply) => {
    const worldId = request.params.worldId;
    if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
      return reply.code(404).send({ error: 'world_not_found' });
    }
    const auth = await authorize(request, options.principals, worldId);
    if (!auth.ok) {
      return reply
        .code(auth.status)
        .send({ error: auth.status === 401 ? 'unauthenticated' : 'forbidden' });
    }
    const view = await options.service.get(worldId, auth.playerId);
    if (view === null) {
      return reply.code(404).send({ error: 'character_not_found' });
    }
    return { onboarding: view, appearanceCatalog: { default: DEFAULT_APPEARANCE } };
  });

  app.put<{ Params: { worldId: string }; Body: unknown }>(path, async (request, reply) => {
    const worldId = request.params.worldId;
    if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
      return reply.code(404).send({ error: 'world_not_found' });
    }
    const auth = await authorize(request, options.principals, worldId);
    if (!auth.ok) {
      return reply
        .code(auth.status)
        .send({ error: auth.status === 401 ? 'unauthenticated' : 'forbidden' });
    }
    const parsed = parseOnboardingInput(request.body);
    if (!parsed.ok) {
      return reply.code(400).send({
        error: parsed.error,
        ...(parsed.field === undefined ? {} : { field: parsed.field }),
      });
    }
    const result = await options.service.save(worldId, auth.playerId, parsed.input);
    switch (result.kind) {
      case 'not_found':
        return reply.code(404).send({ error: 'character_not_found' });
      case 'locked':
        return reply.code(409).send({ error: 'onboarding_locked', onboarding: result.view });
      case 'unchanged':
        return reply.code(200).send({ onboarding: result.view, replayed: true });
      case 'saved':
        return reply.code(201).send({ onboarding: result.view, replayed: false });
    }
  });
}
