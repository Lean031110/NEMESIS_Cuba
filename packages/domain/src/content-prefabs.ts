/**
 * Contrato de prefabs visuales por arquetipo.
 *
 * Un arquetipo nacional usa exactamente un prefab en todo el país. El
 * renderizador de Phaser, el exportador de contenido y el registro de activos
 * importan esta tabla: si un arquetipo no tiene prefab registrado, el paquete
 * jugable no se publica.
 */
import type { ArchetypeId } from './scene.js';

export type ArchetypePrefabId =
  | 'prefab-bodega'
  | 'prefab-cadeca'
  | 'prefab-consultorio'
  | 'prefab-escuela'
  | 'prefab-casa'
  | 'prefab-mercado'
  | 'prefab-delegacion'
  | 'prefab-banco'
  | 'prefab-hospital'
  | 'prefab-farmacia'
  | 'prefab-postal'
  | 'prefab-restaurante'
  | 'prefab-cafeteria'
  | 'prefab-transporte'
  | 'prefab-parque';

export const PREFAB_BY_ARCHETYPE: Readonly<Record<ArchetypeId, ArchetypePrefabId>> = Object.freeze({
  bodega: 'prefab-bodega',
  cadeca: 'prefab-cadeca',
  consultorio: 'prefab-consultorio',
  escuela: 'prefab-escuela',
  casa: 'prefab-casa',
  mercado: 'prefab-mercado',
  delegacion: 'prefab-delegacion',
  banco: 'prefab-banco',
  hospital: 'prefab-hospital',
  farmacia: 'prefab-farmacia',
  postal: 'prefab-postal',
  restaurante: 'prefab-restaurante',
  cafeteria: 'prefab-cafeteria',
  transporte: 'prefab-transporte',
  parque: 'prefab-parque',
});

export const ARCHETYPE_PREFAB_IDS: readonly ArchetypePrefabId[] = Object.freeze(
  Object.values(PREFAB_BY_ARCHETYPE),
);

export function prefabIdForArchetype(archetype: ArchetypeId): ArchetypePrefabId {
  return PREFAB_BY_ARCHETYPE[archetype];
}
