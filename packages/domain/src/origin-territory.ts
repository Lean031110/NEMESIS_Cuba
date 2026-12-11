/**
 * Contrato de territorio de origen del personaje (doc 47).
 *
 * `origin_territory_id` es un campo tipado contra los identificadores estables
 * del catálogo territorial nacional. Solo se admiten los 16 territorios de
 * primer nivel: 15 provincias y el municipio especial. Nunca un municipio
 * subordinado.
 *
 * El origen describe de dónde procede el personaje; no es su ubicación actual,
 * que sigue siendo autoridad del servidor.
 *
 * La lista debe coincidir con `apps/web/src/territory/data/cuba-territories.json`
 * (lo comprueba `catalog.test.ts`).
 */
export const ORIGIN_TERRITORY_IDS = Object.freeze([
  'cu-pinar-del-rio',
  'cu-artemisa',
  'cu-la-habana',
  'cu-mayabeque',
  'cu-matanzas',
  'cu-villa-clara',
  'cu-cienfuegos',
  'cu-sancti-spiritus',
  'cu-ciego-de-avila',
  'cu-camaguey',
  'cu-las-tunas',
  'cu-holguin',
  'cu-granma',
  'cu-santiago-de-cuba',
  'cu-guantanamo',
  'cu-isla-de-la-juventud',
] as const);

export type OriginTerritoryId = (typeof ORIGIN_TERRITORY_IDS)[number];

const ORIGIN_SET: ReadonlySet<string> = new Set(ORIGIN_TERRITORY_IDS);

export function isOriginTerritoryId(value: unknown): value is OriginTerritoryId {
  return typeof value === 'string' && ORIGIN_SET.has(value);
}
