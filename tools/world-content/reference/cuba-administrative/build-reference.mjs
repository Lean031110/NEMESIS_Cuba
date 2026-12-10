#!/usr/bin/env node
// Build the Cuban administrative reference catalog.
//
//   node reference/cuba-administrative/build-reference.mjs           # write the JSON
//   node reference/cuba-administrative/build-reference.mjs --check   # fail if stale
//
// Output: reference/cuba-administrative/cuba-administrative.json
//
// The pack is a validation-valid catalog with catalogRole "reference":
//   country -> 15 provinces -> their municipalities
//   country -> 1 special municipality (Isla de la Juventud), itself one of the 168
// No geometry, no coordinates, no scenes, no routes, no playable flag.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  TERRITORIES,
  SPECIAL_MUNICIPALITY,
  EXPECTED,
  SOURCE_DPA,
  SOURCE_LEY_110,
  SOURCE_ANUARIO_2024,
} from './source.mjs';
import { formatJson } from '../../json-format.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const OUTPUT_PATH = path.join(HERE, 'cuba-administrative.json');

export const REFERENCE_ID = 'cuba-administrative';
export const COUNTRY_ID = 'cu';
export const WORLD_ID = null;

/** ASCII kebab-case slug used for stable ids. Accents are folded, never dropped silently. */
export function slugify(name) {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[–—]/g, '-')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function territorialRecord({ id, type, parentId, name, administrativeCode, metadata = {} }) {
  return {
    id,
    type,
    worldId: WORLD_ID,
    parentId,
    relationToParent: parentId ? 'contains' : null,
    sceneId: null,
    ...(administrativeCode ? { administrativeCode } : {}),
    name,
    description:
      type === 'country'
        ? 'Nodo raíz de la referencia territorial administrativa de Cuba. No es un mapa ni contiene geometría.'
        : `Unidad territorial administrativa de referencia: ${name}. Sin geometría, sin límites y sin contenido jugable.`,
    position: null,
    bounds: null,
    tags: ['reference', 'administrative', type],
    status: 'draft',
    contentVersion: '1.0.0',
    dataProvenance: 'official-reference',
    localization: { contentLang: 'es-CU', displayLang: 'es-CU' },
    assets: [],
    metadata: {
      sourceId: SOURCE_DPA.id,
      sourceAccessDate: SOURCE_DPA.accessDate,
      confidence: 'high-for-code-and-name',
      geometry: 'none',
      playable: false,
      ...metadata,
    },
  };
}

export function buildReferenceCatalog() {
  const locations = [
    territorialRecord({
      id: COUNTRY_ID,
      type: 'country',
      parentId: null,
      name: 'Cuba',
      metadata: {
        isoAlpha2: 'CU',
        note: 'Raíz de la jerarquía territorial; el país no tiene código administrativo numérico y no es una provincia.',
      },
    }),
  ];

  for (const territory of TERRITORIES) {
    const provinceId = `${COUNTRY_ID}-${slugify(territory.name)}`;
    locations.push(
      territorialRecord({
        id: provinceId,
        type: 'province',
        parentId: COUNTRY_ID,
        name: territory.name,
        administrativeCode: territory.code,
        metadata: {
          territoryCode: territory.code,
          municipalityCount: territory.municipalities.length,
          level: 'province',
        },
      }),
    );
    for (const [municipalityCode, name, extra] of territory.municipalities) {
      locations.push(
        territorialRecord({
          id: `${provinceId}-${slugify(name)}`,
          type: 'municipality',
          parentId: provinceId,
          name,
          administrativeCode: `${territory.code}${municipalityCode}`,
          metadata: {
            territoryCode: territory.code,
            municipalityCode,
            level: 'municipality',
            ...(extra?.nameNote ? { nameNote: extra.nameNote } : {}),
          },
        }),
      );
    }
  }

  const specialId = `${COUNTRY_ID}-${slugify(SPECIAL_MUNICIPALITY.name)}`;
  locations.push(
    territorialRecord({
      id: specialId,
      type: 'special-municipality',
      parentId: COUNTRY_ID,
      name: SPECIAL_MUNICIPALITY.name,
      administrativeCode: `${SPECIAL_MUNICIPALITY.code}${SPECIAL_MUNICIPALITY.municipalityCode}`,
      metadata: {
        territoryCode: SPECIAL_MUNICIPALITY.code,
        municipalityCode: SPECIAL_MUNICIPALITY.municipalityCode,
        level: 'special-municipality',
        note: 'Municipio especial: es una unidad de primer nivel y, a la vez, uno de los 168 municipios. No pertenece a ninguna provincia.',
      },
    }),
  );

  locations.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  return {
    bundleFormat: 'nemesis.world-bundle/2',
    schemaVersion: 2,
    id: REFERENCE_ID,
    name: 'Cuba — referencia territorial administrativa',
    description:
      'Las 15 provincias, el municipio especial Isla de la Juventud y los 168 municipios de Cuba, con sus códigos y nombres oficiales. Es una referencia administrativa, no un mapa jugable: no contiene geometrías, límites, barrios, coordenadas ni escenas.',
    contentVersion: '1.0.0',
    status: 'draft',
    dataProvenance: 'official-reference',
    catalogRole: 'reference',
    provenanceNotes:
      'Códigos y nombres tomados de la tabla oficial de la División Político-Administrativa publicada por la ONEI (territorios 21–35 y 40). Sin geometría. Los nombres de Isla de la Juventud, Camagüey, etc. conservan la grafía oficial con tildes. Solo se corrigieron tres grafías que la extracción de texto del PDF altera, y cada corrección queda registrada en metadata.nameNote. Ningún municipio de este paquete está marcado como jugable.',
    worlds: [],
    locations,
    scenes: [],
    assets: [],
    connections: [],
    sources: [SOURCE_DPA, SOURCE_LEY_110, SOURCE_ANUARIO_2024],
  };
}

export async function renderReference() {
  return formatJson(buildReferenceCatalog());
}

export function referenceCounts() {
  const catalog = buildReferenceCatalog();
  const count = (type) => catalog.locations.filter((location) => location.type === type).length;
  return {
    country: count('country'),
    provinces: count('province'),
    specialMunicipalities: count('special-municipality'),
    municipalities: count('municipality'),
    total: catalog.locations.length,
    expected: EXPECTED,
  };
}

async function main(argv) {
  const check = argv.includes('--check');
  const content = await renderReference();
  if (check) {
    let current = null;
    try {
      current = await readFile(OUTPUT_PATH, 'utf8');
    } catch {
      current = null;
    }
    if (current !== content) {
      process.stderr.write(
        `stale reference pack; run node reference/cuba-administrative/build-reference.mjs\n`,
      );
      return 1;
    }
    process.stdout.write(
      `reference pack up to date (${referenceCounts().total} territorial units)\n`,
    );
    return 0;
  }
  await mkdir(HERE, { recursive: true });
  await writeFile(OUTPUT_PATH, content, 'utf8');
  const counts = referenceCounts();
  process.stdout.write(
    `wrote ${path.relative(process.cwd(), OUTPUT_PATH)}: ${counts.provinces} provinces, ${counts.specialMunicipalities} special municipality, ${counts.municipalities} municipalities (${counts.municipalities + counts.specialMunicipalities} of 168 counting the special territory)\n`,
  );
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
  main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
