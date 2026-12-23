import type { TerritorySceneLink } from './types';

/**
 * Enlaces entre territorios del catálogo y escenas del juego.
 *
 * Reglas de esta lista:
 * - Solo aparece lo que existe de verdad. No se inventan escenas ni barrios.
 * - `synthetic: true` obliga a mostrar en la interfaz que la geometría no es
 *   cartografía real.
 * - `verified` solo puede ser true con pruebas reproducibles de navegación.
 *   Hoy ninguna escena lo está.
 * - El perfil ambiental se declara por escena (VIS-001), no por provincia.
 * - La escena `barrio-camaguey-sintetico` existe en el paquete de contenido
 *   pero aún no tiene enlace: el exportador rechaza escenas sintéticas con
 *   territorio real (salvo el piloto histórico) y la paridad exige que el
 *   enlace coincida con el `territoryId` canónico de la escena. El enlace a
 *   `cu-camaguey-camaguey` se añadirá en la unidad D/E1, cuando la escena
 *   tenga geometría autoritativa en el dominio o el contrato lo permita.
 *
 * La zona de prueba `Barrio Primer Encuentro` se declara en el dominio como
 * ficticia y con `municipality: 'La Habana'`, que en el catálogo es el nombre
 * de una provincia, no de un municipio. Por eso el enlace apunta a la provincia
 * `cu-la-habana` y no inventa un municipio: la zona no tiene municipio verificado.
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
