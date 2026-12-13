/**
 * Tipos del catálogo territorial del cliente.
 *
 * El archivo `data/cuba-territories.json` lo genera
 * `tools/world-content/src/territory-export.mjs` a partir del paquete de
 * referencia administrativa, después de validarlo con el pipeline del registro.
 * No se edita a mano.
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
  /** Solo cuando la fuente oficial difiere de la extracción del PDF. */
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

/** Perfil ambiental de una zona jugable (VIS-001). Se declara por escena, nunca por provincia. */
export type EnvironmentProfile = 'INLAND' | 'COASTAL';

/**
 * Enlace explícito entre un territorio del catálogo y una escena del juego.
 * Sin este registro, un territorio está registrado pero no tiene escena.
 */
export interface TerritorySceneLink {
  readonly territoryId: string;
  readonly sceneId: string;
  readonly label: string;
  readonly environmentProfile: EnvironmentProfile;
  /** La geometría no representa cartografía real. */
  readonly synthetic: boolean;
  readonly inDevelopment: boolean;
  readonly published: boolean;
  /** Una escena solo es verificable con pruebas reproducibles de navegación. */
  readonly verified: boolean;
  readonly note: string;
}

/** Estados de disponibilidad, mantenidos por separado a propósito. */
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
  /** Solo en provincias: municipios registrados. El municipio especial no tiene hijos. */
  readonly municipalityCount: number | null;
  readonly scenes: readonly TerritorySceneLink[];
  readonly availability: TerritoryAvailability;
  readonly description: string | null;
  readonly source: TerritorySource | null;
}
