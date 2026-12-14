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
