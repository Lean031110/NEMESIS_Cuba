// Shared pipeline: load -> validate (schema + semantics + graph) -> hash.
// The CLI and the tests use exactly this path, so a green test suite means the
// same code the CLI runs accepts the catalog.

export async function loadForCli(catalogPath, options = {}) {
  const { loadCatalog, loadSchema } = await import('./loader.mjs');
  const loaded = await loadCatalog(catalogPath, options);
  const schema = await loadSchema(loaded.schemaPath);
  return { ...loaded, schema };
}

export async function buildValidation(loaded) {
  const { validateCatalogBundle, RouteGraph } = await import('./index.mjs');
  const { contentHash } = await import('./catalog.mjs');
  const { compileSchema } = await import('./json-schema.mjs');

  let schemaRoot = loaded.schema;
  if (!schemaRoot) {
    const { loadSchema } = await import('./loader.mjs');
    schemaRoot = await loadSchema(loaded.schemaPath);
  }
  const validateSchema = compileSchema(schemaRoot);
  const preCheck = validateCatalogBundle(loaded.catalogs, validateSchema);
  const graph = RouteGraph.fromIndex(preCheck.index);
  const validation = validateCatalogBundle(loaded.catalogs, validateSchema, { graph, index: preCheck.index });
  const hash = contentHash(loaded.bundle);
  return { validation, graph, hash, index: preCheck.index };
}

export async function buildHash(loaded) {
  const { contentHash } = await import('./catalog.mjs');
  return contentHash(loaded.bundle);
}

export function ensureValid(validation, action = 'operation') {
  if (validation.valid) return;
  const blocked = validation.findings.filter((f) => f.severity === 'error');
  const detail = blocked
    .slice(0, 5)
    .map((f) => `  ${f.code} at ${f.path}: ${f.message}`)
    .join('\n');
  const error = new Error(
    `refusing to ${action}: catalog has ${validation.counts.errors} blocking error(s)\n${detail}`,
  );
  error.code = 'BLOCKING_ERRORS';
  error.findings = blocked;
  throw error;
}
