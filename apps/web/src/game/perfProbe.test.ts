import { describe, expect, it } from 'vitest';
import {
  FRAME_GAP_MS,
  FrameTimeWindow,
  PerfProbe,
  publishPerfProbe,
  readHeapSnapshot,
  type PerfGlobal,
} from './perfProbe';

describe('FrameTimeWindow', () => {
  it('calcula FPS medios, percentiles, máximo y frames lentos con una ventana circular', () => {
    const window = new FrameTimeWindow(4);
    expect(window.stats()).toBeNull();
    // Primer timestamp: solo fija la referencia.
    expect(window.record(0)).toBe(false);
    for (const time of [16, 32, 80, 96]) {
      // Deltas: 16, 16, 48, 16. 48 ms es un frame lento (> 33,4).
      expect(window.record(time)).toBe(true);
    }
    const stats = window.stats()!;
    expect(stats.samples).toBe(4);
    expect(stats.frameMsP50).toBe(16);
    expect(stats.frameMsP95).toBe(48);
    expect(stats.frameMsMax).toBe(48);
    expect(stats.longFrames).toBe(1);
    expect(stats.fpsAvg).toBeCloseTo(1000 / 24, 5);
    // La ventana es circular: al añadir 128 (delta 32) sale el primer 16.
    window.record(128);
    expect(window.size).toBe(4);
    expect(window.stats()).toMatchObject({ frameMsMax: 48, longFrames: 1 });
  });

  it('ignora huecos de pausa, retrocesos y timestamps no finitos sin contaminar la medida', () => {
    const window = new FrameTimeWindow();
    window.record(100);
    expect(window.record(116)).toBe(true);
    expect(window.record(116 + FRAME_GAP_MS + 1)).toBe(false);
    expect(window.record(50)).toBe(false);
    expect(window.record(Number.NaN)).toBe(false);
    expect(window.record(Number.POSITIVE_INFINITY)).toBe(false);
    // Tras el hueco (último timestamp válido 367), el 50 regresivo no cambia la
    // referencia: el siguiente 384 llega 17 ms después y sí cuenta.
    expect(window.record(134 + FRAME_GAP_MS)).toBe(true);
    expect(window.stats()).toMatchObject({ samples: 2, frameMsMax: 17 });
    window.reset();
    expect(window.stats()).toBeNull();
  });

  it('un timestamp regresivo no invalida la referencia ni descarta el siguiente frame correcto', () => {
    const window = new FrameTimeWindow();
    window.record(1000);
    expect(window.record(1016)).toBe(true);
    // Retroceso a un valor muy anterior seguido del frame correcto: el delta
    // se mide desde 1016, no desde el retroceso, y no supera el hueco.
    expect(window.record(10)).toBe(false);
    expect(window.record(1032)).toBe(true);
    expect(window.stats()).toMatchObject({ samples: 2, frameMsP50: 16, frameMsMax: 16 });
  });

  it('rechaza una capacidad inválida', () => {
    expect(() => new FrameTimeWindow(0)).toThrow();
    expect(() => new FrameTimeWindow(-5)).toThrow();
    expect(() => new FrameTimeWindow(Number.NaN)).toThrow();
  });
});

describe('readHeapSnapshot', () => {
  it('devuelve null si el navegador no expone performance.memory o los valores no son válidos', () => {
    expect(readHeapSnapshot(undefined)).toBeNull();
    expect(readHeapSnapshot({})).toBeNull();
    expect(readHeapSnapshot({ performance: {} })).toBeNull();
    expect(readHeapSnapshot({ performance: { memory: { usedJSHeapSize: '10' } } })).toBeNull();
    expect(
      readHeapSnapshot({ performance: { memory: { usedJSHeapSize: 10, totalJSHeapSize: -1 } } }),
    ).toBeNull();
    expect(
      readHeapSnapshot({
        performance: { memory: { usedJSHeapSize: Number.NaN, totalJSHeapSize: 5 } },
      }),
    ).toBeNull();
  });

  it('lee used/total/límite reales cuando existen', () => {
    expect(
      readHeapSnapshot({
        performance: {
          memory: { usedJSHeapSize: 1234, totalJSHeapSize: 5678, jsHeapSizeLimit: 9999 },
        },
      }),
    ).toEqual({ usedBytes: 1234, totalBytes: 5678, limitBytes: 9999 });
    expect(
      readHeapSnapshot({
        performance: {
          memory: { usedJSHeapSize: 1, totalJSHeapSize: 2, jsHeapSizeLimit: null },
        },
      }),
    ).toEqual({ usedBytes: 1, totalBytes: 2, limitBytes: null });
  });

  it('lee globalThis.performance.memory en Chromium y devuelve null sin esa API', () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis.performance, 'memory');
    const cleanup = () => {
      if (descriptor !== undefined)
        Object.defineProperty(globalThis.performance, 'memory', descriptor);
      else Reflect.deleteProperty(globalThis.performance, 'memory');
    };
    try {
      // Navegador sin la API (Firefox/Safari): no hay memory en performance
      // ni en globalThis.memory; la sonda debe devolver null.
      Reflect.deleteProperty(globalThis.performance, 'memory');
      expect((globalThis as { memory?: unknown }).memory).toBeUndefined();
      expect(readHeapSnapshot()).toBeNull();

      // Chromium expone performance.memory con las tres magnitudes.
      Object.defineProperty(globalThis.performance, 'memory', {
        configurable: true,
        value: { usedJSHeapSize: 1234, totalJSHeapSize: 5678, jsHeapSizeLimit: 9999 },
      });
      expect(readHeapSnapshot()).toEqual({
        usedBytes: 1234,
        totalBytes: 5678,
        limitBytes: 9999,
      });

      // Si el navegador omite el límite, se representa como null.
      Object.defineProperty(globalThis.performance, 'memory', {
        configurable: true,
        value: { usedJSHeapSize: 10, totalJSHeapSize: 20 },
      });
      expect(readHeapSnapshot()).toEqual({ usedBytes: 10, totalBytes: 20, limitBytes: null });
    } finally {
      cleanup();
    }
    expect(readHeapSnapshot()).toBeNull();
  });
});

describe('PerfProbe', () => {
  it('agrega frames, detalles y heap por escena y se limpia al entrar en otra', () => {
    const probe = new PerfProbe({
      capacity: 10,
      heap: () => ({ usedBytes: 100, totalBytes: 200, limitBytes: null }),
    });
    expect(probe.snapshot()).toEqual({
      scene: 'none',
      frames: null,
      heap: { usedBytes: 100, totalBytes: 200, limitBytes: null },
      details: {},
    });
    probe.enter('neighborhood', { actors: 12, assetsLoaded: 7 });
    probe.recordFrame(0);
    probe.recordFrame(16);
    probe.recordFrame(32);
    probe.setDetails({ actors: 13, assetsFailed: 0 });
    const snapshot = probe.snapshot();
    expect(snapshot.scene).toBe('neighborhood');
    expect(snapshot.frames).toMatchObject({ samples: 2, frameMsP50: 16, frameMsMax: 16 });
    expect(snapshot.details).toEqual({ actors: 13, assetsLoaded: 7, assetsFailed: 0 });

    // Cambiar de escena no arrastra los frames del barrio.
    probe.enter('interior', { template: 'bodega' });
    expect(probe.snapshot().frames).toBeNull();
    probe.recordFrame(0);
    probe.recordFrame(50);
    // Al salir del interior y volver al barrio se abre una ventana nueva.
    probe.enter('neighborhood');
    expect(probe.snapshot().scene).toBe('neighborhood');
    expect(probe.snapshot().frames).toBeNull();
    probe.recordFrame(0);
    probe.recordFrame(20);
    expect(probe.frameStats()).toMatchObject({ samples: 1, frameMsP50: 20 });
    probe.reset();
    expect(probe.snapshot()).toMatchObject({ scene: 'none', frames: null, details: {} });
  });

  it('publica la sonda en un objeto global y la retira solo si sigue siendo la suya', () => {
    const target: { __NEMESIS_PERF__?: PerfGlobal } = {};
    const probe = new PerfProbe({ heap: () => null });
    probe.enter('neighborhood', { actors: 3 });
    probe.recordFrame(0);
    probe.recordFrame(16);
    const cleanup = publishPerfProbe(target, probe);
    expect(target.__NEMESIS_PERF__?.snapshot()).toMatchObject({
      scene: 'neighborhood',
      frames: { samples: 1, frameMsP50: 16 },
    });
    target.__NEMESIS_PERF__?.reset();
    expect(target.__NEMESIS_PERF__?.snapshot().frames).toBeNull();
    cleanup();
    expect(target.__NEMESIS_PERF__).toBeUndefined();

    const other: PerfGlobal = { snapshot: () => probe.snapshot(), reset: () => undefined };
    const cleanup2 = publishPerfProbe(target, probe);
    target.__NEMESIS_PERF__ = other;
    cleanup2();
    expect(target.__NEMESIS_PERF__).toBe(other);
    expect(publishPerfProbe(undefined)).toBeTypeOf('function');
  });
});
