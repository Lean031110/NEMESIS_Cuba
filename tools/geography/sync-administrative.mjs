#!/usr/bin/env node
// Sincroniza el catálogo administrativo del paquete de geografía con la
// referencia ONEI validada del repositorio.
//
// La referencia no contiene geometría. Este script copia únicamente los datos
// administrativos (ids, códigos, nombres y jerarquía) y calcula un hash estable
// para que CI detecte cualquier deriva sin volver a leer la fuente original.
//
// Uso:
//   node tools/geography/sync-administrative.mjs [--check]

import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');

const compareStrings = (left, right) => (left < right ? -1 : left > right ? 1 : 0);
const sourcePath = resolve(
  root,
  'tools/world-content/reference/cuba-administrative/cuba-administrative.json',
);
const targetPath = resolve(root, 'packages/geography/src/data/administrative.generated.ts');

const EXPECTED_FIRST_LEVEL = 16;
const EXPECTED_MUNICIPALITIES = 168;

function canonical(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  const keys = Object.keys(value).sort(compareStrings);
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
}

function hash(value) {
  return createHash('sha256').update(canonical(value)).digest('hex');
}

const raw = JSON.parse(await readFile(sourcePath, 'utf8'));
const locations = raw.locations ?? [];
const country = locations.find((location) => location.type === 'country');
const provinces = locations
  .filter((location) => location.type === 'province')
  .sort((a, b) => a.administrativeCode.localeCompare(b.administrativeCode));
const specialMunicipality = locations.find((location) => location.type === 'special-municipality');
const municipalities = locations
  .filter((location) => location.type === 'municipality')
  .sort((a, b) => a.administrativeCode.localeCompare(b.administrativeCode));

if (country === undefined) throw new Error('la referencia no contiene el país');
if (specialMunicipality === undefined) throw new Error('falta el municipio especial');
if (provinces.length !== EXPECTED_FIRST_LEVEL - 1) {
  throw new Error(`se esperaban 15 provincias y hay ${provinces.length}`);
}
if (municipalities.length !== EXPECTED_MUNICIPALITIES - 1) {
  throw new Error(`se esperaban 167 municipios y hay ${municipalities.length}`);
}

/**
 * Capitales administrativas usadas para jerarquizar la red vial del juego.
 * Es información administrativa de referencia; la ubicación de la ciudad en el
 * mapa es GAME_GENERATED. La provincia de La Habana tiene como capital la ciudad
 * de La Habana, que no es un municipio propio de la DPA vigente: en el juego se
 * representa con Plaza de la Revolución y esa decisión queda marcada.
 */
const CAPITAL_CODES = {
  21: '2108',
  22: '2209',
  23: '2302',
  24: '2402',
  25: '2501',
  26: '2609',
  27: '2707',
  28: '2807',
  29: '2908',
  30: '3008',
  31: '3105',
  32: '3206',
  33: '3304',
  34: '3406',
  35: '3509',
  4001: '4001',
};

const records = [country, ...provinces, specialMunicipality, ...municipalities];
for (const province of [...provinces, specialMunicipality]) {
  const capitalCode = CAPITAL_CODES[province.administrativeCode];
  if (capitalCode === undefined) {
    throw new Error(`falta capital para el territorio ${province.administrativeCode}`);
  }
  if (capitalCode === '4001') {
    if (province.type !== 'special-municipality') {
      throw new Error('la capital 4001 solo puede pertenecer al municipio especial');
    }
    continue;
  }
  const exists = municipalities.some(
    (municipality) =>
      municipality.administrativeCode === capitalCode && municipality.parentId === province.id,
  );
  if (!exists) {
    throw new Error(
      `la capital ${capitalCode} no pertenece a la provincia ${province.administrativeCode}`,
    );
  }
}

const projection = records
  .map((record) => ({
    id: record.id,
    type: record.type,
    administrativeCode: record.administrativeCode ?? null,
    name: record.name,
    parentId: record.parentId ?? null,
  }))
  .sort((a, b) => a.id.localeCompare(b.id));
const catalogHash = hash(projection);

const header = `// GENERADO POR tools/geography/sync-administrative.mjs. NO EDITAR A MANO.
//
// Fuente: ${raw.name} (${raw.contentVersion}), referencia ONEI con acceso
// ${raw.metadata?.sourceAccessDate ?? 'sin fecha declarada'}. Solo datos
// administrativos: la geometría jugable vive en el generador procedural.
`;

const data = {
  format: 'nemesis.administrative-raw/1',
  contentVersion: '1.0.0',
  contentHash: catalogHash,
  source: {
    id: 'src-onei-dpa',
    title: 'Cuba. División Político-Administrativa (DPA)',
    publisher: 'Oficina Nacional de Estadística e Información (ONEI), República de Cuba',
    url: 'https://redatam.onei.gob.cu/redatam/ONEI/DPA.PDF',
    accessDate: '2026-12-08',
    license: 'Datos administrativos de referencia; sin geometría redistribuida.',
  },
  capitals: CAPITAL_CODES,
  records: projection,
};

const output = `${header}\nexport const ADMINISTRATIVE_DATA = ${JSON.stringify(
  data,
  null,
  2,
)} as const;\n\nexport type AdministrativeRawData = typeof ADMINISTRATIVE_DATA;\n`;

if (process.argv.includes('--check')) {
  const current = await readFile(targetPath, 'utf8').catch(() => '');
  if (current !== output) {
    console.error('administrative.generated.ts está desactualizado. Ejecuta el sincronizador.');
    process.exit(1);
  }
  console.log(`catálogo administrativo sin deriva (${catalogHash.slice(0, 12)})`);
} else {
  await writeFile(targetPath, output, 'utf8');
  console.log(
    `escrito ${targetPath} — ${provinces.length} provincias, ${municipalities.length} municipios, ` +
      `municipio especial y hash ${catalogHash.slice(0, 12)}`,
  );
}
