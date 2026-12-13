import rawCatalog from './data/cuba-territories.json';
import { sceneLinksFor } from './sceneLinks';
import type {
  TerritoryAvailability,
  TerritoryClientBundle,
  TerritoryFicha,
  TerritoryRecord,
  TerritoryType,
} from './types';

/**
 * Catálogo territorial del cliente.
 *
 * Es un paquete estático y versionado que se sirve junto con la web. Se genera
 * después de validar el registro y no se consulta ninguna API para la
 * jerarquía administrativa: los 184 registros y el hash viajan en el archivo.
 *
 * El catálogo es de solo lectura. La ubicación actual del personaje no sale de
 * aquí: la decide el servidor.
 */
export const TERRITORY_CATALOG = rawCatalog as unknown as TerritoryClientBundle;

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

/** El país, o `null` si el catálogo está mal formado. */
export function countryTerritory(): TerritoryRecord | null {
  return TERRITORY_CATALOG.territories.find((territory) => territory.type === 'country') ?? null;
}

/**
 * Los 16 territorios de primer nivel: 15 provincias y el municipio especial.
 * Ordenados por código administrativo.
 */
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
  const path = territoryPath(id);
  return {
    territory,
    parent: parentOf(territory),
    path,
    typeLabel: typeLabel(territory.type),
    // El municipio especial no contiene municipios subordinados: es él mismo
    // uno de los 168. Por eso no se publica un conteo de hijos.
    municipalityCount:
      territory.type === 'province' ? listMunicipalities(territory.id).length : null,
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
