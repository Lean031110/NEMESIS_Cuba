/**
 * @nemesis/geography — geografía nacional de NÉMESIS CUBA.
 *
 * Módulos:
 * - Administración: catálogo ONEI de 16 territorios y 168 municipios.
 * - Geometría y nacional: silueta, provincias, islas, relieves y ríos.
 * - Generación: asentamientos deterministas con barrios, calles y edificios.
 * - Navegación: grafo local y red nacional con carretera, tren, ferri y avión.
 * - Streaming: sectores, caché, precarga y cancelación.
 * - Cobertura: manifiesto nacional y validación de los 168 municipios.
 */
export {
  ADMINISTRATIVE_CATALOG,
  auditAdministrativeCatalog,
  firstLevelTerritories,
  getAdministrativeRecord,
  getAdministrativeRecordByCode,
  municipalitiesOfProvince,
  provinceCapitalCode,
  provinceCapitalMunicipality,
} from './administrative.js';

export { canonicalize, contentHash, sha256Hex, type CanonicalValue } from './canonical.js';

export {
  area,
  boundsCenter,
  boundsContain,
  boundsIntersection,
  boundsOf,
  boundsOverlap,
  centroid,
  convexHull,
  distance,
  distanceToPolygonEdge,
  distanceToSegment,
  pointInBounds,
  pointInPolygon,
  polygonSelfIntersects,
  rectanglePolygon,
  signedArea,
} from './geometry.js';

export {
  COUNTRY_OUTLINE,
  NATIONAL_GAME_PROVENANCE,
  NATIONAL_SPINE,
  firstLevelCoverageCheck,
  localityIdFor,
  municipalityPlacement,
  municipalitySummary,
  nationalAtlas,
  nationalBoundingBox,
  nationalPlacements,
  provinceShapes,
  sceneIdFor,
  specialMunicipalityPolygon,
} from './national/catalog.js';

export { createRng, municipalitySeed, seedState, type DeterministicRng } from './rng.js';

export {
  generateSettlement,
  settlementContentHash,
  type GenerateSettlementOptions,
} from './settlement/generator.js';

export {
  ARCHETYPE_SPECS,
  ESSENTIAL_SERVICES,
  archetypeSpec,
  generateInterior,
  type ArchetypeSpec,
} from './settlement/buildings.js';

export {
  interiorForBuilding,
  validateBuildingAccess,
  validateInteriorExit,
  type AccessFailureReason,
  type AccessOutcome,
  type AccessRequest,
  type ExitOutcome,
} from './settlement/access.js';

export {
  SETTLEMENT_TEMPLATES,
  templateFor,
  type SettlementTemplate,
} from './settlement/templates.js';

export {
  exportSceneBundle,
  exportSettlementScene,
  verifySceneBundle,
  SCENE_PIXELS_PER_UNIT,
  type ExportedScene,
  type SceneArchetype,
  type SettlementSceneBundle,
} from './settlement/sceneExport.js';

export { validateSettlement } from './settlement/validate.js';

export {
  RoadGraph,
  effectiveSpeed,
  modeRoadSpeed,
  type GraphEdge,
  type GraphNode,
  type GraphPath,
  type PathOptions,
} from './navigation/graph.js';

export {
  nationalGraph,
  nationalRouteLinks,
  nearestIntersection,
  planNationalAlternatives,
  planNationalRoute,
  portalTargetsFor,
  routeWithinSettlement,
  settlementGraph,
  type NationalRouteResult,
} from './navigation/nationalNetwork.js';

export {
  DEFAULT_SECTOR_SIZE,
  partitionSettlement,
  sectorAt,
  sectorContainsPoint,
  sectorIdFor,
  sectorRing,
  sectorsForViewport,
  sectorsInBounds,
  type Sector,
  type SectorPartition,
} from './streaming/partition.js';

export {
  sectorHashFor,
  sectorPayload,
  verifySectorPayload,
  type SettlementSectorData,
  type SettlementSectorPayload,
} from './streaming/sectors.js';

export {
  SceneStreamManager,
  type SceneStreamOptions,
  type SceneStreamState,
  type SectorLoader,
  type SectorPayload,
} from './streaming/stream.js';

export {
  allMunicipalityPackages,
  allSceneBundles,
  buildAtlas,
  buildNationalManifest,
  coverageReport,
  municipalityByCode,
  municipalityPackage,
  nationalManifest,
  provinceName,
  provincePackages,
  provinceSceneBundle,
  verifyNationalManifest,
  type MunicipalityValidation,
  type NationalCoverageReport,
} from './coverage.js';

export { auditNationalGeography, type NationalGeographyAudit } from './nationalValidation.js';

export {
  ACCESS_MODES,
  ATLAS_FORMAT,
  GENERATOR_VERSION,
  GEOGRAPHY_CONTENT_VERSION,
  NATIONAL_MANIFEST_FORMAT,
  SETTLEMENT_FORMAT,
  type AccessMode,
  type AdministrativeCatalog,
  type AdministrativeRecord,
  type AtlasFeature,
  type AtlasProvince,
  type BlockRecord,
  type BlockUse,
  type BuildingArchetype,
  type BuildingCategory,
  type BuildingRecord,
  type Bounds,
  type DistrictRecord,
  type EnvironmentProfile,
  type InteriorDoor,
  type InteriorPlan,
  type InteriorRoom,
  type LocalityRecord,
  type NationalAtlas,
  type NationalManifest,
  type NationalMunicipalitySummary,
  type ParkRecord,
  type Point,
  type PolygonGeometry,
  type PortalRecord,
  type Provenance,
  type ProvenanceClass,
  type RoadClass,
  type RoadNode,
  type RoadStrip,
  type RouteLeg,
  type RouteLink,
  type RoutePlan,
  type ServiceRecord,
  type SettlementManifest,
  type SettlementPackage,
  type SettlementType,
  type SettlementValidationFinding,
  type SettlementValidationReport,
  type StreetSegment,
} from './types.js';
