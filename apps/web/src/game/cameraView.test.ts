import { describe, expect, it } from 'vitest';
import {
  CAMERA_ZOOM_LEVELS,
  clampZoomIndex,
  followLerp,
  forgetZoomIndex,
  recalledZoomIndex,
  rememberZoomIndex,
  stepZoomIndex,
  zoomFactor,
  zoomLabel,
  zoomTweenMs,
} from './cameraView';

describe('cámara del barrio', () => {
  it('publica niveles discretos sin valores arbitrarios', () => {
    expect(CAMERA_ZOOM_LEVELS).toEqual([1, 1.5, 2, 3]);
    expect(zoomFactor(0)).toBe(1);
    expect(zoomFactor(1)).toBe(1.5);
    expect(zoomFactor(2)).toBe(2);
    expect(zoomFactor(3)).toBe(3);
  });

  it('no sale del rango al subir o bajar', () => {
    expect(stepZoomIndex(0, -1)).toBe(0);
    expect(stepZoomIndex(3, 1)).toBe(3);
    expect(stepZoomIndex(1, 1)).toBe(2);
    expect(stepZoomIndex(2, -1)).toBe(1);
  });

  it('normaliza índices inválidos al nivel 1×', () => {
    expect(clampZoomIndex(Number.NaN)).toBe(0);
    expect(clampZoomIndex(-4)).toBe(0);
    expect(clampZoomIndex(99)).toBe(3);
    expect(clampZoomIndex(1.4)).toBe(1);
  });

  it('etiqueta el nivel con la cifra aplicada', () => {
    expect(zoomLabel(0)).toBe('1×');
    expect(zoomLabel(1)).toBe('1,5×');
    expect(zoomLabel(3)).toBe('3×');
  });

  it('anima el zoom solo si el sistema no pide movimiento reducido', () => {
    expect(zoomTweenMs(false)).toBe(180);
    expect(zoomTweenMs(true)).toBe(0);
    expect(followLerp(false)).toBeGreaterThan(0);
    expect(followLerp(false)).toBeLessThan(1);
    // Con movimiento reducido la cámara sigue al personaje, sin suavizado.
    expect(followLerp(true)).toBe(1);
  });

  it('conserva el zoom al abrir y cerrar el teléfono', () => {
    forgetZoomIndex();
    expect(recalledZoomIndex()).toBe(0);
    rememberZoomIndex(2);
    expect(recalledZoomIndex()).toBe(2);
    expect(zoomFactor(recalledZoomIndex())).toBe(2);
    rememberZoomIndex(42);
    expect(recalledZoomIndex()).toBe(3);
    forgetZoomIndex();
    expect(recalledZoomIndex()).toBe(0);
  });
});
