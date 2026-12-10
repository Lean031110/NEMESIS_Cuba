/**
 * Contrato de territorio para CONTENIDO (escenas, lugares, referencias).
 *
 * No se debe confundir con `OriginTerritoryId`, que es la lista cerrada de 16
 * territorios admitidos como procedencia del personaje. El contenido puede
 * crecer hacia provincias, el municipio especial y municipios cuando exista una
 * referencia válida en el catálogo administrativo.
 *
 * La lista de ids se genera desde el catálogo validado; no se mantiene a mano.
 * Un municipio subordinado puede referenciar contenido, pero nunca convertirse
 * en origen: esa comprobación es independiente (`isOriginTerritoryId`).
 */
import { CONTENT_TERRITORY_IDS, CONTENT_TERRITORY_LEVELS } from './territory-catalog.generated.js';

export type ContentTerritoryLevel = 'province' | 'special-municipality' | 'municipality';

/**
 * Id de un territorio del catálogo administrativo. Es un tipo distinto de
 * `OriginTerritoryId` a nivel de nombre y de validación, aunque ambos sean
 * cadenas en tiempo de ejecución.
 */
export type ContentTerritoryId = (typeof CONTENT_TERRITORY_IDS)[number];

const CONTENT_SET: ReadonlySet<string> = new Set(CONTENT_TERRITORY_IDS);

export function isContentTerritoryId(value: unknown): value is ContentTerritoryId {
  return typeof value === 'string' && CONTENT_SET.has(value);
}

export function contentTerritoryLevelOf(id: string): ContentTerritoryLevel | null {
  return CONTENT_TERRITORY_LEVELS[id] ?? null;
}

/** Los 16 territorios de primer nivel, derivados del catálogo de contenido. */
export function isFirstLevelContentTerritory(id: string): boolean {
  const level = contentTerritoryLevelOf(id);
  return level === 'province' || level === 'special-municipality';
}

export { CONTENT_TERRITORY_IDS, CONTENT_TERRITORY_LEVELS };
