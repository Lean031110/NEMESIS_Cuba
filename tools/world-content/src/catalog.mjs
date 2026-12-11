// Catalog bundle model: normalization, deterministic hashing, export.
//
// A catalog can live on disk as several files (world.json, locations.json,
// scenes.json, routes.json) or as one single-file bundle. Both forms normalize
// to the same logical records, so the content hash is identical after
// export -> re-import, and identical regardless of how records are split across
// files or ordered within them.
//
// Coordinates: world units, not pixels. A world declares
// `pixelsPerUnit` only for renderers; it never appears in stored geometry.
//
// Versioning:
//   schemaVersion 1 -> 2 added special-municipality/parcel/interior, the
//   catalogRole discriminator and administrativeCode. `schemaVersion` is part of
//   the hashed projection, so a v1 bundle and a v2 bundle never collide.

import { canonicalize, sha256Hex } from './canonical.mjs';

export const BUNDLE_FORMAT = 'nemesis.world-bundle/2';
export const LEGACY_BUNDLE_FORMATS = Object.freeze(['nemesis.world-bundle/1']);

export const SCHEMA_VERSION = 2;
export const SUPPORTED_SCHEMA_VERSIONS = Object.freeze([1, 2]);

export const CATALOG_ROLES = Object.freeze(['playable', 'reference']);

export class CatalogFormatError extends Error {
  constructor(message, code = 'CATALOG_FORMAT') {
    super(message);
    this.name = 'CatalogFormatError';
    this.code = code;
  }
}

export function emptyBundle(meta = {}) {
  return {
    bundleFormat: BUNDLE_FORMAT,
    schemaVersion: meta.schemaVersion ?? SCHEMA_VERSION,
    id: meta.id ?? 'empty',
    name: meta.name ?? 'Empty catalog',
    description: meta.description ?? '',
    contentVersion: meta.contentVersion ?? '0.0.0',
    status: meta.status ?? 'draft',
    dataProvenance: meta.dataProvenance ?? 'synthetic',
    catalogRole: meta.catalogRole ?? 'playable',
    provenanceNotes: meta.provenanceNotes ?? '',
    worlds: [],
    locations: [],
    scenes: [],
    assets: [],
    connections: [],
    sources: [],
  };
}

/** Merge any number of catalog files into one logical bundle. */
export function mergeCatalogs(manifest, catalogs) {
  const bundle = emptyBundle({
    schemaVersion: manifest.schemaVersion,
    id: manifest.id,
    name: manifest.name,
    description: manifest.description,
    contentVersion: manifest.contentVersion,
    status: manifest.status,
    dataProvenance: manifest.dataProvenance,
    catalogRole: manifest.catalogRole,
    provenanceNotes: manifest.provenanceNotes,
  });
  const seen = {
    worlds: new Set(),
    locations: new Set(),
    scenes: new Set(),
    assets: new Set(),
    connections: new Set(),
    sources: new Set(),
  };
  for (const catalog of catalogs) {
    const data = catalog.data ?? {};
    // A file may narrow the role (a routes file inside a reference pack is still
    // reference content); it may never silently promote content to playable.
    if (data.catalogRole === 'playable' && bundle.catalogRole !== 'playable') {
      throw new CatalogFormatError(
        `${catalog.path}: catalogRole "playable" conflicts with the manifest role "${bundle.catalogRole}"`,
        'ROLE_CONFLICT',
      );
    }
    for (const key of ['worlds', 'locations', 'scenes', 'assets', 'connections', 'sources']) {
      for (const item of data[key] ?? []) {
        if (item && typeof item.id === 'string' && seen[key].has(item.id)) {
          // Keep both: duplicate ids are a validation error, and silently
          // dropping one would hide it from the validator.
          bundle[key].push(item);
        } else {
          if (item && typeof item.id === 'string') seen[key].add(item.id);
          bundle[key].push(item);
        }
      }
    }
  }
  return bundle;
}

function byId(a, b) {
  const ka = typeof a?.id === 'string' ? a.id : '';
  const kb = typeof b?.id === 'string' ? b.id : '';
  if (ka !== kb) return ka < kb ? -1 : 1;
  return canonicalize(a ?? null) < canonicalize(b ?? null) ? -1 : 1;
}

/**
 * Stable projection of the catalog: ids are sorted so that file layout and
 * record order cannot change the digest. Derived counts are excluded.
 *
 * `schemaVersion` and `catalogRole` are included on purpose: a v1 payload and a
 * v2 payload with the same records are different data, and a reference pack must
 * never hash the same as a playable catalog.
 */
export function normalizeBundle(bundle) {
  return {
    bundleFormat: BUNDLE_FORMAT,
    schemaVersion: bundle.schemaVersion ?? SCHEMA_VERSION,
    id: bundle.id,
    contentVersion: bundle.contentVersion,
    dataProvenance: bundle.dataProvenance,
    catalogRole: bundle.catalogRole ?? 'playable',
    worlds: [...(bundle.worlds ?? [])].sort(byId),
    locations: [...(bundle.locations ?? [])].sort(byId),
    scenes: [...(bundle.scenes ?? [])].sort(byId),
    assets: [...(bundle.assets ?? [])].sort(byId),
    connections: [...(bundle.connections ?? [])].sort(byId),
    sources: [...(bundle.sources ?? [])].sort(byId),
  };
}

/** Deterministic SHA-256 of the catalog content. */
export function contentHash(bundle) {
  return sha256Hex(canonicalize(normalizeBundle(bundle)));
}

export function normalizedBytes(bundle) {
  return Buffer.byteLength(canonicalize(normalizeBundle(bundle)), 'utf8');
}

/**
 * Single-file export. Re-importing this object yields the same content hash.
 * `report` is optional derived validation data and is deliberately excluded
 * from the hash.
 */
export function exportBundle(bundle, { includeSources = true } = {}) {
  const normalized = normalizeBundle(bundle);
  // Deep-clone every collection so an exported bundle never shares mutable
  // references with the input bundle or with a service built from it.
  const clone = (value) => (value === undefined ? undefined : structuredClone(value));
  const out = {
    bundleFormat: BUNDLE_FORMAT,
    schemaVersion: normalized.schemaVersion,
    id: normalized.id,
    name: bundle.name,
    description: bundle.description,
    contentVersion: normalized.contentVersion,
    status: bundle.status,
    dataProvenance: normalized.dataProvenance,
    catalogRole: normalized.catalogRole,
    provenanceNotes: bundle.provenanceNotes,
    worlds: clone(normalized.worlds),
    locations: clone(normalized.locations),
    scenes: clone(normalized.scenes),
    assets: clone(normalized.assets),
    connections: clone(normalized.connections),
  };
  if (includeSources) out.sources = clone(normalized.sources);
  return out;
}

/** Compact, human-oriented summary used by `export-summary`. */
export function summarize(bundle, validation) {
  const byType = {};
  const byStatus = {};
  for (const location of bundle.locations) {
    byType[location.type] = (byType[location.type] ?? 0) + 1;
    byStatus[location.status] = (byStatus[location.status] ?? 0) + 1;
  }
  const sorted = (object) =>
    Object.fromEntries(Object.entries(object).sort(([a], [b]) => (a < b ? -1 : 1)));
  return {
    bundleFormat: BUNDLE_FORMAT,
    schemaVersion: bundle.schemaVersion ?? SCHEMA_VERSION,
    id: bundle.id,
    name: bundle.name,
    contentVersion: bundle.contentVersion,
    dataProvenance: bundle.dataProvenance,
    catalogRole: bundle.catalogRole ?? 'playable',
    counts: {
      worlds: bundle.worlds.length,
      locations: bundle.locations.length,
      scenes: bundle.scenes.length,
      assets: bundle.assets.length,
      connections: bundle.connections.length,
      sources: bundle.sources.length,
      locationsByType: sorted(byType),
      locationsByStatus: sorted(byStatus),
    },
    findings: validation
      ? {
          errors: validation.counts.errors,
          warnings: validation.counts.warnings,
          pending: validation.counts.pending,
        }
      : undefined,
    contentHash: contentHash(bundle),
  };
}
