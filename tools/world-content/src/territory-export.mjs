// Client-safe territorial catalog export.
//
// The World Content Registry uses Node.js APIs (fs, crypto) and must not be
// bundled for the browser. This script validates the national administrative
// reference through the normal pipeline and writes a small, static, versioned
// JSON file that the web client imports. The client never reads the registry
// files, never re-implements hierarchy rules and never gets Node-only code.
//
// What is exported: id, type, name, parentId, administrativeCode, description
// and the optional nameNote. What is not exported: geometry, scenes, routes,
// assets, sources inventory or playable flags. The reference pack has none.
//
// Usage (from the repository root):
//   node tools/world-content/src/territory-export.mjs [--out <file>] [--check]
//
// `--check` fails when the committed client file differs from the catalog, so
// drift is detected in tests and CI.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONTRACT_VERSION, createWorldService, loadValidatedCatalog } from './index.mjs';

export const CLIENT_TERRITORY_FORMAT = 'nemesis.territory-client/1';

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO_ROOT = path.resolve(PACKAGE_ROOT, '..', '..');
export const REFERENCE_PATH = path.join(
  REPO_ROOT,
  'tools/world-content/reference/cuba-administrative/cuba-administrative.json',
);
export const DEFAULT_OUT = path.join(
  REPO_ROOT,
  'apps/web/src/territory/data/cuba-territories.json',
);

/** Expected counters of the administrative reference (docs/world-content/DATA_MODEL.md). */
export const EXPECTED_COUNTS = Object.freeze({
  records: 184,
  provinces: 15,
  municipalities: 167,
  specialMunicipalities: 1,
  municipalitiesIncludingSpecial: 168,
  firstLevel: 16,
});

const TYPE_ORDER = {
  country: 0,
  province: 1,
  'special-municipality': 2,
  municipality: 3,
};

/**
 * Build the client payload from a validated reference catalog. Pure apart from
 * the service getters, so tests can call it without touching the file system.
 */
export function buildTerritoryPayload(validated, service = createWorldService(validated)) {
  const source = validated.bundle.sources?.[0] ?? null;
  const country = service.listLocations({ type: 'country' })[0];
  if (country === undefined) throw new Error('reference catalog has no country root');

  const firstLevel = service.getChildren(country.id);
  const territories = [service.getLocation(country.id)];
  for (const territory of firstLevel) {
    territories.push(service.getLocation(territory.id));
    if (territory.type === 'province') {
      for (const municipality of service.getChildren(territory.id)) {
        territories.push(service.getLocation(municipality.id));
      }
    }
  }

  const records = territories.map((location) => {
    const metadata = service.getBuildingMetadata(location.id).metadata;
    const record = {
      id: location.id,
      type: location.type,
      name: location.name,
      parentId: location.parentId,
      administrativeCode: location.administrativeCode,
      description: service.getBuildingMetadata(location.id).description ?? null,
      status: location.status,
    };
    return metadata?.nameNote ? { ...record, nameNote: String(metadata.nameNote) } : record;
  });
  records.sort(
    (a, b) =>
      (TYPE_ORDER[a.type] ?? 9) - (TYPE_ORDER[b.type] ?? 9) ||
      String(a.administrativeCode ?? '').localeCompare(String(b.administrativeCode ?? '')) ||
      a.id.localeCompare(b.id),
  );

  const counts = countTerritories(records);
  assertExpectedCounts(counts);

  return {
    format: CLIENT_TERRITORY_FORMAT,
    catalogId: validated.bundle.id,
    catalogRole: validated.catalogRole,
    contentVersion: validated.bundle.contentVersion,
    contentHash: validated.hash,
    contractVersion: CONTRACT_VERSION,
    schemaVersion: validated.schemaVersion,
    source: source
      ? {
          id: source.id,
          title: source.title,
          publisher: source.publisher,
          url: source.url,
          accessDate: source.accessDate,
        }
      : null,
    notice:
      'Referencia administrativa: nombres, códigos y jerarquía. No contiene geometría, límites, barrios ni escenas. Estar registrado no significa ser jugable.',
    counts,
    territories: records,
  };
}

export function countTerritories(records) {
  const byType = (type) => records.filter((record) => record.type === type).length;
  const provinces = byType('province');
  const specialMunicipalities = byType('special-municipality');
  const municipalities = byType('municipality');
  return {
    records: records.length,
    provinces,
    municipalities,
    specialMunicipalities,
    municipalitiesIncludingSpecial: municipalities + specialMunicipalities,
    firstLevel: provinces + specialMunicipalities,
  };
}

export function assertExpectedCounts(counts) {
  for (const [key, expected] of Object.entries(EXPECTED_COUNTS)) {
    if (counts[key] !== expected) {
      throw new Error(`territory export: expected ${key}=${expected}, got ${counts[key]}`);
    }
  }
}

export function renderTerritoryJson(payload) {
  return `${JSON.stringify(payload, null, 2)}\n`;
}

function parseArgs(argv) {
  const flags = { check: false, out: DEFAULT_OUT };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--check') flags.check = true;
    else if (arg === '--out') {
      const value = argv[index + 1];
      if (!value) throw new Error('--out needs a path');
      flags.out = path.resolve(value);
      index += 1;
    } else if (arg === '--help' || arg === '-h') {
      flags.help = true;
    } else {
      throw new Error(`unknown argument: ${arg}`);
    }
  }
  return flags;
}

async function main(argv, io) {
  let flags;
  try {
    flags = parseArgs(argv);
  } catch (error) {
    io.err(`error: ${error.message}\n`);
    return 2;
  }
  if (flags.help) {
    io.out('Usage: node tools/world-content/src/territory-export.mjs [--out <file>] [--check]\n');
    return 0;
  }

  let payload;
  try {
    const validated = await loadValidatedCatalog(REFERENCE_PATH);
    payload = buildTerritoryPayload(validated);
  } catch (error) {
    io.err(`error: ${error.message}\n`);
    return 1;
  }

  const text = renderTerritoryJson(payload);
  if (flags.check) {
    let current = null;
    try {
      current = await readFile(flags.out, 'utf8');
    } catch {
      current = null;
    }
    if (current === text) {
      io.out(`client territory catalog is up to date (${payload.counts.records} records)\n`);
      return 0;
    }
    io.err(
      `error: ${path.relative(REPO_ROOT, flags.out)} is stale or missing. Run: node tools/world-content/src/territory-export.mjs\n`,
    );
    return 1;
  }

  await mkdir(path.dirname(flags.out), { recursive: true });
  await writeFile(flags.out, text, 'utf8');
  io.out(
    `wrote ${path.relative(REPO_ROOT, flags.out)}: ${payload.counts.records} records, ` +
      `${payload.counts.firstLevel} first-level territories, ` +
      `${payload.counts.municipalitiesIncludingSpecial} municipalities\n`,
  );
  io.out(`content sha256: ${payload.contentHash}\n`);
  return 0;
}

const isDirectRun = (() => {
  if (!process.argv[1]) return false;
  try {
    return path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
})();

if (isDirectRun) {
  main(process.argv.slice(2), {
    out: (text) => process.stdout.write(text),
    err: (text) => process.stderr.write(text),
  }).then((code) => {
    process.exitCode = code;
  });
}
