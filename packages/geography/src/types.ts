/**
 * Contratos de la geografía nacional.
 *
 * Cada registro declara su procedencia. La jerarquía administrativa procede de
 * la referencia ONEI; la geometría de juego es GAME_GENERATED y nunca se
 * presenta como cartografía oficial.
 */

export const SETTLEMENT_FORMAT = 'nemesis.settlement/1';
export const NATIONAL_MANIFEST_FORMAT = 'nemesis.national-geography/1';
export const ATLAS_FORMAT = 'nemesis.geographic-atlas/1';
export const GENERATOR_VERSION = '1.0.0';
export const GEOGRAPHY_CONTENT_VERSION = '2026.12.25';

/** Naturaleza de los datos. Es obligatorio clasificar cada elemento. */
export type ProvenanceClass =
  'ADMINISTRATIVE_REFERENCE' | 'REAL_REFERENCE' | 'GAME_GENERATED' | 'TEST_ONLY';

export interface Provenance {
  readonly class: ProvenanceClass;
  readonly sourceId: string | null;
  readonly sourceAccessDate: string | null;
  readonly generator: string | null;
  readonly generatorVersion: string | null;
  readonly seed: number | null;
  readonly contentVersion: string;
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Bounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Polígono cerrado implícitamente (el último punto conecta con el primero). */
export interface PolygonGeometry {
  readonly points: readonly Point[];
}

/** Perfil ambiental declarado por zona, no por provincia ni por municipio. */
export type EnvironmentProfile =
  'COASTAL' | 'INLAND' | 'RURAL' | 'URBAN' | 'MOUNTAIN' | 'INDUSTRIAL' | 'SPECIAL';

export type SettlementType =
  | 'metropolis'
  | 'provincial-capital'
  | 'municipal-seat'
  | 'medium-city'
  | 'town'
  | 'rural-community'
  | 'coastal-resort'
  | 'industrial-zone';

export type AdministrativeLevel = 'country' | 'province' | 'special-municipality' | 'municipality';

export interface AdministrativeRecord {
  readonly id: string;
  readonly type: AdministrativeLevel;
  readonly administrativeCode: string | null;
  readonly name: string;
  readonly parentId: string | null;
}

export interface AdministrativeCatalog {
  readonly format: 'nemesis.administrative-catalog/1';
  readonly contentVersion: string;
  readonly source: {
    readonly id: string;
    readonly title: string;
    readonly publisher: string;
    readonly url: string;
    readonly accessDate: string;
    readonly license: string;
  };
  readonly provenance: Provenance;
  readonly contentHash: string;
  readonly country: AdministrativeRecord;
  readonly provinces: readonly AdministrativeRecord[];
  readonly municipalities: readonly AdministrativeRecord[];
  readonly specialMunicipality: AdministrativeRecord;
  /** Los 168 municipios, incluido el municipio especial. */
  readonly allMunicipalities: readonly AdministrativeRecord[];
  readonly byId: ReadonlyMap<string, AdministrativeRecord>;
  readonly byCode: ReadonlyMap<string, AdministrativeRecord>;
}

export type AccessMode =
  'walk' | 'bike' | 'motorcycle' | 'car' | 'bus' | 'train' | 'ferry' | 'boat' | 'air';

export const ACCESS_MODES: readonly AccessMode[] = Object.freeze([
  'walk',
  'bike',
  'motorcycle',
  'car',
  'bus',
  'train',
  'ferry',
  'boat',
  'air',
]);

export type RoadClass =
  | 'avenue'
  | 'street'
  | 'residential'
  | 'alley'
  | 'highway'
  | 'rural-road'
  | 'pedestrian'
  | 'bridge'
  | 'tunnel'
  | 'ferry'
  | 'air-route';

export type RoadStatus = 'open' | 'closed';

export interface RoadNode {
  readonly id: string;
  readonly point: Point;
  readonly kind: 'intersection' | 'street-end' | 'entrance' | 'portal' | 'transport-stop';
  readonly parentId: string | null;
}

export interface StreetSegment {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly name: string;
  readonly roadClass: RoadClass;
  readonly polyline: readonly Point[];
  readonly lengthUnits: number;
  readonly allowedModes: readonly AccessMode[];
  readonly speedUnitsPerMinute: number;
  readonly restrictions: readonly string[];
  readonly status: RoadStatus;
}

export type BlockUse =
  'residential' | 'commercial' | 'institutional' | 'industrial' | 'open-space' | 'mixed';

export interface DistrictRecord {
  readonly id: string;
  readonly settlementId: string;
  readonly name: string;
  readonly use: BlockUse;
  readonly bounds: Bounds;
  readonly profile: readonly EnvironmentProfile[];
}

export interface BlockRecord {
  readonly id: string;
  readonly districtId: string;
  readonly bounds: Bounds;
  readonly use: BlockUse;
  readonly parkId: string | null;
}

export type BuildingArchetype =
  | 'bodega'
  | 'cadeca'
  | 'mercado'
  | 'escuela'
  | 'consultorio'
  | 'hospital'
  | 'farmacia'
  | 'postal'
  | 'delegacion'
  | 'banco'
  | 'restaurante'
  | 'cafeteria'
  | 'casa'
  | 'parque'
  | 'transporte'
  | 'taller'
  | 'gasolinera'
  | 'industria';

export type BuildingCategory =
  'residential' | 'commercial' | 'institutional' | 'public-space' | 'industrial' | 'transport';

export type BuildingSide = 'north' | 'south' | 'east' | 'west';

export interface EntranceSpec {
  readonly x: number;
  readonly y: number;
  readonly side: BuildingSide;
  readonly nodeId: string;
}

export interface BuildingRecord {
  readonly id: string;
  readonly blockId: string;
  readonly name: string;
  readonly archetype: BuildingArchetype;
  readonly category: BuildingCategory;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly entrance: EntranceSpec;
  readonly interactive: boolean;
  readonly decorative: boolean;
  readonly interiorId: string | null;
  readonly services: readonly string[];
  readonly hours: string | null;
  readonly status: 'open' | 'closed';
  readonly capacity: number;
}

export type RoomKind =
  | 'hall'
  | 'living'
  | 'kitchen'
  | 'bedroom'
  | 'bathroom'
  | 'counter'
  | 'ward'
  | 'office'
  | 'classroom'
  | 'storage';

export interface InteriorRoom {
  readonly id: string;
  readonly name: string;
  readonly kind: RoomKind;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface InteriorDoor {
  readonly id: string;
  /** `null` representa la puerta exterior del edificio. */
  readonly roomId: string | null;
  readonly x: number;
  readonly y: number;
  readonly connectsTo: string;
  readonly bidirectional: boolean;
}

export interface InteriorPlan {
  readonly id: string;
  readonly buildingId: string;
  readonly bounds: Bounds;
  readonly rooms: readonly InteriorRoom[];
  readonly doors: readonly InteriorDoor[];
  readonly spawn: Point;
  readonly exit: Point;
  readonly profile: readonly EnvironmentProfile[];
}

export interface ParkRecord {
  readonly id: string;
  readonly blockId: string;
  readonly name: string;
  readonly center: Point;
  readonly bounds: Bounds;
}

export interface ServiceRecord {
  readonly id: string;
  readonly buildingId: string;
  readonly service: string;
  readonly label: string;
  readonly app: 'social' | 'chat' | 'economy' | 'missions' | 'profile';
}

export interface PortalRecord {
  readonly id: string;
  readonly settlementId: string;
  readonly direction: 'north' | 'south' | 'east' | 'west';
  readonly point: Point;
  readonly nodeId: string;
  readonly targetMunicipalityId: string | null;
  readonly kind: 'road' | 'ferry' | 'air';
}

/** Calzada completa del renderizador. Una calle del grafo puede compartirla. */
export interface RoadStrip {
  readonly id: string;
  readonly name: string;
  readonly orientation: 'horizontal' | 'vertical';
  /** Borde superior/izquierdo de la calzada, en unidades de mundo locales. */
  readonly at: number;
  readonly width: number;
  readonly sidewalk: number;
  readonly roadClass: RoadClass;
}

export interface SettlementManifest {
  readonly format: typeof SETTLEMENT_FORMAT;
  readonly municipalityId: string;
  readonly municipalityCode: string;
  readonly provinceId: string;
  readonly provinceCode: string;
  readonly localityId: string;
  readonly localityName: string;
  readonly settlementType: SettlementType;
  readonly environmentTags: readonly EnvironmentProfile[];
  readonly anchors: {
    readonly national: Point;
    readonly provinceLocal: Point;
  };
  readonly seed: number;
  readonly generatorVersion: string;
  readonly contentVersion: string;
  readonly sceneId: string;
  readonly contentHash: string;
  readonly counts: {
    readonly districts: number;
    readonly blocks: number;
    readonly roadStrips: number;
    readonly nodes: number;
    readonly streets: number;
    readonly buildings: number;
    readonly interiorBuildings: number;
    readonly services: number;
    readonly portals: number;
  };
  readonly status: 'generated' | 'validated';
  readonly provenance: Provenance;
}

export interface LocalityRecord {
  readonly id: string;
  readonly municipalityId: string;
  readonly name: string;
  readonly type: SettlementType;
  readonly profile: readonly EnvironmentProfile[];
  readonly provenance: Provenance;
}

export interface SettlementPackage {
  readonly format: typeof SETTLEMENT_FORMAT;
  readonly manifest: SettlementManifest;
  readonly locality: LocalityRecord;
  readonly bounds: Bounds;
  readonly coast: {
    readonly side: 'north' | 'south';
    readonly seaHeight: number;
    readonly beachHeight: number;
  } | null;
  readonly districts: readonly DistrictRecord[];
  readonly blocks: readonly BlockRecord[];
  readonly roads: readonly RoadStrip[];
  readonly nodes: readonly RoadNode[];
  readonly streets: readonly StreetSegment[];
  readonly buildings: readonly BuildingRecord[];
  readonly parks: readonly ParkRecord[];
  readonly interiors: readonly InteriorPlan[];
  readonly services: readonly ServiceRecord[];
  readonly portals: readonly PortalRecord[];
  readonly spawn: Point;
  readonly hash: string;
}

export interface NationalMunicipalitySummary {
  readonly municipalityId: string;
  readonly municipalityCode: string;
  readonly municipalityName: string;
  readonly provinceId: string;
  readonly provinceCode: string;
  readonly provinceName: string;
  readonly localityId: string;
  readonly localityName: string;
  readonly settlementType: SettlementType;
  readonly environmentTags: readonly EnvironmentProfile[];
  readonly anchor: Point;
  readonly seed: number;
  readonly sceneId: string;
  readonly contentHash: string;
  readonly counts: SettlementManifest['counts'];
  readonly status: 'validated';
  readonly provenanceClass: ProvenanceClass;
}

export interface NationalManifest {
  readonly format: typeof NATIONAL_MANIFEST_FORMAT;
  readonly contentVersion: string;
  readonly generatorVersion: string;
  readonly administrativeCatalogHash: string;
  readonly generatedAt: string;
  readonly provinces: readonly {
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly municipalityCount: number;
    readonly anchor: Point;
  }[];
  readonly municipalities: readonly NationalMunicipalitySummary[];
  readonly totals: {
    readonly firstLevel: number;
    readonly municipalities: number;
    readonly localities: number;
    readonly scenes: number;
    readonly buildings: number;
    readonly streets: number;
    readonly interiors: number;
  };
  readonly manifestHash: string;
}

export interface RouteLink {
  readonly id: string;
  readonly fromMunicipalityId: string;
  readonly toMunicipalityId: string;
  readonly kind: 'road' | 'ferry' | 'air' | 'train';
  readonly roadClass: RoadClass;
  readonly distanceUnits: number;
  readonly allowedModes: readonly AccessMode[];
  readonly bidirectional: boolean;
  readonly restrictions: readonly string[];
}

export interface RouteLeg {
  readonly fromMunicipalityId: string;
  readonly toMunicipalityId: string;
  readonly mode: AccessMode;
  readonly transport: 'road' | 'ferry' | 'air' | 'train';
  readonly linkIds: readonly string[];
  readonly distanceUnits: number;
  readonly travelMinutes: number;
}

export interface RoutePlan {
  readonly from: string;
  readonly to: string;
  readonly mode: AccessMode;
  readonly legs: readonly RouteLeg[];
  readonly totalDistanceUnits: number;
  readonly totalMinutes: number;
  readonly transfers: number;
  readonly transportKinds: readonly ('road' | 'ferry' | 'air' | 'train')[];
}

export interface AtlasProvince {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly polygon: PolygonGeometry;
  readonly anchor: Point;
  readonly municipalities: readonly NationalMunicipalitySummary[];
}

export interface AtlasFeature {
  readonly id: string;
  readonly name: string;
  readonly kind: 'island' | 'cay' | 'river' | 'mountain-range' | 'lake' | 'bay' | 'peninsula';
  readonly geometry: PolygonGeometry | readonly Point[];
  readonly provenance: Provenance;
}

export interface NationalAtlas {
  readonly format: typeof ATLAS_FORMAT;
  readonly contentVersion: string;
  readonly country: PolygonGeometry;
  readonly provinces: readonly AtlasProvince[];
  readonly features: readonly AtlasFeature[];
  readonly routes: readonly RouteLink[];
  readonly notice: string;
  readonly provenance: Provenance;
}

export interface SettlementValidationFinding {
  readonly code: string;
  readonly severity: 'error' | 'warning';
  readonly message: string;
  readonly entityId: string | null;
}

export interface SettlementValidationReport {
  readonly ok: boolean;
  readonly findings: readonly SettlementValidationFinding[];
  readonly checks: readonly string[];
}
