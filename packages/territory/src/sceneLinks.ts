import type { TerritorySceneLink } from './types.js';

/**
 * Enlaces entre territorios del catálogo y escenas del juego.
 *
 * Solo aparece lo que existe. La zona de prueba es ficticia y su geometría no
 * representa ningún lugar real de Cuba; por eso `synthetic: true`.
 */
export const TERRITORY_SCENE_LINKS: readonly TerritorySceneLink[] = Object.freeze([
  Object.freeze({
    territoryId: 'cu-la-habana',
    sceneId: 'barrio-primer-encuentro',
    label: 'Barrio Primer Encuentro (zona de prueba)',
    environmentProfile: 'INLAND',
    synthetic: true,
    inDevelopment: true,
    published: false,
    verified: false,
    note: 'Barrio ficticio de la primera experiencia jugable. Su geometría la valida el servidor y no representa ningún lugar real de Cuba.',
  }),
]);

export function sceneLinksFor(territoryId: string): readonly TerritorySceneLink[] {
  return TERRITORY_SCENE_LINKS.filter((link) => link.territoryId === territoryId);
}
