export { resolveInteriorDoor } from './interior.mjs';
// Punto de entrada del registro geográfico nacional.
//
// Es un paquete ES sin dependencias de runtime. Los scripts de importación
// pueden usar `node:fs`; los consumidores del juego solo importan las funciones
// puras y los artefactos publicados.

export {
  GEO_BUNDLE_FORMAT,
  GEO_BUNDLE_SCHEMA_VERSION,
  GEO_SCENE_FORMAT,
  GEO_SCENE_SCHEMA_VERSION,
  FEATURE_KINDS,
  FEATURE_STATUSES,
  buildGeoBundle,
  bundleStats,
  computeGeoHash,
  extentFromFeatures,
  featuresInBox,
  localBounds,
  localBoxFromGeo,
  normalizeFeature,
  translateGeometry,
} from './bundle.mjs';

export {
  GEOMETRY_TYPES,
  GEOMETRY_FINDING,
  bboxContains,
  bboxIntersects,
  bboxOverlap,
  bboxUnion,
  boundariesCross,
  clipGeometryToBox,
  clipLineToBox,
  clipSegment,
  cloneGeometry,
  distancePointToLine,
  distancePointToSegment,
  forEachPosition,
  geometryArea,
  geometryBBox,
  geometryCenter,
  geometryLength,
  geometryOverlaps,
  isAreal,
  isLinear,
  lineLength,
  mapGeometry,
  normalizePolygonOrientation,
  pointInGeometry,
  pointInPolygon,
  pointInRing,
  pointOnSegment,
  polygonArea,
  projectPointOnSegment,
  quantizeGeometry,
  ringBBox,
  ringSelfIntersections,
  ringSignedArea,
  ringsOverlap,
  simplifyGeometry,
  simplifyLine,
  validateArealTopology,
  validateGeometry,
} from './geometry.mjs';

export {
  WGS84,
  WEB_MERCATOR,
  UTM_ZONES_CUBA,
  createLocalFrame,
  geoBBox,
  haversineMeters,
  metersPerDegree,
  quantizeMeters,
  transformGeometry,
  utmCentralMeridian,
  utmEpsg,
  utmScaleError,
  utmToWgs84,
  utmZoneForLongitude,
  webMercatorToWgs84,
  wgs84ToUtm,
  wgs84ToWebMercator,
} from './crs.mjs';

export {
  LICENSE_REGISTRY,
  SOURCE_KINDS,
  SOURCE_VALIDATION_STATES,
  attributionText,
  summarizeLicenses,
  validateFeatureProvenance,
  validateSources,
} from './provenance.mjs';

export {
  DEFAULT_OSM_LIMITS,
  ROAD_CLASSES,
  accessibilityOf,
  assembleRings,
  osmToFeatures,
  parseOsmXml,
  readOsmFile,
} from './osm-import.mjs';

export {
  GEO_CODES,
  SEVERITY,
  blockingFindings,
  buildingOverlapFindings,
  summarizeFindings,
  validateGeoBundle,
} from './validate.mjs';

export {
  RoadGraph,
  TRAVEL_MODES,
  buildRoadGraph,
  intersectionNodes,
  isPassable,
} from './road-graph.mjs';

export {
  LOD_LEVELS,
  LOD_PROFILES,
  buildSceneSet,
  hashScene,
  hashSceneSet,
  neighborScenes,
  planTiles,
  selectLod,
  verifyPortalContinuity,
} from './partition.mjs';

export { SCENE_STATES, createSceneStore, estimateSceneBytes } from './scene-store.mjs';

export {
  AVAILABILITY_KEYS,
  COVERAGE_STATES,
  DEFAULT_REGISTRY_PATH,
  DEFAULT_TERRITORY_PATH,
  GEO_REGISTRY_FORMAT,
  buildCoverageMatrix,
  derivePackageStates,
  highestState,
  loadCoverageInputs,
  renderCoverageMarkdown,
} from './coverage.mjs';

export {
  GeoValidationError,
  VALIDATED_GEO,
  VALIDATED_GEO_INSTANCES,
  assertValidatedGeo,
  createGeoService,
  loadGeoBundle,
  rebuildGeoBundle,
  validateGeoBundleObject,
} from './pipeline.mjs';
