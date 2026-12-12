import { TERRITORY_DATA } from './data/catalogData.js';
import { sceneLinksFor } from './sceneLinks.js';
import type {
  TerritoryAvailability,
  TerritoryClientBundle,
  TerritoryFicha,
  TerritoryRecord,
  TerritoryType,
} from './types.js';

export type {
  EnvironmentProfile,
  TerritoryAvailability,
  TerritoryClientBundle,
  TerritoryCounts,
  TerritoryFicha,
  TerritoryRecord,
  TerritorySceneLink,
  TerritorySource,
  TerritoryType,
} from './types.js';
export { sceneLinksFor, TERRITORY_SCENE_LINKS } from './sceneLinks.js';

/**
 * Catálogo territorial de solo lectura.
 *
 * Es un paquete estático y versionado que se sirve con la web y que también
 * usa la API para validar el origen del personaje. La ubicación actual del
 * personaje no sale de aquí: la decide el servidor.
 */
export const TERRITORY_CATALOG: TerritoryClientBundle = TERRITORY_DATA;

const TYPE_LABELS: Record<TerritoryType, string> = {
  country: 'País',
  province: 'Provincia',
  'special-municipality': 'Municipio especial',
  municipality: 'Municipio',
};

const byId = new Map<string, TerritoryRecord>();
const childrenByParent = new Map<string, TerritoryRecord[]>();

for (const territory of TERRITORY_CATALOG.territories) {
  byId.set(territory.id, territory);
}

for (const territory of TERRITORY_CATALOG.territories) {
  if (territory.parentId === null) continue;
  const siblings = childrenByParent.get(territory.parentId) ?? [];
  siblings.push(territory);
  childrenByParent.set(territory.parentId, siblings);
}

for (const [parentId, children] of childrenByParent) {
  children.sort(
    (a, b) =>
      String(a.administrativeCode ?? '').localeCompare(String(b.administrativeCode ?? '')) ||
      a.name.localeCompare(b.name, 'es'),
  );
  childrenByParent.set(parentId, children);
}

export function typeLabel(type: TerritoryType): string {
  return TYPE_LABELS[type];
}

export function countryTerritory(): TerritoryRecord | null {
  return TERRITORY_CATALOG.territories.find((territory) => territory.type === 'country') ?? null;
}

/** Los 16 territorios de primer nivel: 15 provincias y el municipio especial. */
export function firstLevelTerritories(): readonly TerritoryRecord[] {
  return TERRITORY_CATALOG.territories.filter(
    (territory) => territory.type === 'province' || territory.type === 'special-municipality',
  );
}

export function getTerritory(id: string): TerritoryRecord | null {
  return byId.get(id) ?? null;
}

export function requireTerritory(id: string): TerritoryRecord {
  const territory = byId.get(id);
  if (territory === undefined) {
    throw new Error(`territorio desconocido: ${id}`);
  }
  return territory;
}

export function parentOf(territory: TerritoryRecord): TerritoryRecord | null {
  return territory.parentId === null ? null : getTerritory(territory.parentId);
}

/**
 * Municipios de una provincia. El municipio especial no contiene municipios:
 * es él mismo uno de los 168.
 */
export function listMunicipalities(provinceId: string): readonly TerritoryRecord[] {
  const parent = getTerritory(provinceId);
  if (parent === null || parent.type === 'special-municipality') return [];
  return (childrenByParent.get(provinceId) ?? []).filter(
    (territory) => territory.type === 'municipality',
  );
}

/** Cadena desde el país hasta el territorio, incluido. */
export function territoryPath(id: string): readonly TerritoryRecord[] {
  const chain: TerritoryRecord[] = [];
  const seen = new Set<string>();
  let current = getTerritory(id);
  while (current !== null) {
    if (seen.has(current.id)) break;
    seen.add(current.id);
    chain.unshift(current);
    current = parentOf(current);
  }
  return chain;
}

export function availabilityOf(territory: TerritoryRecord): TerritoryAvailability {
  const scenes = sceneLinksFor(territory.id);
  return {
    registered: true,
    selectableAsOrigin: territory.type === 'province' || territory.type === 'special-municipality',
    contentInDevelopment: scenes.some((scene) => scene.inDevelopment),
    publishedContent: scenes.some((scene) => scene.published),
    verifiedPlayableScene: scenes.some((scene) => scene.verified),
    retired: territory.status === 'retired',
  };
}

const EMPTY_AVAILABILITY: TerritoryAvailability = {
  registered: false,
  selectableAsOrigin: false,
  contentInDevelopment: false,
  publishedContent: false,
  verifiedPlayableScene: false,
  retired: false,
};

export function availabilityOfId(id: string): TerritoryAvailability {
  const territory = getTerritory(id);
  return territory === null ? EMPTY_AVAILABILITY : availabilityOf(territory);
}

export function fichaOf(id: string): TerritoryFicha | null {
  const territory = getTerritory(id);
  if (territory === null) return null;
  return {
    territory,
    parent: parentOf(territory),
    path: territoryPath(id),
    typeLabel: typeLabel(territory.type),
    municipalityCount:
      territory.type === 'province'
        ? listMunicipalities(territory.id).length
        : territory.type === 'special-municipality'
          ? 0
          : null,
    scenes: sceneLinksFor(territory.id),
    availability: availabilityOf(territory),
    description: territory.description,
    source: TERRITORY_CATALOG.source,
  };
}

/** Etiqueta corta de disponibilidad para tarjetas y fichas. */
export function availabilityLabels(availability: TerritoryAvailability): readonly string[] {
  const labels: string[] = [];
  if (availability.retired) labels.push('Retirado');
  if (availability.verifiedPlayableScene) labels.push('Escena verificada');
  else if (availability.publishedContent) labels.push('Contenido publicado');
  else if (availability.contentInDevelopment) labels.push('Contenido en desarrollo');
  else labels.push('Solo registro administrativo');
  return labels;
}

export type OriginValidation =
  | {
      readonly ok: true;
      readonly province: TerritoryRecord;
      readonly municipality: TerritoryRecord | null;
    }
  | {
      readonly ok: false;
      readonly reason: 'unknown_province' | 'unknown_municipality' | 'municipality_not_in_province';
    };

/**
 * Valida un origen contra el catálogo administrativo. La provincia debe ser de
 * primer nivel; un municipio solo es válido dentro de su provincia y el
 * municipio especial no admite municipio hijo.
 */
export function validateOrigin(
  provinceId: string,
  municipalityId: string | null,
): OriginValidation {
  const province = getTerritory(provinceId);
  if (province === null || province.type === 'country' || province.type === 'municipality') {
    return { ok: false, reason: 'unknown_province' };
  }
  if (province.type === 'special-municipality') {
    if (municipalityId !== null) {
      return { ok: false, reason: 'municipality_not_in_province' };
    }
    return { ok: true, province, municipality: null };
  }
  if (municipalityId === null) {
    return { ok: false, reason: 'unknown_municipality' };
  }
  const municipality = getTerritory(municipalityId);
  if (municipality === null || municipality.type !== 'municipality') {
    return { ok: false, reason: 'unknown_municipality' };
  }
  if (municipality.parentId !== province.id) {
    return { ok: false, reason: 'municipality_not_in_province' };
  }
  return { ok: true, province, municipality };
}

/** Resumen legible del origen, sin depender de la UI. */
export function originLabel(provinceId: string, municipalityId: string | null): string | null {
  const province = getTerritory(provinceId);
  if (province === null) return null;
  if (municipalityId === null) return province.name;
  const municipality = getTerritory(municipalityId);
  if (municipality === null) return province.name;
  return `${municipality.name}, ${province.name}`;
}
