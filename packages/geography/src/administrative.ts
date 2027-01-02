/**
 * Catálogo administrativo nacional.
 *
 * Los 15 códigos provinciales (21–35) y el código 4001 del municipio especial
 * se conservan tal como aparecen en la referencia ONEI. Los identificadores
 * estables son los de la referencia (`cu-...`); los nombres nunca son claves.
 */
import { ADMINISTRATIVE_DATA } from './data/administrative.generated.js';
import { canonicalize, sha256Hex } from './canonical.js';
import type {
  AdministrativeCatalog,
  AdministrativeLevel,
  AdministrativeRecord,
  Provenance,
} from './types.js';

const PROVENANCE: Provenance = Object.freeze({
  class: 'ADMINISTRATIVE_REFERENCE',
  sourceId: ADMINISTRATIVE_DATA.source.id,
  sourceAccessDate: ADMINISTRATIVE_DATA.source.accessDate,
  generator: null,
  generatorVersion: null,
  seed: null,
  contentVersion: ADMINISTRATIVE_DATA.contentVersion,
});

function sortByCode(a: AdministrativeRecord, b: AdministrativeRecord): number {
  return (
    String(a.administrativeCode ?? '').localeCompare(String(b.administrativeCode ?? '')) ||
    a.name.localeCompare(b.name, 'es')
  );
}

const records: AdministrativeRecord[] = ADMINISTRATIVE_DATA.records
  .map((record) => ({
    id: record.id,
    type: record.type as AdministrativeLevel,
    administrativeCode: record.administrativeCode,
    name: record.name,
    parentId: record.parentId,
  }))
  .sort(sortByCode);

const byId = new Map<string, AdministrativeRecord>();
const byCode = new Map<string, AdministrativeRecord>();
for (const record of records) {
  if (byId.has(record.id)) throw new Error(`id administrativo duplicado: ${record.id}`);
  byId.set(record.id, record);
  if (record.administrativeCode !== null) {
    if (byCode.has(record.administrativeCode)) {
      throw new Error(`código administrativo duplicado: ${record.administrativeCode}`);
    }
    byCode.set(record.administrativeCode, record);
  }
}

const countryRecord = records.find((record) => record.type === 'country');
const specialRecord = records.find((record) => record.type === 'special-municipality');
if (countryRecord === undefined) throw new Error('el catálogo no contiene el país');
if (specialRecord === undefined) throw new Error('el catálogo no contiene el municipio especial');
const country: AdministrativeRecord = countryRecord;
const specialMunicipality: AdministrativeRecord = specialRecord;

const provinces = records.filter((record) => record.type === 'province').sort(sortByCode);
const municipalities = records.filter((record) => record.type === 'municipality').sort(sortByCode);
const allMunicipalities = [...municipalities, specialMunicipality].sort(sortByCode);

for (const record of records) {
  if (record.parentId !== null && !byId.has(record.parentId)) {
    throw new Error(`${record.id} apunta a un padre inexistente: ${record.parentId}`);
  }
}

for (const municipality of allMunicipalities) {
  const parent = municipality.parentId === null ? null : byId.get(municipality.parentId);
  if (parent === undefined || parent === null) {
    throw new Error(`${municipality.id} no tiene territorio superior`);
  }
  if (municipality.type === 'municipality' && parent.type !== 'province') {
    throw new Error(`${municipality.id} no pertenece a una provincia`);
  }
  if (municipality.type === 'special-municipality' && parent.type !== 'country') {
    throw new Error(`${municipality.id} debe depender directamente del país`);
  }
}

export function firstLevelTerritories(): readonly AdministrativeRecord[] {
  return [...provinces, specialMunicipality].sort(sortByCode);
}

export function getAdministrativeRecord(id: string): AdministrativeRecord | null {
  return byId.get(id) ?? null;
}

export function getAdministrativeRecordByCode(code: string): AdministrativeRecord | null {
  return byCode.get(code) ?? null;
}

export function municipalitiesOfProvince(provinceId: string): readonly AdministrativeRecord[] {
  return allMunicipalities.filter((municipality) => municipality.parentId === provinceId);
}

/** Código del municipio que representa la capital del territorio. */
export function provinceCapitalCode(territoryCode: string): string | null {
  const capitals = ADMINISTRATIVE_DATA.capitals as Readonly<Record<string, string>>;
  return capitals[territoryCode] ?? null;
}

export function provinceCapitalMunicipality(territoryCode: string): AdministrativeRecord | null {
  const code = provinceCapitalCode(territoryCode);
  if (code === null) return null;
  if (code === specialMunicipality.administrativeCode) return specialMunicipality;
  const record = byCode.get(code);
  return record?.type === 'municipality' ? record : null;
}

const catalogHash = sha256Hex(
  canonicalize(
    [...records]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((record) => ({
        id: record.id,
        type: record.type,
        administrativeCode: record.administrativeCode,
        name: record.name,
        parentId: record.parentId,
      })),
  ),
);

if (catalogHash !== ADMINISTRATIVE_DATA.contentHash) {
  throw new Error('el catálogo administrativo no coincide con el hash generado');
}

export const ADMINISTRATIVE_CATALOG: AdministrativeCatalog = Object.freeze({
  format: 'nemesis.administrative-catalog/1',
  contentVersion: ADMINISTRATIVE_DATA.contentVersion,
  source: ADMINISTRATIVE_DATA.source,
  provenance: PROVENANCE,
  contentHash: catalogHash,
  country,
  provinces,
  municipalities,
  specialMunicipality,
  allMunicipalities,
  byId,
  byCode,
});

/** Comprobación exhaustiva del catálogo; la usan pruebas y el validador. */
export function auditAdministrativeCatalog(): readonly string[] {
  const problems: string[] = [];
  if (provinces.length !== 15)
    problems.push(`se esperaban 15 provincias y hay ${provinces.length}`);
  if (allMunicipalities.length !== 168) {
    problems.push(`se esperaban 168 municipios y hay ${allMunicipalities.length}`);
  }
  const codes = new Set(firstLevelTerritories().map((territory) => territory.administrativeCode));
  for (const expected of [
    '21',
    '22',
    '23',
    '24',
    '25',
    '26',
    '27',
    '28',
    '29',
    '30',
    '31',
    '32',
    '33',
    '34',
    '35',
  ]) {
    if (!codes.has(expected)) problems.push(`falta el código provincial ${expected}`);
  }
  if (specialMunicipality.administrativeCode !== '4001') {
    problems.push('el municipio especial debe conservar el código 4001');
  }
  if (!codes.has('4001')) problems.push('el municipio especial no está en el primer nivel');
  const seen = new Set<string>();
  for (const record of records) {
    if (seen.has(record.id)) problems.push(`id duplicado: ${record.id}`);
    seen.add(record.id);
  }
  for (const municipality of allMunicipalities) {
    if (municipality.parentId === null) {
      problems.push(`municipio sin provincia: ${municipality.id}`);
      continue;
    }
    if (!byId.has(municipality.parentId)) {
      problems.push(`municipio con padre inexistente: ${municipality.id}`);
    }
  }
  for (const province of firstLevelTerritories()) {
    const capital = provinceCapitalMunicipality(province.administrativeCode ?? '');
    if (capital === null) {
      problems.push(`territorio sin capital: ${province.administrativeCode}`);
      continue;
    }
    if (province.type === 'province' && capital.parentId !== province.id) {
      problems.push(`la capital ${capital.id} no pertenece a ${province.id}`);
    }
  }
  return problems;
}
