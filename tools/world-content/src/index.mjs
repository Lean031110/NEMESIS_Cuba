// Public entry point of the World Content Registry package.
//
// Consumers (future game server, Phaser bridge, tools) import from here.

export {
  canonicalize,
  canonicalByteLength,
  sha256Hex,
  hashCatalogFiles,
  CanonicalError,
} from './canonical.mjs';
export {
  BUNDLE_FORMAT,
  SCHEMA_VERSION,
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
export { RouteGraph } from './route-graph.mjs';
export { CONTRACT_VERSION, createWorldService } from './contracts.mjs';
export {
  renderGraphReport,
  renderInspection,
  renderList,
  renderValidationReport,
} from './report.mjs';
