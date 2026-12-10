import type { OriginTerritoryId } from '@nemesis/domain';
import { apiRequest } from '../api/client';

/** Contrato del territorio de origen del personaje. */
export interface CharacterOriginView {
  readonly characterId: string;
  readonly originTerritoryId: OriginTerritoryId | null;
}

export function getCharacterOrigin(): Promise<CharacterOriginView> {
  return apiRequest<CharacterOriginView>('/auth/character/origin');
}

export function saveCharacterOrigin(
  originTerritoryId: OriginTerritoryId,
): Promise<CharacterOriginView> {
  return apiRequest<CharacterOriginView>('/auth/character/origin', {
    method: 'PUT',
    body: JSON.stringify({ originTerritoryId }),
  });
}
