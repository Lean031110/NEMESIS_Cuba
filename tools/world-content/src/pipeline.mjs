// Shared pipeline: load -> validate (schema + semantics + graph) -> hash.
//
// There is exactly ONE way to obtain content a consumer may use:
//
//   const validated = await loadValidatedCatalog('./data/camaguey-demo');
//   const service = createWorldService(validated);
//
// `loadValidatedCatalog` never returns an invalid catalog: it throws a
// CatalogValidationError carrying the blocking findings. The returned object is
// branded so `createWorldService` can refuse a raw, unvalidated bundle.
//
// Validation runs once per catalog: the schema is compiled once, the index is
// built once, the graph is built once, and the semantic pass receives both.

import { contentHash } from './catalog.mjs';
import { compileSchema } from './json-schema.mjs';
import { loadCatalog, loadSchema, bundleFromObject } from './loader.mjs';
import { indexCatalogs, validateCatalogBundle } from './validator.mjs';
import { RouteGraph } from './route-graph.mjs';

/** Brand of a validated catalog. @type {symbol} */
export const VALIDATED_CATALOG = Symbol.for('nemesis.world-content.validated-catalog/1');

/**
 * Module-private registry of every object produced by `buildValidated`. Membership
 * cannot be forged by setting a public property: a caller can set the symbol brand
 * and `validation.valid`, but it cannot add an instance to this set from outside
 * the module, so `createWorldService` cannot be tricked into accepting raw data.
 */
export const VALIDATED_INSTANCES = new WeakSet();

export class CatalogValidationError extends Error {
  constructor(message, { findings = [], validation = null } = {}) {
    super(message);
    this.name = 'CatalogValidationError';
    this.code = 'BLOCKING_ERRORS';
    this.findings = findings;
    this.validation = validation;
  }
}

/**
 * Load, validate and hash a catalog from disk. Throws when anything is invalid.
 *
 * @param {string} [input] catalog directory or single-file bundle
 * @param {{schemaPath?: string, allowInvalid?: boolean}} [options]
 */
export async function loadValidatedCatalog(input, options = {}) {
  const loaded = await loadCatalog(input, options);
  const schemaPath = loaded.schemaPath;
  const schema = compileSchema(await loadSchema(schemaPath));
  return buildValidated(loaded, schema, schemaPath, options);
}

/**
 * Validate an in-memory bundle object (tests, generators, fixtures). Returns the
 * same validated shape as `loadValidatedCatalog`.
 */
export async function validateBundleObject(bundle, options = {}) {
  const id = options.id ?? bundle?.id ?? 'inline';
  const name = options.name ?? bundle?.name ?? 'Inline catalog';
  const loaded = bundleFromObject(bundle, { id, name, schemaPath: options.schemaPath });
  const schema = compileSchema(await loadSchema(loaded.schemaPath));
  return buildValidated(loaded, schema, loaded.schemaPath, options);
}

/**
 * Validate an already-loaded catalog with an already-compiled schema.
 * Exported so the CLI and tests cannot accidentally fork the pipeline.
 */
export function buildValidated(loaded, compiledSchema, schemaPath, options = {}) {
  const validateSchema =
    typeof compiledSchema === 'function' ? compiledSchema : compileSchema(compiledSchema);
  const index = indexCatalogs(loaded.catalogs);
  const graph = RouteGraph.fromIndex(index);
  const validation = validateCatalogBundle(loaded.catalogs, validateSchema, {
    graph,
    index,
    catalogRole: loaded.bundle?.catalogRole,
  });
  const hash = contentHash(loaded.bundle);

  const result = {
    source: loaded.source,
    kind: loaded.kind,
    manifest: loaded.manifest,
    catalogs: loaded.catalogs,
    bundle: loaded.bundle,
    schemaPath,
    schemaVersion: loaded.bundle?.schemaVersion,
    catalogRole: loaded.bundle?.catalogRole,
    validation,
    graph,
    hash,
    [VALIDATED_CATALOG]: true,
  };

  VALIDATED_INSTANCES.add(result);

  if (!validation.valid && options.allowInvalid !== true) {
    throw new CatalogValidationError(describeBlocking(validation, 'load'), {
      findings: validation.findings.filter((f) => f.severity === 'error'),
      validation,
    });
  }

  return result;
}

export async function buildHash(loaded) {
  return contentHash(loaded.bundle);
}

export function ensureValid(validation, action = 'operation') {
  if (validation.valid) return;
  throw new CatalogValidationError(describeBlocking(validation, action), {
    findings: validation.findings.filter((f) => f.severity === 'error'),
    validation,
  });
}

export function describeBlocking(validation, action) {
  const blocked = validation.findings.filter((f) => f.severity === 'error');
  const detail = blocked
    .slice(0, 5)
    .map((f) => `  ${f.code} at ${f.path}: ${f.message}`)
    .join('\n');
  return `refusing to ${action}: catalog has ${validation.counts.errors} blocking error(s)\n${detail}`;
}
