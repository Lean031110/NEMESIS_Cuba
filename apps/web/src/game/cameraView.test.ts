import { describe, expect, it } from 'vitest';
import {
  CAMERA_ZOOM_LEVELS,
  clampCameraScroll,
  clampZoomFactor,
  classifyPointerGesture,
  isDragGesture,
  nearestZoomIndex,
  zoomByPinch,
  zoomByWheel,
  zoomFactorLabel,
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

  it('rueda y pellizco cambian el zoom de forma gradual y acotada', () => {
    expect(clampZoomFactor(0.2)).toBe(1);
    expect(clampZoomFactor(9)).toBe(3);
    expect(zoomByWheel(1, -100)).toBeGreaterThan(1);
    expect(zoomByWheel(1, -100)).toBeLessThan(1.5);
    expect(zoomByWheel(3, -500)).toBe(3);
    expect(zoomByWheel(1, 500)).toBe(1);
    expect(zoomByPinch(1.5, 100, 150)).toBeCloseTo(2.25, 2);
    expect(zoomByPinch(3, 100, 500)).toBe(3);
    expect(zoomFactorLabel(1.5)).toBe('1,5×');
    expect(nearestZoomIndex(1.6)).toBe(1);
  });

  it('el arrastre no es un toque y la cámara respeta los límites del mapa', () => {
    expect(isDragGesture({ x: 10, y: 10 }, { x: 12, y: 12 })).toBe(false);
    expect(isDragGesture({ x: 10, y: 10 }, { x: 40, y: 10 })).toBe(true);
    expect(clampCameraScroll(-50, 320, 2, 960)).toBe(0);
    expect(clampCameraScroll(9999, 320, 2, 960)).toBe(800);
    expect(clampCameraScroll(100, 320, 1, 960)).toBe(100);
  });

  it('un arrastre nunca es un toque, tampoco en modo seguimiento', () => {
    const start = { x: 100, y: 100 };
    // El clasificador no mira el modo de cámara: la distancia decide.
    expect(classifyPointerGesture({ pointers: 1, start, current: { x: 103, y: 102 } })).toBe(
      'tap',
    );
    expect(classifyPointerGesture({ pointers: 1, start, current: { x: 160, y: 100 } })).toBe(
      'drag',
    );
    expect(classifyPointerGesture({ pointers: 2, start, current: { x: 101, y: 101 } })).toBe(
      'pinch',
    );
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
