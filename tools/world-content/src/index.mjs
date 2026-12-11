// Public entry point of the World Content Registry package.
//
// Consumers (game server, Phaser bridge, tools) import from here:
//
//   import { loadValidatedCatalog, createWorldService } from './tools/world-content/src/index.mjs';
//   const service = createWorldService(await loadValidatedCatalog());
//
// `loadCatalog` is exported for tooling that needs the raw files, but
// `createWorldService` refuses anything that did not pass the validator.

export {
  canonicalize,
  canonicalByteLength,
  sha256Hex,
  hashCatalogFiles,
  CanonicalError,
} from './canonical.mjs';
export {
  BUNDLE_FORMAT,
  CATALOG_ROLES,
  LEGACY_BUNDLE_FORMATS,
  SCHEMA_VERSION,
  SUPPORTED_SCHEMA_VERSIONS,
  CatalogFormatError,
  contentHash,
  emptyBundle,
  exportBundle,
  mergeCatalogs,
  normalizeBundle,
  normalizeBundle as normalize,
  summarize,
} from './catalog.mjs';
export {
  DEFAULT_CATALOG_PATH,
  DEFAULT_SCHEMA_PATH,
  PACKAGE_ROOT_DIR,
  bundleFromObject,
  bundleToCatalogs,
  loadCatalog,
  loadSchema,
} from './loader.mjs';
export {
  CatalogValidationError,
  VALIDATED_CATALOG,
  VALIDATED_INSTANCES,
  buildValidated,
  buildHash,
  ensureValid,
  loadValidatedCatalog,
  validateBundleObject,
} from './pipeline.mjs';
export { compileSchema, assertValid, SchemaCompileError } from './json-schema.mjs';
export {
  SEVERITY,
  validateCatalogBundle,
  indexCatalogs,
  featurePoints,
  inflate,
  pointInsideRect,
  rectContains,
  rectInsideRect,
  rectOverlap,
  shapeCenter,
} from './validator.mjs';
export { RouteGraph, PASSABLE_STATUSES, CONNECTION_STATUSES } from './route-graph.mjs';
export {
  CONTRACT_VERSION,
  createWorldService,
  createGraphView,
  assertValidatedCatalog,
  isValidatedCatalog,
  isTraversable,
  deepFreeze,
} from './contracts.mjs';
export {
  renderGraphReport,
  renderInspection,
  renderList,
  renderValidationReport,
} from './report.mjs';
