/**
 * Cliente de configuración inicial del personaje.
 *
 * El personaje ya existe: esta API lo completa y el servidor decide si el
 * cambio está permitido. La interfaz nunca envía identificadores de personaje.
 */
import type { ApiClient, ApiResult } from '../api/client';
import { apiClient } from '../api/defaultClient';
import {
  asRecord,
  readBoolean,
  readInteger,
  readNullableString,
  readString,
  ResponseShapeError,
} from '../api/validation';

export interface CharacterOrigin {
  readonly originTerritoryId: string;
  readonly municipalityId: string | null;
  readonly territoryName: string;
  readonly municipalityName: string | null;
  readonly label: string;
  readonly catalogVersion: string;
}

export interface CharacterAppearance {
  readonly skin: string;
  readonly hairStyle: string;
  readonly hairColor: string;
  readonly outfit: string;
  readonly accessory: string;
}

export interface OnboardingView {
  readonly worldId: string;
  readonly characterId: string;
  readonly displayName: string;
  readonly origin: CharacterOrigin | null;
  readonly appearance: CharacterAppearance | null;
  readonly completed: boolean;
  readonly completedAt: string | null;
  readonly version: number;
}

export interface OnboardingInput {
  readonly displayName: string;
  readonly origin: {
    readonly originTerritoryId: string;
    readonly municipalityId: string | null;
  };
  readonly appearance: CharacterAppearance;
}

export interface OnboardingApi {
  load(worldId: string, signal?: AbortSignal): Promise<ApiResult<OnboardingView>>;
  save(
    worldId: string,
    input: OnboardingInput,
    signal?: AbortSignal,
  ): Promise<ApiResult<{ onboarding: OnboardingView; replayed: boolean }>>;
}

function parseOrigin(value: unknown): CharacterOrigin | null {
  if (value === null) return null;
  const source = asRecord(value, 'onboarding.origin');
  return {
    originTerritoryId: readString(source, 'originTerritoryId', 'onboarding.origin'),
    municipalityId: readNullableString(source, 'municipalityId', 'onboarding.origin'),
    territoryName: readString(source, 'territoryName', 'onboarding.origin'),
    municipalityName: readNullableString(source, 'municipalityName', 'onboarding.origin'),
    label: readString(source, 'label', 'onboarding.origin'),
    catalogVersion: readString(source, 'catalogVersion', 'onboarding.origin'),
  };
}

function parseAppearance(value: unknown): CharacterAppearance | null {
  if (value === null) return null;
  const source = asRecord(value, 'onboarding.appearance');
  return {
    skin: readString(source, 'skin', 'onboarding.appearance'),
    hairStyle: readString(source, 'hairStyle', 'onboarding.appearance'),
    hairColor: readString(source, 'hairColor', 'onboarding.appearance'),
    outfit: readString(source, 'outfit', 'onboarding.appearance'),
    accessory: readString(source, 'accessory', 'onboarding.appearance'),
  };
}

export function parseOnboardingView(body: unknown): OnboardingView {
  const source = asRecord(body, 'onboarding');
  return {
    worldId: readString(source, 'worldId', 'onboarding'),
    characterId: readString(source, 'characterId', 'onboarding'),
    displayName: readString(source, 'displayName', 'onboarding'),
    origin: parseOrigin(source['origin']),
    appearance: parseAppearance(source['appearance']),
    completed: readBoolean(source, 'completed', 'onboarding'),
    completedAt: readNullableString(source, 'completedAt', 'onboarding'),
    version: readInteger(source, 'version', 'onboarding'),
  };
}

function parseLoad(body: unknown): OnboardingView {
  const source = asRecord(body, 'onboarding-response');
  return parseOnboardingView(source['onboarding']);
}

function parseSave(body: unknown): { onboarding: OnboardingView; replayed: boolean } {
  const source = asRecord(body, 'onboarding-save');
  if (typeof source['replayed'] !== 'boolean') {
    throw new ResponseShapeError('onboarding-save.replayed');
  }
  return {
    onboarding: parseOnboardingView(source['onboarding']),
    replayed: source['replayed'],
  };
}

export class HttpOnboardingApi implements OnboardingApi {
  readonly #client: ApiClient;

  constructor(client: ApiClient = apiClient) {
    this.#client = client;
  }

  load(worldId: string, signal?: AbortSignal): Promise<ApiResult<OnboardingView>> {
    return this.#client.request<OnboardingView>(
      `/worlds/${encodeURIComponent(worldId)}/players/me/onboarding`,
      { signal, parse: parseLoad },
    );
  }

  save(
    worldId: string,
    input: OnboardingInput,
    signal?: AbortSignal,
  ): Promise<ApiResult<{ onboarding: OnboardingView; replayed: boolean }>> {
    return this.#client.request<{ onboarding: OnboardingView; replayed: boolean }>(
      `/worlds/${encodeURIComponent(worldId)}/players/me/onboarding`,
      { method: 'PUT', body: input, signal, parse: parseSave },
    );
  }
}

export const onboardingApi = new HttpOnboardingApi();

export function onboardingErrorMessage(error: string, status: number): string {
  if (status === 0) {
    return error === 'timeout'
      ? 'El servidor tardó demasiado en responder. Inténtalo de nuevo.'
      : 'No se pudo contactar con el servidor. Revisa tu conexión.';
  }
  switch (error) {
    case 'invalid_display_name':
      return 'El nombre visible debe tener entre 3 y 32 letras, sin símbolos raros.';
    case 'invalid_origin':
      return 'La provincia o el municipio no son válidos.';
    case 'invalid_appearance':
      return 'La apariencia contiene una opción que el servidor no reconoce.';
    case 'onboarding_locked':
      return 'La configuración ya está confirmada y no se puede cambiar desde aquí.';
    case 'character_not_found':
      return 'El personaje no está disponible en este mundo.';
    case 'unauthenticated':
      return 'Tu sesión ha caducado. Entra de nuevo.';
    case 'invalid_csrf':
    case 'forbidden_origin':
      return 'La petición no se pudo verificar. Recarga la página.';
    default:
      return 'No se pudo guardar la configuración del personaje.';
  }
}
