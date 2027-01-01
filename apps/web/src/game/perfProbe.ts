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

/** Tiempos de carga inicial en ms desde `timeOrigin`; `null` si no hay dato real. */
export interface LoadStats {
  readonly domContentLoadedMs: number | null;
  readonly loadEventMs: number | null;
  readonly firstSceneReadyMs: number | null;
}

export interface PerfTransition {
  readonly scene: string;
  /** ms desde el inicio de la sesión actual (o del último `reset`). */
  readonly atMs: number;
  readonly heapUsedBytes: number | null;
}

export interface SessionStats {
  readonly elapsedMs: number;
  readonly interiorEnters: number;
  readonly interiorExits: number;
  readonly transitions: readonly PerfTransition[];
  readonly heapSamples: number;
  readonly heapFirstBytes: number | null;
  readonly heapLastBytes: number | null;
  readonly heapMaxBytes: number | null;
  readonly heapGrowthBytes: number | null;
  readonly heapGrowthBytesPerMinute: number | null;
}

export interface PerfSnapshot {
  readonly scene: string;
  readonly frames: FrameStats | null;
  readonly heap: HeapSnapshot | null;
  readonly details: PerfDetails;
  readonly load: LoadStats;
  readonly session: SessionStats;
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

interface NavigationEntryLike {
  readonly domContentLoadedEventEnd?: unknown;
  readonly loadEventEnd?: unknown;
}

interface PerformanceWithNavigation {
  readonly getEntriesByType?: (type: string) => unknown;
}

interface GlobalWithNavigation {
  readonly performance?: PerformanceWithNavigation;
}

/** Un máximo de transiciones y muestras de heap para no crecer sin límite. */
export const MAX_TRANSITIONS = 50;
export const MAX_HEAP_SAMPLES = 1800;

function nonNegativeFinite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

/**
 * Lee los tiempos reales de navegación (`performance.getEntriesByType('navigation')`).
 * Si el navegador no expone la entrada o el evento aún no terminó (`0`), devuelve
 * `null`: no se estima ni se rellena con valores ficticios.
 */
export function readLoadTiming(source: unknown = globalThis): {
  domContentLoadedMs: number | null;
  loadEventMs: number | null;
} {
  if (source === null || typeof source !== 'object') {
    return { domContentLoadedMs: null, loadEventMs: null };
  }
  const performance = (source as GlobalWithNavigation).performance;
  if (performance === undefined || performance === null || typeof performance !== 'object') {
    return { domContentLoadedMs: null, loadEventMs: null };
  }
  if (typeof performance.getEntriesByType !== 'function') {
    return { domContentLoadedMs: null, loadEventMs: null };
  }
  const entries = performance.getEntriesByType('navigation');
  if (!Array.isArray(entries) || entries.length === 0) {
    return { domContentLoadedMs: null, loadEventMs: null };
  }
  const entry = entries[0] as NavigationEntryLike | null | undefined;
  if (entry === null || entry === undefined || typeof entry !== 'object') {
    return { domContentLoadedMs: null, loadEventMs: null };
  }
  return {
    domContentLoadedMs: nonNegativeFinite(entry.domContentLoadedEventEnd),
    loadEventMs: nonNegativeFinite(entry.loadEventEnd),
  };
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

interface HeapSample {
  readonly atMs: number;
  readonly usedBytes: number;
}

export class PerfProbe {
  readonly #frames: FrameTimeWindow;
  readonly #heap: () => HeapSnapshot | null;
  readonly #now: () => number;
  readonly #loadTiming: () => { domContentLoadedMs: number | null; loadEventMs: number | null };
  #scene = 'none';
  #details: PerfDetails = {};
  #startedAtMs: number;
  #firstSceneReadyMs: number | null = null;
  #interiorEnters = 0;
  #interiorExits = 0;
  #transitions: PerfTransition[] = [];
  #heapSamples: HeapSample[] = [];

  constructor(
    options: {
      capacity?: number;
      heap?: () => HeapSnapshot | null;
      now?: () => number;
      loadTiming?: () => { domContentLoadedMs: number | null; loadEventMs: number | null };
    } = {},
  ) {
    this.#frames = new FrameTimeWindow(options.capacity ?? 300);
    this.#heap = options.heap ?? (() => readHeapSnapshot());
    this.#now = options.now ?? (() => globalThis.performance?.now() ?? Date.now());
    this.#loadTiming = options.loadTiming ?? (() => readLoadTiming());
    this.#startedAtMs = this.#now();
  }

  #elapsedSinceStart(atMs: number): number {
    return Math.max(0, atMs - this.#startedAtMs);
  }

  /** Empieza una medición limpia de una escena (barrio o interior). */
  enter(scene: string, details: PerfDetails = {}): void {
    const now = this.#now();
    // El primer barrio listo es la referencia real de carga inicial; se conserva
    // aunque después se llame a `reset()` entre escenarios.
    if (this.#firstSceneReadyMs === null && scene === 'neighborhood') {
      this.#firstSceneReadyMs = now;
    }
    const previous = this.#scene;
    if (scene === 'interior' && previous !== 'interior') this.#interiorEnters += 1;
    if (previous === 'interior' && scene !== 'interior') this.#interiorExits += 1;
    this.#scene = scene;
    this.#details = { ...details };
    this.#frames.reset();
    const heap = this.#heap();
    this.#transitions.push({
      scene,
      atMs: this.#elapsedSinceStart(now),
      heapUsedBytes: heap === null ? null : heap.usedBytes,
    });
    if (this.#transitions.length > MAX_TRANSITIONS) {
      this.#transitions.splice(0, this.#transitions.length - MAX_TRANSITIONS);
    }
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

  /**
   * Guarda una muestra real de heap para seguir sesiones prolongadas y ciclos
   * de interiores. Devuelve el heap leído o `null` si el navegador no lo expone.
   * La llama la escena una vez por segundo; no crea timers propios.
   */
  recordHeapSample(): HeapSnapshot | null {
    const heap = this.#heap();
    if (heap === null) return null;
    this.#heapSamples.push({
      atMs: this.#elapsedSinceStart(this.#now()),
      usedBytes: heap.usedBytes,
    });
    if (this.#heapSamples.length > MAX_HEAP_SAMPLES) {
      this.#heapSamples.splice(0, this.#heapSamples.length - MAX_HEAP_SAMPLES);
    }
    return heap;
  }

  reset(): void {
    this.#frames.reset();
    this.#details = {};
    this.#scene = 'none';
    this.#startedAtMs = this.#now();
    this.#interiorEnters = 0;
    this.#interiorExits = 0;
    this.#transitions = [];
    this.#heapSamples = [];
  }

  #sessionStats(now: number): SessionStats {
    const samples = this.#heapSamples;
    const first = samples[0];
    const last = samples[samples.length - 1];
    let max: number | null = null;
    for (const sample of samples) {
      max = max === null ? sample.usedBytes : Math.max(max, sample.usedBytes);
    }
    let growth: number | null = null;
    let perMinute: number | null = null;
    if (first !== undefined && last !== undefined && samples.length >= 2) {
      growth = last.usedBytes - first.usedBytes;
      const span = last.atMs - first.atMs;
      perMinute = span > 0 ? (growth * 60_000) / span : null;
    }
    return {
      elapsedMs: this.#elapsedSinceStart(now),
      interiorEnters: this.#interiorEnters,
      interiorExits: this.#interiorExits,
      transitions: [...this.#transitions],
      heapSamples: samples.length,
      heapFirstBytes: first === undefined ? null : first.usedBytes,
      heapLastBytes: last === undefined ? null : last.usedBytes,
      heapMaxBytes: max,
      heapGrowthBytes: growth,
      heapGrowthBytesPerMinute: perMinute,
    };
  }

  snapshot(): PerfSnapshot {
    const now = this.#now();
    const timing = this.#loadTiming();
    return {
      scene: this.#scene,
      frames: this.#frames.stats(),
      heap: this.#heap(),
      details: { ...this.#details },
      load: {
        domContentLoadedMs: timing.domContentLoadedMs,
        loadEventMs: timing.loadEventMs,
        firstSceneReadyMs: this.#firstSceneReadyMs,
      },
      session: this.#sessionStats(now),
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
