/**
 * Primer barrio jugable: prototipo de contenido, no geografía canónica.
 *
 * `GEO-001` sigue PENDING_SOURCE_VALIDATION. Las coordenadas, nombres y
 * radios de este archivo son un andamiaje reproducible para probar el
 * recorrido vertical (mover → acercarse → visitar). No son un mapa aprobado de
 * La Habana ni sustituyen la validación de fuentes pendiente.
 */
import { TEST_ZONE, type MovementZone } from './movement.js';

export type BarrioLocationKind =
  'arrival' | 'plaza' | 'home' | 'shop' | 'market' | 'park' | 'cadeca' | 'government';

export interface BarrioLocation {
  readonly id: string;
  readonly name: string;
  readonly kind: BarrioLocationKind;
  readonly description: string;
  readonly x: number;
  readonly y: number;
  /** Radio de interacción en miliunidades. */
  readonly radius: number;
}

export interface Barrio {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly testOnly: true;
  readonly sourceStatus: 'PENDING_SOURCE_VALIDATION';
  readonly zone: MovementZone;
  readonly locations: readonly BarrioLocation[];
}

const locations: readonly BarrioLocation[] = Object.freeze([
  Object.freeze({
    id: 'punto-de-llegada',
    name: 'Punto de llegada',
    kind: 'arrival',
    description: 'Donde comienza el recorrido del barrio.',
    x: 2_000,
    y: 2_000,
    radius: 500,
  }),
  Object.freeze({
    id: 'plaza-del-barrio',
    name: 'Plaza del barrio',
    kind: 'plaza',
    description: 'Punto de encuentro vecinal.',
    x: 6_000,
    y: 3_000,
    radius: 1_000,
  }),
  Object.freeze({
    id: 'bodega-la-esquina',
    name: 'Bodega La Esquina',
    kind: 'shop',
    description: 'Compra de alimentos con la libreta.',
    x: 3_000,
    y: 8_000,
    radius: 800,
  }),
  Object.freeze({
    id: 'casa-de-ana',
    name: 'Casa de Ana',
    kind: 'home',
    description: 'Vivienda de ejemplo para visitas.',
    x: 12_000,
    y: 3_000,
    radius: 700,
  }),
  Object.freeze({
    id: 'parque-de-la-loma',
    name: 'Parque de la Loma',
    kind: 'park',
    description: 'Descanso al aire libre; la siesta se toma desde el teléfono.',
    x: 6_000,
    y: 12_000,
    radius: 1_200,
  }),
  Object.freeze({
    id: 'cadeca-central',
    name: 'CADECA Central',
    kind: 'cadeca',
    description: 'Punto de intercambio CUP/NEM sujeto a la tasa vigente.',
    x: 18_000,
    y: 3_000,
    radius: 1_000,
  }),
  Object.freeze({
    id: 'mercado-agro',
    name: 'Mercado Agropecuario',
    kind: 'market',
    description: 'Puesto de prueba para oferta y demanda.',
    x: 18_000,
    y: 14_000,
    radius: 1_200,
  }),
  Object.freeze({
    id: 'prefectura',
    name: 'Prefectura',
    kind: 'government',
    description: 'Sede administrativa del barrio.',
    x: 22_000,
    y: 8_000,
    radius: 900,
  }),
]);

export const BARRIO_PROTOTIPO_01: Barrio = Object.freeze({
  id: 'barrio-prototipo-01',
  name: 'La Ceiba (prototipo)',
  description:
    'Primer barrio recorrible. Contenido de prueba: no representa todavía una zona canónica de La Habana.',
  testOnly: true,
  sourceStatus: 'PENDING_SOURCE_VALIDATION',
  zone: Object.freeze({
    ...TEST_ZONE,
    id: 'barrio-prototipo-01',
  }),
  locations,
});

export function distanceMilli(
  from: { readonly x: number; readonly y: number },
  to: { readonly x: number; readonly y: number },
): number {
  return Math.round(Math.hypot(from.x - to.x, from.y - to.y));
}

/** Ubicación cuyo radio contiene el punto, la más cercana si hay solape. */
export function locationAt(
  barrio: Barrio,
  point: { readonly x: number; readonly y: number },
): BarrioLocation | null {
  let best: BarrioLocation | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const location of barrio.locations) {
    const distance = distanceMilli(point, location);
    if (distance <= location.radius && distance < bestDistance) {
      best = location;
      bestDistance = distance;
    }
  }
  return best;
}

export function findLocation(barrio: Barrio, locationId: string): BarrioLocation | null {
  return barrio.locations.find((location) => location.id === locationId) ?? null;
}
