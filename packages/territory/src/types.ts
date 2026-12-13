/**
 * Tipos del catálogo territorial administrativo de Cuba.
 *
 * El contenido procede de la referencia ONEI validada por
 * `tools/world-content` (PR #43). Es una jerarquía administrativa: no contiene
 * geometría, límites, barrios ni escenas.
 */

export type TerritoryType = 'country' | 'province' | 'special-municipality' | 'municipality';

export interface TerritoryRecord {
  readonly id: string;
  readonly type: TerritoryType;
  readonly name: string;
  readonly parentId: string | null;
  readonly administrativeCode: string | null;
  readonly description: string | null;
  readonly status: 'draft' | 'review' | 'published' | 'retired';
  readonly nameNote?: string;
}

export interface TerritorySource {
  readonly id: string;
  readonly title: string;
  readonly publisher: string;
  readonly url: string;
  readonly accessDate: string;
}

export interface TerritoryCounts {
  readonly records: number;
  readonly provinces: number;
  readonly municipalities: number;
  readonly specialMunicipalities: number;
  readonly municipalitiesIncludingSpecial: number;
  readonly firstLevel: number;
}

export interface TerritoryClientBundle {
  readonly format: string;
  readonly catalogId: string;
  readonly catalogRole: string;
  readonly contentVersion: string;
  readonly contentHash: string;
  readonly contractVersion: string;
  readonly schemaVersion: number;
  readonly source: TerritorySource | null;
  readonly notice: string;
  readonly counts: TerritoryCounts;
  readonly territories: readonly TerritoryRecord[];
}

/** Perfil ambiental de una zona jugable (VIS-001). Se declara por escena. */
export type EnvironmentProfile = 'INLAND' | 'COASTAL';

export interface TerritorySceneLink {
  readonly territoryId: string;
  readonly sceneId: string;
  readonly label: string;
  readonly environmentProfile: EnvironmentProfile;
  readonly synthetic: boolean;
  readonly inDevelopment: boolean;
  readonly published: boolean;
  readonly verified: boolean;
  readonly note: string;
}

export interface TerritoryAvailability {
  readonly registered: boolean;
  readonly selectableAsOrigin: boolean;
  readonly contentInDevelopment: boolean;
  readonly publishedContent: boolean;
  readonly verifiedPlayableScene: boolean;
  readonly retired: boolean;
}

export interface TerritoryFicha {
  readonly territory: TerritoryRecord;
  readonly parent: TerritoryRecord | null;
  readonly path: readonly TerritoryRecord[];
  readonly typeLabel: string;
  readonly municipalityCount: number | null;
  readonly scenes: readonly TerritorySceneLink[];
  readonly availability: TerritoryAvailability;
  readonly description: string | null;
  readonly source: TerritorySource | null;
}
