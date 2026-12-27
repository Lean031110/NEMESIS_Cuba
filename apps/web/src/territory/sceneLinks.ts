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
 * - Una escena sintética solo se enlaza a un territorio real si tiene
 *   geometría autoritativa en `@nemesis/domain` con paridad comprobada por
 *   el exportador (hoy: el piloto de La Habana, sus interiores B3 y las zonas
 *   municipales de Camagüey 3008, Nuevitas 3005 y Céspedes 3001).
 *   El enlace lo exige la paridad territorial: su `territoryId` debe ser el
 *   mismo que el `territoryId` canónico de la escena.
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
  Object.freeze({
    territoryId: 'cu-camaguey-camaguey',
    sceneId: 'barrio-camaguey-sintetico',
    label: 'Barrio Camaguey (escena sintetica en desarrollo)',
    environmentProfile: 'INLAND',
    synthetic: true,
    inDevelopment: true,
    published: false,
    verified: false,
    note: 'Escena sintetica del piloto de Camaguey (municipio 3008) con geometria autoritativa en el dominio y paridad comprobada; no representa cartografia real. Es navegable en cliente y servidor desde D/E2.',
  }),
  Object.freeze({
    territoryId: 'cu-camaguey-carlos-m-de-cespedes',
    sceneId: 'barrio-cespedes-sintetico',
    label: 'Poblado Céspedes (escena sintética en desarrollo)',
    environmentProfile: 'INLAND',
    synthetic: true,
    inDevelopment: true,
    published: false,
    verified: false,
    note: 'Zona rural/agrícola sintética del municipio Carlos Manuel de Céspedes (3001), con geometría autoritativa y paridad comprobada; no reproduce cartografía, trazado, límites ni ubicaciones reales.',
  }),
  Object.freeze({
    territoryId: 'cu-camaguey-nuevitas',
    sceneId: 'barrio-nuevitas-sintetico',
    label: 'Barrio Nuevitas (escena costera sintetica en desarrollo)',
    environmentProfile: 'COASTAL',
    synthetic: true,
    inDevelopment: true,
    published: false,
    verified: false,
    note: 'Escena sintetica costera de Nuevitas (municipio 3005) con geometria autoritativa en el dominio y paridad comprobada; mar, playa y muelle son ficticios y no representan la bahia real. Navegable como zona del registro desde EXP-1.',
  }),
]);

export function sceneLinksFor(territoryId: string): readonly TerritorySceneLink[] {
  return TERRITORY_SCENE_LINKS.filter((link) => link.territoryId === territoryId);
}
