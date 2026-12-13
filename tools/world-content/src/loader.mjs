// Catalog loading. Two supported layouts:
//
//   directory/                      single-file bundle
//     catalog.json                    <name>.json   { bundleFormat: "nemesis.world-bundle/1", worlds, locations, ... }
//     world.json
//     locations.json
//     scenes.json
//     routes.json
//
// Both normalize to the same logical bundle, so the content hash survives an
// export -> re-import round trip.

import { readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BUNDLE_FORMAT,
  CATALOG_ROLES,
  CatalogFormatError,
  LEGACY_BUNDLE_FORMATS,
  SCHEMA_VERSION,
  SUPPORTED_SCHEMA_VERSIONS,
  emptyBundle,
  mergeCatalogs,
} from './catalog.mjs';

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const DEFAULT_SCHEMA_PATH = path.join(PACKAGE_ROOT, 'schemas', 'world-catalog.schema.json');
export const DEFAULT_CATALOG_PATH = path.join(PACKAGE_ROOT, 'data', 'camaguey-demo');

export const PACKAGE_ROOT_DIR = PACKAGE_ROOT;

async function readJson(filePath) {
  let text;
  try {
    text = await readFile(filePath, 'utf8');
  } catch (error) {
    throw new CatalogFormatError(`cannot read ${filePath}: ${error.message}`, 'READ_FAILED');
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new CatalogFormatError(`${filePath} is not valid JSON: ${error.message}`, 'INVALID_JSON');
  }
}

const KNOWN_FORMATS = new Set([BUNDLE_FORMAT, ...LEGACY_BUNDLE_FORMATS]);

function assertManifest(manifest, filePath, { requireFiles = true } = {}) {
  if (!KNOWN_FORMATS.has(manifest?.bundleFormat)) {
    throw new CatalogFormatError(
      `${filePath}: "bundleFormat" must be "${BUNDLE_FORMAT}"${LEGACY_BUNDLE_FORMATS.length ? ` (legacy: ${LEGACY_BUNDLE_FORMATS.join(', ')})` : ''}`,
      'BAD_MANIFEST',
    );
  }
  if (!SUPPORTED_SCHEMA_VERSIONS.includes(manifest.schemaVersion)) {
    throw new CatalogFormatError(
      `${filePath}: "schemaVersion" must be one of ${SUPPORTED_SCHEMA_VERSIONS.join(', ')}`,
      'BAD_MANIFEST',
    );
  }
  if (manifest.catalogRole !== undefined && !CATALOG_ROLES.includes(manifest.catalogRole)) {
    throw new CatalogFormatError(
      `${filePath}: "catalogRole" must be one of ${CATALOG_ROLES.join(', ')}`,
      'BAD_MANIFEST',
    );
  }
  if (typeof manifest.id !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(manifest.id)) {
    throw new CatalogFormatError(
      `${filePath}: "id" must be a kebab-case catalog id`,
      'BAD_MANIFEST',
    );
  }
  if (!requireFiles && !Array.isArray(manifest.files)) return;
  if (!Array.isArray(manifest.files) || manifest.files.length === 0) {
    throw new CatalogFormatError(
      `${filePath}: "files" must be a non-empty array of JSON file names`,
      'BAD_MANIFEST',
    );
  }
  const seen = new Set();
  for (const file of manifest.files) {
    if (
      typeof file !== 'string' ||
      file.includes('..') ||
      path.isAbsolute(file) ||
      !file.endsWith('.json')
    ) {
      throw new CatalogFormatError(
        `${filePath}: unsafe or unsupported file entry ${JSON.stringify(file)}`,
        'BAD_MANIFEST',
      );
    }
    if (seen.has(file)) {
      throw new CatalogFormatError(`${filePath}: duplicate file entry ${file}`, 'BAD_MANIFEST');
    }
    seen.add(file);
  }
}

/**
 * Load a catalog from a directory or a single-file bundle.
 *
 * @param {string} input absolute or relative path
 * @param {{schemaPath?: string}} [options]
 * @returns {Promise<{source: string, kind: 'directory'|'bundle', manifest: object, catalogs: Array<{path: string, data: object}>, bundle: object, schemaPath: string}>}
 */
export async function loadCatalog(input = DEFAULT_CATALOG_PATH, options = {}) {
  const source = path.resolve(input);
  const schemaPath = options.schemaPath ?? DEFAULT_SCHEMA_PATH;

  if (!existsSync(source)) {
    throw new CatalogFormatError(`catalog not found: ${source}`, 'NOT_FOUND');
  }
  const info = await stat(source);

  if (info.isDirectory()) {
    const manifestPath = path.join(source, 'catalog.json');
    if (!existsSync(manifestPath)) {
      throw new CatalogFormatError(`${source}: missing catalog.json manifest`, 'BAD_MANIFEST');
    }
    const manifest = await readJson(manifestPath);
    assertManifest(manifest, manifestPath);

    const catalogs = [];
    for (const file of manifest.files) {
      const filePath = path.join(source, file);
      if (!existsSync(filePath)) {
        throw new CatalogFormatError(
          `${manifestPath}: declared file ${file} does not exist`,
          'MISSING_FILE',
        );
      }
      const data = await readJson(filePath);
      catalogs.push({ path: file, data, absolutePath: filePath });
    }

    const bundle = mergeCatalogs(manifest, catalogs);
    bundle.provenanceNotes = manifest.provenanceNotes ?? '';
    bundle.description = manifest.description ?? '';
    bundle.catalogRole = manifest.catalogRole ?? 'playable';
    return { source, kind: 'directory', manifest, catalogs, bundle, schemaPath };
  }

  const data = await readJson(source);
  const manifest = {
    bundleFormat: BUNDLE_FORMAT,
    schemaVersion: data.schemaVersion ?? SCHEMA_VERSION,
    id: data.id,
    name: data.name,
    description: data.description,
    contentVersion: data.contentVersion,
    status: data.status,
    dataProvenance: data.dataProvenance,
    catalogRole: data.catalogRole,
    provenanceNotes: data.provenanceNotes,
  };
  assertManifest(manifest, source, { requireFiles: false });

  if (isBundleObject(data)) {
    const catalogs = bundleToCatalogs(data);
    const bundle = mergeCatalogs(manifest, catalogs);
    bundle.description = data.description ?? '';
    bundle.provenanceNotes = data.provenanceNotes ?? '';
    return { source, kind: 'bundle', manifest, catalogs, bundle, schemaPath };
  }

  // A single catalog file (one kind) is also acceptable.
  const catalogs = [{ path: path.basename(source), data }];
  const bundle = mergeCatalogs(manifest, catalogs);
  return { source, kind: 'bundle', manifest, catalogs, bundle, schemaPath };
}

function isBundleObject(data) {
  return (
    data &&
    typeof data === 'object' &&
    ['worlds', 'locations', 'scenes', 'connections'].some((key) => Array.isArray(data[key]))
  );
}

/**
 * Split a single-file bundle into the four logical catalog files so each part is
 * schema-validated with its own `kind`. Paths are virtual and stable; they are
 * what findings point at.
 */
export function bundleToCatalogs(data) {
  const common = {
    schemaVersion: data.schemaVersion ?? SCHEMA_VERSION,
    contentVersion: data.contentVersion,
    status: data.status,
    dataProvenance: data.dataProvenance,
    catalogRole: data.catalogRole ?? 'playable',
  };
  return [
    {
      path: 'world.json',
      data: {
        ...common,
        kind: 'world',
        id: `${data.id}-world`,
        name: data.name,
        description: data.description,
        provenanceNotes: data.provenanceNotes,
        sources: data.sources ?? [],
        worlds: data.worlds ?? [],
      },
    },
    {
      path: 'locations.json',
      data: {
        ...common,
        kind: 'locations',
        id: `${data.id}-locations`,
        name: `${data.name} — locations`,
        description: data.description,
        locations: data.locations ?? [],
      },
    },
    {
      path: 'scenes.json',
      data: {
        ...common,
        kind: 'scenes',
        id: `${data.id}-scenes`,
        name: `${data.name} — scenes`,
        description: data.description,
        scenes: data.scenes ?? [],
      },
    },
    {
      path: 'assets.json',
      data: {
        ...common,
        kind: 'assets',
        id: `${data.id}-assets`,
        name: `${data.name} — assets`,
        description:
          'Asset registry: ids, review status and provenance. No binary content lives in this package.',
        assets: data.assets ?? [],
      },
    },
    {
      path: 'routes.json',
      data: {
        ...common,
        kind: 'routes',
        id: `${data.id}-routes`,
        name: `${data.name} — routes`,
        description: data.description,
        connections: data.connections ?? [],
      },
    },
  ];
}

/** Load a bundle straight from an in-memory object (tests, generators). */
export function bundleFromObject(
  data,
  { id = 'inline', name = 'Inline catalog', schemaPath = DEFAULT_SCHEMA_PATH } = {},
) {
  if (!data || typeof data !== 'object') {
    throw new CatalogFormatError('bundle object must be an object', 'BAD_BUNDLE');
  }
  const manifest = {
    bundleFormat: BUNDLE_FORMAT,
    schemaVersion: data.schemaVersion ?? SCHEMA_VERSION,
    id,
    name,
    contentVersion: data.contentVersion ?? '0.1.0',
    status: data.status ?? 'draft',
    dataProvenance: data.dataProvenance ?? 'synthetic',
    catalogRole: data.catalogRole ?? 'playable',
  };
  const payload = {
    ...data,
    id,
    name,
    schemaVersion: data.schemaVersion ?? SCHEMA_VERSION,
    catalogRole: data.catalogRole ?? 'playable',
  };
  const catalogs = bundleToCatalogs(payload);
  const bundle = mergeCatalogs(manifest, catalogs);
  bundle.description = data.description ?? '';
  bundle.provenanceNotes = data.provenanceNotes ?? '';
  return { source: '<memory>', kind: 'bundle', manifest, catalogs, bundle, schemaPath };
}

export async function loadSchema(schemaPath = DEFAULT_SCHEMA_PATH) {
  return readJson(schemaPath);
}

/** Serialize a bundle in the deterministic single-file export form. */
export { emptyBundle };
