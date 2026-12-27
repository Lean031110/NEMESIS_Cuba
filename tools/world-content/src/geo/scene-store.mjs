// Almacén de escenas para el cliente: caché LRU, precarga y recuperación.
//
// El cliente pide teselas por id; nunca recibe toda la geometría nacional. El
// almacén:
// - deduplica cargas simultáneas de la misma escena,
// - verifica identidad e integridad de la escena antes de almacenarla,
// - precarga vecinos cercanos antes de que el jugador cruce el borde,
// - desaloja por LRU y por presupuesto de memoria,
// - reintenta con espera creciente y deja la escena en estado `error` sin
//   bloquear el resto del mundo.
//
// No conoce Phaser ni HTTP: recibe una función `loadScene(sceneId)`.

import { canonicalize } from '../canonical-json.mjs';
async function hashScene({ contentHash: _ignored, ...data }) {
  const bytes = new TextEncoder().encode(canonicalize(data));
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export const SCENE_STATES = Object.freeze(['idle', 'loading', 'ready', 'error', 'evicted']);

export function createSceneStore(options) {
  const {
    loadScene,
    getNeighbors = () => [],
    maxEntries = 12,
    maxBytes = 24 * 1024 * 1024,
    maxRetries = 2,
    retryDelayMs = 250,
    now = () => Date.now(),
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    verify = true,
    expectedHash,
  } = options;
  if (typeof loadScene !== 'function') throw new Error('loadScene es obligatorio');

  const cache = new Map();
  const inflight = new Map();
  const states = new Map();
  const failures = new Map();
  const stats = {
    hits: 0,
    misses: 0,
    loads: 0,
    errors: 0,
    evictions: 0,
    retries: 0,
    bytes: 0,
    prefetches: 0,
  };

  function touch(sceneId) {
    const entry = cache.get(sceneId);
    if (!entry) return null;
    cache.delete(sceneId);
    entry.lastUsed = now();
    cache.set(sceneId, entry);
    return entry;
  }

  function evictIfNeeded() {
    while (cache.size > maxEntries || stats.bytes > maxBytes) {
      const oldest = cache.keys().next();
      if (oldest.done) break;
      const sceneId = oldest.value;
      const entry = cache.get(sceneId);
      cache.delete(sceneId);
      stats.bytes -= entry.bytes;
      stats.evictions += 1;
      states.set(sceneId, 'evicted');
    }
  }

  async function loadWithRetry(sceneId, current) {
    let attempt = 0;
    for (;;) {
      try {
        // Una invalidación puede adelantarse incluso a la primera microtarea.
        if (!current()) throw new Error('Carga invalidada');
        stats.loads += 1;
        const scene = await loadScene(sceneId);
        if (!scene || typeof scene !== 'object') throw new Error('escena vacía');
        if (scene.sceneId !== sceneId) throw new Error('identificador de escena inesperado');
        if (expectedHash && (!scene.contentHash || expectedHash(sceneId) !== scene.contentHash)) {
          throw new Error('escena ausente o distinta del manifiesto');
        }
        if (
          (verify || expectedHash) &&
          (!scene.contentHash || (await hashScene(scene)) !== scene.contentHash)
        ) {
          throw new Error('hash de escena inválido');
        }
        return scene;
      } catch (error) {
        if (!current()) throw error;
        attempt += 1;
        if (attempt > maxRetries) {
          stats.errors += 1;
          failures.set(sceneId, {
            attempts: attempt,
            message: error instanceof Error ? error.message : String(error),
            at: now(),
          });
          states.set(sceneId, 'error');
          throw error;
        }
        stats.retries += 1;
        states.set(sceneId, 'loading');
        await sleep(retryDelayMs * 2 ** (attempt - 1));
        if (!current()) throw error;
      }
    }
  }

  async function get(sceneId) {
    const cached = touch(sceneId);
    if (cached) {
      stats.hits += 1;
      return cached.scene;
    }
    stats.misses += 1;
    if (inflight.has(sceneId)) return inflight.get(sceneId);
    states.set(sceneId, 'loading');
    const current = () => inflight.get(sceneId) === promise;
    const promise = Promise.resolve()
      .then(() => loadWithRetry(sceneId, current))
      .then((scene) => {
        if (!current()) return scene;
        const bytes = estimateSceneBytes(scene);
        cache.set(sceneId, { scene, bytes, lastUsed: now() });
        stats.bytes += bytes;
        states.set(sceneId, 'ready');
        failures.delete(sceneId);
        evictIfNeeded();
        return scene;
      })
      .finally(() => {
        if (current()) inflight.delete(sceneId);
      });
    inflight.set(sceneId, promise);
    return promise;
  }

  /** Carga en segundo plano la escena y sus vecinas; no propaga errores. */
  async function prefetch(sceneIds, { depth = 1 } = {}) {
    const queue = [...new Set(sceneIds)];
    const seen = new Set();
    let loaded = 0;
    for (let level = 0; level < depth; level += 1) {
      const next = [];
      for (const sceneId of queue) {
        if (seen.has(sceneId) || cache.has(sceneId)) continue;
        seen.add(sceneId);
        try {
          await get(sceneId);
          loaded += 1;
          for (const neighbour of getNeighbors(sceneId)) next.push(neighbour);
        } catch {
          // La precarga nunca rompe la escena actual.
        }
      }
      queue.length = 0;
      queue.push(...next);
    }
    stats.prefetches += loaded;
    return loaded;
  }

  function invalidate(sceneId) {
    inflight.delete(sceneId);
    const entry = cache.get(sceneId);
    if (entry) {
      cache.delete(sceneId);
      stats.bytes -= entry.bytes;
    }
    states.set(sceneId, 'idle');
    failures.delete(sceneId);
  }

  function invalidateAll() {
    cache.clear();
    inflight.clear();
    failures.clear();
    states.clear();
    stats.bytes = 0;
  }

  return Object.freeze({
    get,
    prefetch,
    invalidate,
    invalidateAll,
    state: (sceneId) => states.get(sceneId) ?? 'idle',
    failure: (sceneId) => failures.get(sceneId) ?? null,
    has: (sceneId) => cache.has(sceneId),
    stats: () => ({ ...stats, entries: cache.size, inflight: inflight.size }),
    sceneIds: () => [...cache.keys()],
  });
}

/** Estimación conservadora del tamaño en memoria de una escena. */
export function estimateSceneBytes(scene) {
  const features = (scene.layers ?? []).reduce(
    (sum, layer) => sum + (layer.features?.length ?? 0),
    0,
  );
  const positions = countPositions(scene);
  return 512 + features * 320 + positions * 24;
}

function countPositions(scene) {
  let count = 0;
  const walk = (value) => {
    if (Array.isArray(value) && value.length === 2 && typeof value[0] === 'number') {
      count += 1;
      return;
    }
    if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object') Object.values(value).forEach(walk);
  };
  for (const layer of scene.layers ?? []) walk(layer.features);
  return count;
}
