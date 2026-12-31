/**
 * Sonda ligera de rendimiento para medir en dispositivo físico y en pruebas.
 *
 * No simula hardware ni inventa métricas: solo agrega los tiempos de fotograma
 * reales que las escenas Phaser pasan a `recordFrame(time)`, el heap que
 * exponga el navegador (`performance.memory`, exclusivo de Chromium) y los
 * contadores de escena que cada escena declare. La consola remota puede leer
 * `window.__NEMESIS_PERF__.snapshot()` durante una prueba en Android.
 */

/** Un hueco mayor que esto (pestaña oculta, pausa, interior) no es un frame lento. */
export const FRAME_GAP_MS = 250;
/** Un fotograma por encima de 33,4 ms no sostiene 30 FPS. */
export const LONG_FRAME_MS = 1000 / 30;

export interface FrameStats {
  readonly samples: number;
  /** FPS medios del periodo muestreado (1000 / media del tiempo de frame). */
  readonly fpsAvg: number;
  readonly frameMsP50: number;
  readonly frameMsP95: number;
  readonly frameMsMax: number;
  readonly longFrames: number;
}

export interface HeapSnapshot {
  readonly usedBytes: number;
  readonly totalBytes: number;
  readonly limitBytes: number | null;
}

export interface PerfDetails {
  readonly [key: string]: string | number | boolean | null;
}

export interface PerfSnapshot {
  readonly scene: string;
  readonly frames: FrameStats | null;
  readonly heap: HeapSnapshot | null;
  readonly details: PerfDetails;
}

export interface PerfGlobal {
  snapshot(): PerfSnapshot;
  reset(): void;
}

interface PerformanceWithMemory {
  readonly memory?: {
    readonly usedJSHeapSize?: unknown;
    readonly totalJSHeapSize?: unknown;
    readonly jsHeapSizeLimit?: unknown;
  };
}

interface GlobalWithPerformance {
  readonly performance?: PerformanceWithMemory;
}

function percentile(sorted: readonly number[], fraction: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.ceil(fraction * sorted.length) - 1);
  return sorted[Math.max(0, index)] ?? 0;
}

/**
 * Ventana circular de tiempos de fotograma en ms. Ignora el primer timestamp,
 * los retrocesos y los huecos mayores que `FRAME_GAP_MS` para que una pausa o
 * el cambio a un interior no falseen la medida.
 */
export class FrameTimeWindow {
  readonly #capacity: number;
  #samples: number[] = [];
  #next = 0;
  #last: number | null = null;

  constructor(capacity = 300) {
    if (!Number.isFinite(capacity) || capacity < 1) {
      throw new Error('capacidad inválida para la ventana de frames');
    }
    this.#capacity = Math.trunc(capacity);
  }

  get size(): number {
    return this.#samples.length;
  }

  record(timeMs: number): boolean {
    if (!Number.isFinite(timeMs)) return false;
    const last = this.#last;
    if (last === null) {
      this.#last = timeMs;
      return false;
    }
    const delta = timeMs - last;
    // Un retroceso no toca la referencia válida: el siguiente frame correcto
    // se mide desde el último timestamp aceptado.
    if (delta <= 0) return false;
    this.#last = timeMs;
    if (delta > FRAME_GAP_MS) return false;
    if (this.#samples.length < this.#capacity) {
      this.#samples.push(delta);
    } else {
      this.#samples[this.#next] = delta;
      this.#next = (this.#next + 1) % this.#capacity;
    }
    return true;
  }

  reset(): void {
    this.#samples = [];
    this.#next = 0;
    this.#last = null;
  }

  stats(): FrameStats | null {
    if (this.#samples.length === 0) return null;
    const sorted = [...this.#samples].sort((a, b) => a - b);
    const sum = sorted.reduce((total, value) => total + value, 0);
    const mean = sum / sorted.length;
    return {
      samples: sorted.length,
      fpsAvg: mean > 0 ? 1000 / mean : 0,
      frameMsP50: percentile(sorted, 0.5),
      frameMsP95: percentile(sorted, 0.95),
      frameMsMax: sorted[sorted.length - 1] ?? 0,
      longFrames: sorted.filter((value) => value > LONG_FRAME_MS).length,
    };
  }
}

/**
 * Lee `globalThis.performance.memory` cuando el navegador lo ofrece (Chromium).
 * En navegadores sin esa API devuelve `null`: no se estima ni se rellena con
 * un valor ficticio.
 */
export function readHeapSnapshot(source: unknown = globalThis): HeapSnapshot | null {
  if (source === null || typeof source !== 'object') return null;
  const performance = (source as GlobalWithPerformance).performance;
  if (performance === null || performance === undefined || typeof performance !== 'object') {
    return null;
  }
  const memory = performance.memory;
  if (memory === undefined || memory === null) return null;
  const used = memory.usedJSHeapSize;
  const total = memory.totalJSHeapSize;
  const limit = memory.jsHeapSizeLimit;
  if (
    typeof used !== 'number' ||
    !Number.isFinite(used) ||
    used < 0 ||
    typeof total !== 'number' ||
    !Number.isFinite(total) ||
    total < 0
  ) {
    return null;
  }
  return {
    usedBytes: used,
    totalBytes: total,
    limitBytes: typeof limit === 'number' && Number.isFinite(limit) && limit >= 0 ? limit : null,
  };
}

export class PerfProbe {
  readonly #frames: FrameTimeWindow;
  readonly #heap: () => HeapSnapshot | null;
  #scene = 'none';
  #details: PerfDetails = {};

  constructor(options: { capacity?: number; heap?: () => HeapSnapshot | null } = {}) {
    this.#frames = new FrameTimeWindow(options.capacity ?? 300);
    this.#heap = options.heap ?? (() => readHeapSnapshot());
  }

  /** Empieza una medición limpia de una escena (barrio o interior). */
  enter(scene: string, details: PerfDetails = {}): void {
    this.#scene = scene;
    this.#details = { ...details };
    this.#frames.reset();
  }

  setScene(scene: string, details: PerfDetails = {}): void {
    this.#scene = scene;
    this.#details = { ...details };
  }

  setDetails(details: PerfDetails): void {
    this.#details = { ...this.#details, ...details };
  }

  recordFrame(timeMs: number): boolean {
    return this.#frames.record(timeMs);
  }

  frameStats(): FrameStats | null {
    return this.#frames.stats();
  }

  reset(): void {
    this.#frames.reset();
    this.#details = {};
    this.#scene = 'none';
  }

  snapshot(): PerfSnapshot {
    return {
      scene: this.#scene,
      frames: this.#frames.stats(),
      heap: this.#heap(),
      details: { ...this.#details },
    };
  }
}

/** Sonda compartida por las escenas del cliente. */
export const perfProbe = new PerfProbe();

/**
 * Publica la sonda en `globalThis` para leerla desde la consola de depuración
 * remota (Chrome Android) o desde una prueba. Devuelve una limpieza que solo
 * borra el objeto si sigue siendo el mismo.
 */
export function publishPerfProbe(
  target: { __NEMESIS_PERF__?: PerfGlobal } | undefined,
  probe: PerfProbe = perfProbe,
): () => void {
  if (target === undefined) return () => undefined;
  const handle: PerfGlobal = {
    snapshot: () => probe.snapshot(),
    reset: () => probe.reset(),
  };
  target.__NEMESIS_PERF__ = handle;
  return () => {
    if (target.__NEMESIS_PERF__ === handle) delete target.__NEMESIS_PERF__;
  };
}
