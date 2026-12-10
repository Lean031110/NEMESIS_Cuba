import { apiRequest } from '../api/client';

/** Contrato del territorio de origen del personaje. */
export interface CharacterOriginView {
  readonly characterId: string;
  readonly originTerritoryId: string | null;
}

export function getCharacterOrigin(): Promise<CharacterOriginView> {
  return apiRequest<CharacterOriginView>('/auth/character/origin');
}

export function saveCharacterOrigin(originTerritoryId: string): Promise<CharacterOriginView> {
  return apiRequest<CharacterOriginView>('/auth/character/origin', {
    method: 'PUT',
    body: JSON.stringify({ originTerritoryId }),
  });
}
