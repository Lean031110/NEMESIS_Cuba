/**
 * Modelo puro de interacción con los lugares del barrio.
 *
 * No conoce Phaser ni React: recibe la lista canónica de lugares (la que sirve
 * `GET /worlds/:worldId/neighborhood`) y la posición **confirmada** por el
 * servidor. Sirve para decidir, de forma determinista, qué lugar está al
 * alcance del jugador y si puede interactuar con el lugar seleccionado.
 *
 * Reglas:
 * - La proximidad se mide siempre contra el último estado confirmado, nunca
 *   contra una posición optimista del cliente.
 * - El radio es el canónico del lugar (`place.radius`); el borde exacto cuenta
 *   como dentro.
 * - Si dos lugares se solapan, gana el más cercano; un empate se resuelve por
 *   id para que el resultado no dependa del orden del servidor.
 * - Una respuesta de movimiento más antigua no reemplaza una más nueva.
 */
import type { NeighborhoodPlaceView } from '../api/types';

export interface PlacePoint {
  readonly x: number;
  readonly y: number;
}

export interface ConfirmedPosition extends PlacePoint {
  readonly version: number;
  readonly sequence: number;
  readonly updatedAtMs: number;
}

export interface PlaceProximity {
  readonly place: NeighborhoodPlaceView;
  readonly distance: number;
  readonly withinRadius: boolean;
}

export interface PlaceSelection {
  readonly selectedPlaceId: string | null;
}

export const NO_PLACE_SELECTION: PlaceSelection = Object.freeze({ selectedPlaceId: null });

export function distanceBetween(from: PlacePoint, to: PlacePoint): number {
  return Math.hypot(from.x - to.x, from.y - to.y);
}

/** Distancia del jugador al punto de interacción del lugar. */
export function distanceToPlace(place: PlacePoint, position: PlacePoint): number {
  return distanceBetween(place, position);
}

/** `true` también en el borde exacto del radio configurado. */
export function isWithinPlaceRadius(
  place: PlacePoint & { radius: number },
  position: PlacePoint,
): boolean {
  return distanceToPlace(place, position) <= place.radius;
}

/**
 * Posición autoritativa más nueva. La versión manda; la secuencia solo
 * desempata dentro de la misma versión.
 */
export function isNewerConfirmedPosition(
  next: ConfirmedPosition,
  previous: ConfirmedPosition,
): boolean {
  if (next.version !== previous.version) {
    return next.version > previous.version;
  }
  return next.sequence > previous.sequence;
}

/**
 * Conserva la posición confirmada más nueva. Sin posición previa acepta la
 * nueva; con una respuesta antigua devuelve la anterior sin cambios.
 */
export function acceptConfirmedPosition(
  previous: ConfirmedPosition | null,
  next: ConfirmedPosition,
): ConfirmedPosition {
  if (previous === null || isNewerConfirmedPosition(next, previous)) {
    return next;
  }
  return previous;
}

/**
 * Lugar interactuable más cercano dentro de su radio. `null` si la posición no
 * existe o si el jugador está fuera de todos los radios.
 */
export function findPlaceAtPosition(
  places: readonly NeighborhoodPlaceView[],
  position: PlacePoint | null | undefined,
): PlaceProximity | null {
  if (position === null || position === undefined) {
    return null;
  }
  let best: PlaceProximity | null = null;
  for (const place of places) {
    const distance = distanceToPlace(place, position);
    if (distance > place.radius) {
      continue;
    }
    if (
      best === null ||
      distance < best.distance ||
      (distance === best.distance && place.id < best.place.id)
    ) {
      best = { place, distance, withinRadius: true };
    }
  }
  return best;
}

/** Lugar más cercano aunque esté fuera de su radio. Determinista. */
export function findNearestPlace(
  places: readonly NeighborhoodPlaceView[],
  position: PlacePoint | null | undefined,
): PlaceProximity | null {
  if (position === null || position === undefined) {
    return null;
  }
  let best: PlaceProximity | null = null;
  for (const place of places) {
    const distance = distanceToPlace(place, position);
    if (
      best === null ||
      distance < best.distance ||
      (distance === best.distance && place.id < best.place.id)
    ) {
      best = { place, distance, withinRadius: distance <= place.radius };
    }
  }
  return best;
}

/** Proximidad de un lugar concreto; sin posición confirmada no hay acceso. */
export function describePlaceProximity(
  place: NeighborhoodPlaceView,
  position: PlacePoint | null | undefined,
): PlaceProximity | null {
  if (position === null || position === undefined) {
    return null;
  }
  const distance = distanceToPlace(place, position);
  return { place, distance, withinRadius: distance <= place.radius };
}

/**
 * Lugar tocado en la escena.
 *
 * El radio táctil no es `place.radius`: ese radio mide si el jugador puede
 * interactuar físicamente, no el tamaño del marcador. Aquí se usa un radio de
 * acierto en unidades de mundo, derivado de los 44 px CSS de objetivo táctil
 * que exige la guía responsive. Gana el marcador más cercano y un empate se
 * resuelve por id, así que dos marcadores densos nunca producen un resultado
 * ambiguo.
 */
export function findPlaceAtPoint<T extends PlacePoint & { readonly id: string }>(
  places: readonly T[],
  point: PlacePoint | null | undefined,
  touchRadius: number,
): T | null {
  if (point === null || point === undefined || !(touchRadius > 0)) {
    return null;
  }
  let best: { place: T; distance: number } | null = null;
  for (const place of places) {
    const distance = distanceToPlace(place, point);
    if (distance > touchRadius) {
      continue;
    }
    if (
      best === null ||
      distance < best.distance ||
      (distance === best.distance && place.id < best.place.id)
    ) {
      best = { place, distance };
    }
  }
  return best?.place ?? null;
}

/** Medidas de pantalla que convierten píxeles CSS en unidades del dominio. */
export interface TouchRadiusInput {
  /** Lado del objetivo táctil en píxeles CSS (44 en el contrato). */
  readonly touchCssPx: number;
  /** Píxeles internos de la escena por píxel CSS con zoom 1. */
  readonly scenePixelsPerCssPixel: number;
  /** Unidades del dominio por píxel interno de la escena. */
  readonly unitsPerScenePixel: number;
  /** Zoom efectivo de la cámara en este instante. */
  readonly zoom: number;
}

/**
 * Radio de acierto de un marcador, en unidades del dominio, para un objetivo
 * táctil de tamaño CSS fijo.
 *
 * La cadena es: píxel CSS → píxel interno de escena → unidad de mundo, y se
 * divide por el zoom porque al ampliar la cámara un píxel de pantalla cubre
 * menos mundo. Sin la división, a 2× o 3× el acierto mediría el doble o el
 * triple en pantalla y se seleccionarían marcadores vecinos por error.
 */
export function touchRadiusInWorld({
  touchCssPx,
  scenePixelsPerCssPixel,
  unitsPerScenePixel,
  zoom,
}: TouchRadiusInput): number {
  const safeZoom = zoom > 0 ? zoom : 1;
  if (!(touchCssPx > 0) || !(scenePixelsPerCssPixel > 0) || !(unitsPerScenePixel > 0)) {
    return 0;
  }
  return ((touchCssPx / 2) * scenePixelsPerCssPixel) / unitsPerScenePixel / safeZoom;
}

export function canInteractWithPlace(
  place: NeighborhoodPlaceView,
  position: PlacePoint | null | undefined,
): boolean {
  if (position === null || position === undefined) {
    return false;
  }
  return isWithinPlaceRadius(place, position);
}

export function selectPlace(selection: PlaceSelection, placeId: string | null): PlaceSelection {
  if (placeId === null) {
    return NO_PLACE_SELECTION;
  }
  return selection.selectedPlaceId === placeId ? selection : { selectedPlaceId: placeId };
}

export function clearPlace(): PlaceSelection {
  return NO_PLACE_SELECTION;
}

/** Resuelve el id seleccionado contra el catálogo canónico vigente. */
export function resolveSelectedPlace(
  places: readonly NeighborhoodPlaceView[],
  selection: PlaceSelection,
): NeighborhoodPlaceView | null {
  if (selection.selectedPlaceId === null) {
    return null;
  }
  return places.find((place) => place.id === selection.selectedPlaceId) ?? null;
}
