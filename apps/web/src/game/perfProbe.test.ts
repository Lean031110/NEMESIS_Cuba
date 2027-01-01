import { describe, expect, it } from 'vitest';
import {
  FRAME_GAP_MS,
  FrameTimeWindow,
  MAX_TRANSITIONS,
  PerfProbe,
  publishPerfProbe,
  readHeapSnapshot,
  readLoadTiming,
  type HeapSnapshot,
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
    expect(probe.snapshot()).toMatchObject({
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

describe('carga inicial y sesión', () => {
  it('lee los tiempos de navegación reales y devuelve null si faltan o no terminaron', () => {
    expect(readLoadTiming(undefined)).toEqual({ domContentLoadedMs: null, loadEventMs: null });
    expect(readLoadTiming({})).toEqual({ domContentLoadedMs: null, loadEventMs: null });
    expect(readLoadTiming({ performance: {} })).toEqual({
      domContentLoadedMs: null,
      loadEventMs: null,
    });
    expect(readLoadTiming({ performance: { getEntriesByType: () => [] } })).toEqual({
      domContentLoadedMs: null,
      loadEventMs: null,
    });
    expect(readLoadTiming({ performance: { getEntriesByType: () => ({}) } })).toEqual({
      domContentLoadedMs: null,
      loadEventMs: null,
    });
    expect(
      readLoadTiming({
        performance: {
          getEntriesByType: () => [{ domContentLoadedEventEnd: 120, loadEventEnd: 0 }],
        },
      }),
    ).toEqual({ domContentLoadedMs: 120, loadEventMs: null });
    expect(
      readLoadTiming({
        performance: {
          getEntriesByType: () => [{ domContentLoadedEventEnd: 120, loadEventEnd: 340 }],
        },
      }),
    ).toEqual({ domContentLoadedMs: 120, loadEventMs: 340 });
  });

  it('fija firstSceneReadyMs en el primer barrio listo y lo conserva tras reset', () => {
    let now = 0;
    const probe = new PerfProbe({
      now: () => now,
      heap: () => null,
      loadTiming: () => ({ domContentLoadedMs: 100, loadEventMs: null }),
    });
    now = 10;
    probe.enter('interior', { template: 'bodega' });
    expect(probe.snapshot().load.firstSceneReadyMs).toBeNull();
    now = 50;
    probe.enter('neighborhood');
    now = 500;
    probe.enter('interior', { template: 'bodega' });
    now = 900;
    probe.enter('neighborhood');
    expect(probe.snapshot().load).toEqual({
      domContentLoadedMs: 100,
      loadEventMs: null,
      firstSceneReadyMs: 50,
    });
    probe.reset();
    expect(probe.snapshot().load.firstSceneReadyMs).toBe(50);
  });

  it('cuenta entradas y salidas de interior y limita el historial de transiciones', () => {
    let now = 0;
    const probe = new PerfProbe({ now: () => now, heap: () => null });
    now = 10;
    probe.enter('neighborhood');
    now = 20;
    probe.enter('interior', { template: 'bodega' });
    now = 30;
    probe.enter('neighborhood');
    now = 40;
    probe.enter('interior', { template: 'mercado' });
    now = 50;
    probe.enter('neighborhood');
    const session = probe.snapshot().session;
    expect(session.interiorEnters).toBe(2);
    expect(session.interiorExits).toBe(2);
    expect(session.transitions.map((entry) => [entry.scene, entry.atMs])).toEqual([
      ['neighborhood', 10],
      ['interior', 20],
      ['neighborhood', 30],
      ['interior', 40],
      ['neighborhood', 50],
    ]);
    expect(session.transitions.every((entry) => entry.heapUsedBytes === null)).toBe(true);
    for (let index = 0; index < MAX_TRANSITIONS + 10; index += 1) {
      now += 1;
      probe.enter('interior');
    }
    expect(probe.snapshot().session.transitions).toHaveLength(MAX_TRANSITIONS);
    // El primer `enter('interior')` del bucle cuenta como tercera entrada.
    expect(probe.snapshot().session.interiorEnters).toBe(3);
    probe.reset();
    expect(probe.snapshot().session).toMatchObject({
      elapsedMs: 0,
      interiorEnters: 0,
      interiorExits: 0,
      transitions: [],
      heapSamples: 0,
    });
  });

  it('resume muestras reales de heap con crecimiento y no inventa si falta memoria', () => {
    let now = 0;
    let heap: HeapSnapshot | null = { usedBytes: 1000, totalBytes: 2000, limitBytes: null };
    const probe = new PerfProbe({ now: () => now, heap: () => heap });
    now = 50;
    probe.enter('neighborhood');
    now = 60_000;
    expect(probe.recordHeapSample()).toEqual(heap);
    now = 120_000;
    heap = { usedBytes: 1500, totalBytes: 3000, limitBytes: null };
    probe.recordHeapSample();
    const session = probe.snapshot().session;
    expect(session).toMatchObject({
      heapSamples: 2,
      heapFirstBytes: 1000,
      heapLastBytes: 1500,
      heapMaxBytes: 1500,
      heapGrowthBytes: 500,
      heapGrowthBytesPerMinute: 500,
    });
    now = 180_000;
    heap = null;
    expect(probe.recordHeapSample()).toBeNull();
    expect(probe.snapshot().session.heapSamples).toBe(2);
    probe.reset();
    expect(probe.snapshot().session).toMatchObject({
      heapSamples: 0,
      heapFirstBytes: null,
      heapLastBytes: null,
      heapMaxBytes: null,
      heapGrowthBytes: null,
      heapGrowthBytesPerMinute: null,
    });
  });
});
