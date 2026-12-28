/**
 * Cámara del barrio: zoom por pasos discretos y memoria entre aperturas del
 * teléfono (doc 47 §6.4 y §7.1: cerrar el teléfono conserva el contexto).
 *
 * El seguimiento suave y los límites los aplica Phaser sobre la cámara real;
 * este módulo solo decide qué nivel de zoom corresponde. No hay valores
 * intermedios arbitrarios: la lista es el contrato.
 */

export const CAMERA_ZOOM_LEVELS = Object.freeze([1, 1.5, 2, 3]);

const MAX_INDEX = CAMERA_ZOOM_LEVELS.length - 1;
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 3;
/** Píxeles CSS que debe recorrer un puntero para ser arrastre y no toque. */
export const DRAG_THRESHOLD_CSS_PX = 8;

/** Zoom gradual acotado a los límites publicados (rueda y pellizco). */
export function clampZoomFactor(factor: number): number {
  if (!Number.isFinite(factor)) return MIN_ZOOM;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(factor * 100) / 100));
}

/** Rueda del ratón: pasos suaves y proporcionales. */
export function zoomByWheel(current: number, deltaY: number): number {
  if (!Number.isFinite(deltaY) || deltaY === 0) return clampZoomFactor(current);
  return clampZoomFactor(current * Math.exp(-Math.max(-240, Math.min(240, deltaY)) * 0.0015));
}

/** Pellizco táctil: relación entre la distancia actual y la inicial. */
export function zoomByPinch(startZoom: number, startDistance: number, distance: number): number {
  if (!(startDistance > 0) || !Number.isFinite(distance)) return clampZoomFactor(startZoom);
  return clampZoomFactor(startZoom * (distance / startDistance));
}

/** Desplazamiento de cámara libre en mundo, acotado a los límites del mapa. */
export function clampCameraScroll(
  scroll: number,
  viewportSize: number,
  zoom: number,
  worldSize: number,
): number {
  const visible = viewportSize / Math.max(MIN_ZOOM, zoom);
  const max = Math.max(0, worldSize - visible);
  if (!Number.isFinite(scroll)) return 0;
  return Math.min(max, Math.max(0, scroll));
}

/** `true` si el puntero superó el umbral y por tanto es arrastre, no toque. */
export function isDragGesture(
  start: { x: number; y: number },
  current: { x: number; y: number },
  threshold = DRAG_THRESHOLD_CSS_PX,
): boolean {
  return Math.hypot(current.x - start.x, current.y - start.y) > threshold;
}

export type PointerGesture = 'tap' | 'drag' | 'pinch';

/**
 * Qué gesto terminó en el puntero, sin mirar el modo de cámara. Un arrastre
 * siempre es arrastre: en seguimiento también desplaza la cámara y nunca fija
 * un destino ni mueve al personaje.
 */
export function classifyPointerGesture(input: {
  readonly pointers: number;
  readonly start: { readonly x: number; readonly y: number };
  readonly current: { readonly x: number; readonly y: number };
  readonly threshold?: number;
}): PointerGesture {
  if (input.pointers >= 2) return 'pinch';
  return isDragGesture(input.start, input.current, input.threshold) ? 'drag' : 'tap';
}

/** Etiqueta de zoom continuo con coma decimal y hasta dos cifras. */
export function zoomFactorLabel(factor: number): string {
  const rounded = clampZoomFactor(factor);
  const text = Number.isInteger(rounded) ? String(rounded) : String(rounded).replace('.', ',');
  return `${text}×`;
}

/** Índice discreto más cercano para los botones −/+ tras rueda o pellizco. */
export function nearestZoomIndex(factor: number): number {
  let best = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let index = 0; index < CAMERA_ZOOM_LEVELS.length; index += 1) {
    const distance = Math.abs((CAMERA_ZOOM_LEVELS[index] ?? 1) - factor);
    if (distance < bestDistance) {
      best = index;
      bestDistance = distance;
    }
  }
  return best;
}

/** Nivel válido más cercano. Un índice inválido cae al nivel 1×. */
export function clampZoomIndex(index: number): number {
  if (!Number.isFinite(index)) {
    return 0;
  }
  return Math.min(MAX_INDEX, Math.max(0, Math.round(index)));
}

/** Sube o baja un nivel. Nunca sale del rango publicado. */
export function stepZoomIndex(current: number, delta: number): number {
  const direction = Math.sign(delta);
  return clampZoomIndex(clampZoomIndex(current) + direction);
}

/** Factor de zoom que Phaser usa para `setZoom`. */
export function zoomFactor(index: number): number {
  return CAMERA_ZOOM_LEVELS[clampZoomIndex(index)] ?? 1;
}

/** Milisegundos de la transición de zoom; 0 con movimiento reducido. */
export function zoomTweenMs(reducedMotion: boolean): number {
  return reducedMotion ? 0 : 180;
}

/**
 * Suavizado del seguimiento de cámara. Con movimiento reducido el encuadre se
 * actualiza de golpe: la cámara sigue al personaje, sin animación añadida.
 */
export function followLerp(reducedMotion: boolean): number {
  return reducedMotion ? 1 : 0.14;
}

/** Etiqueta visible del nivel, con la misma cifra que el factor aplicado. */
export function zoomLabel(index: number): string {
  const factor = zoomFactor(index);
  // Coma decimal sin depender de los datos de `Intl` del entorno.
  return `${String(factor).replace('.', ',')}×`;
}

let remembered = 0;

/** Guarda el nivel para la próxima vez que se monte la escena. */
export function rememberZoomIndex(index: number): number {
  remembered = clampZoomIndex(index);
  return remembered;
}

/** Nivel recordado; 1× si nunca se cambió. */
export function recalledZoomIndex(): number {
  return remembered;
}

/** Reinicia la memoria. Solo para pruebas y para cerrar sesión. */
export function forgetZoomIndex(): void {
  remembered = 0;
}
