/**
 * Selección modular y determinista de fachadas.
 *
 * Un arquetipo VIS-001 tiene un prefab compartido. Las viviendas (`casa`)
 * eligen además una de las ocho fachadas modulares del atlas
 * `buildings-community-v002` a partir de un hash estable de su id: dos casas
 * del mismo barrio no repiten fachada si el barrio crece, y la misma casa
 * conserva siempre la suya. No se simulan rasgos provinciales: solo se
 * combinan piezas del atlas original del proyecto.
 */
import type { ArchetypeId, BuildingSpec } from './sceneModel';

export type BuildingCategory = 'housing' | 'commerce' | 'community' | 'park';

export const BUILDING_CATEGORY: Readonly<Record<ArchetypeId, BuildingCategory>> = Object.freeze({
  casa: 'housing',
  bodega: 'commerce',
  mercado: 'commerce',
  cadeca: 'commerce',
  banco: 'commerce',
  farmacia: 'commerce',
  restaurante: 'commerce',
  cafeteria: 'commerce',
  postal: 'commerce',
  escuela: 'community',
  consultorio: 'community',
  hospital: 'community',
  delegacion: 'community',
  transporte: 'community',
  parque: 'park',
});

/** Ocho fachadas modulares de vivienda del atlas de prefabs. */
export const HOUSING_PREFAB_IDS = Object.freeze([
  'vivienda-economy',
  'vivienda-standard',
  'vivienda-family',
  'vivienda-upper',
  'vivienda-luxury',
  'vivienda-repartida',
  'vivienda-portal',
  'vivienda-escalonada',
] as const);

export type HousingPrefabId = (typeof HOUSING_PREFAB_IDS)[number];

/** Hash FNV-1a de 32 bits: estable, sin dependencias y sin azar. */
export function stableHash(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function buildingCategory(archetype: ArchetypeId): BuildingCategory {
  return BUILDING_CATEGORY[archetype] ?? 'community';
}

/**
 * Id de frame del atlas de prefabs para un edificio. Un arquetipo no residencial
 * usa su propio frame; una casa elige una de las ocho variantes modulares.
 */
export function buildingPrefabId(building: Pick<BuildingSpec, 'id' | 'archetype'>): string {
  if (building.archetype !== 'casa') return building.archetype;
  return HOUSING_PREFAB_IDS[stableHash(building.id) % HOUSING_PREFAB_IDS.length] ?? 'casa';
}
