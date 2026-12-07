/**
 * Geografía esquemática del laboratorio.
 *
 * Se reutilizan los 16 territorios del prototipo, pero las distancias son
 * deliberadamente esquemáticas: no son kilómetros oficiales ni un mapa real.
 * `docs/05` y F0-024 siguen pendientes de fuente y licencia. El objetivo es que
 * mover mercancía tenga coste, tiempo y pérdida, no representar la geografía.
 */

export interface Region {
  readonly id: string;
  readonly name: string;
  readonly zone: 'occidente' | 'centro' | 'oriente' | 'especial';
  /** Peso de población relativo, entero; no es un censo. */
  readonly populationWeight: number;
  /** Vocación productiva esquemática. */
  readonly specialization: SectorId;
  /** Posición 0..1 en una retícula abstracta. */
  readonly x: number;
  readonly y: number;
}

export type SectorId = 'food' | 'materials' | 'goods' | 'services' | 'transport';

export const SECTORS: readonly SectorId[] = ['food', 'materials', 'goods', 'services', 'transport'];

export const REGIONS: readonly Region[] = [
  {
    id: 'pinar-del-rio',
    name: 'Pinar del Río',
    zone: 'occidente',
    populationWeight: 58,
    specialization: 'materials',
    x: 0.1,
    y: 0.16,
  },
  {
    id: 'artemisa',
    name: 'Artemisa',
    zone: 'occidente',
    populationWeight: 51,
    specialization: 'food',
    x: 0.2,
    y: 0.27,
  },
  {
    id: 'la-habana',
    name: 'La Habana',
    zone: 'occidente',
    populationWeight: 212,
    specialization: 'services',
    x: 0.27,
    y: 0.34,
  },
  {
    id: 'mayabeque',
    name: 'Mayabeque',
    zone: 'occidente',
    populationWeight: 40,
    specialization: 'food',
    x: 0.37,
    y: 0.35,
  },
  {
    id: 'matanzas',
    name: 'Matanzas',
    zone: 'occidente',
    populationWeight: 72,
    specialization: 'goods',
    x: 0.48,
    y: 0.36,
  },
  {
    id: 'villa-clara',
    name: 'Villa Clara',
    zone: 'centro',
    populationWeight: 79,
    specialization: 'goods',
    x: 0.58,
    y: 0.43,
  },
  {
    id: 'cienfuegos',
    name: 'Cienfuegos',
    zone: 'centro',
    populationWeight: 41,
    specialization: 'materials',
    x: 0.52,
    y: 0.51,
  },
  {
    id: 'sancti-spiritus',
    name: 'Sancti Spíritus',
    zone: 'centro',
    populationWeight: 46,
    specialization: 'food',
    x: 0.63,
    y: 0.5,
  },
  {
    id: 'ciego-de-avila',
    name: 'Ciego de Ávila',
    zone: 'centro',
    populationWeight: 43,
    specialization: 'food',
    x: 0.7,
    y: 0.45,
  },
  {
    id: 'camaguey',
    name: 'Camagüey',
    zone: 'centro',
    populationWeight: 77,
    specialization: 'materials',
    x: 0.78,
    y: 0.47,
  },
  {
    id: 'las-tunas',
    name: 'Las Tunas',
    zone: 'oriente',
    populationWeight: 53,
    specialization: 'food',
    x: 0.85,
    y: 0.53,
  },
  {
    id: 'holguin',
    name: 'Holguín',
    zone: 'oriente',
    populationWeight: 104,
    specialization: 'materials',
    x: 0.91,
    y: 0.49,
  },
  {
    id: 'granma',
    name: 'Granma',
    zone: 'oriente',
    populationWeight: 83,
    specialization: 'food',
    x: 0.86,
    y: 0.61,
  },
  {
    id: 'santiago-de-cuba',
    name: 'Santiago de Cuba',
    zone: 'oriente',
    populationWeight: 105,
    specialization: 'services',
    x: 0.93,
    y: 0.66,
  },
  {
    id: 'guantanamo',
    name: 'Guantánamo',
    zone: 'oriente',
    populationWeight: 51,
    specialization: 'materials',
    x: 0.94,
    y: 0.57,
  },
  {
    id: 'isla-de-la-juventud',
    name: 'Isla de la Juventud',
    zone: 'especial',
    populationWeight: 8,
    specialization: 'food',
    x: 0.3,
    y: 0.56,
  },
];

export const REGION_BY_ID = new Map(REGIONS.map((region) => [region.id, region]));

/** Distancia esquemática en kilómetros, entera. No es una distancia real. */
export function distanceKm(a: Region, b: Region): number {
  if (a.id === b.id) return 0;
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.max(10, Math.round(Math.sqrt(dx * dx + dy * dy) * 1_200));
}

export function totalPopulationWeight(): number {
  return REGIONS.reduce((acc, region) => acc + region.populationWeight, 0);
}

/** Reparte hogares entre regiones conservando el total exacto. */
export function allocateHouseholds(total: number): Map<string, number> {
  const weights = REGIONS.map((region) => region.populationWeight);
  const sumWeights = weights.reduce((acc, weight) => acc + weight, 0);
  const counts = new Map<string, number>();
  let assigned = 0;
  let remainder = total;
  REGIONS.forEach((region, index) => {
    const numerator = total * (weights[index] ?? 0);
    const share = Math.floor(numerator / sumWeights);
    counts.set(region.id, share);
    assigned += share;
  });
  remainder -= assigned;
  const order = REGIONS.map((region, index) => ({
    id: region.id,
    remainder: (total * (weights[index] ?? 0)) % sumWeights,
  })).sort((a, b) => b.remainder - a.remainder);
  for (const entry of order) {
    if (remainder <= 0) break;
    counts.set(entry.id, (counts.get(entry.id) ?? 0) + 1);
    remainder -= 1;
  }
  return counts;
}

export function neighbors(region: Region, maxKm = 400): Region[] {
  return REGIONS.filter(
    (other) => other.id !== region.id && distanceKm(region, other) <= maxKm,
  ).sort((a, b) => distanceKm(region, a) - distanceKm(region, b) || a.id.localeCompare(b.id));
}
