/**
 * Generador pseudoaleatorio determinista.
 *
 * Toda la generación procedural del proyecto exige que la misma semilla
 * produzca exactamente el mismo resultado, en cualquier máquina y en cualquier
 * orden de llamadas. Por eso no se usa `Math.random()` en ninguna parte del
 * pipeline: cada imagen, variante y mapa se deriva de `createRng(semilla)`.
 */

/** FNV-1a de 32 bits. Estable entre plataformas y sin dependencias. */
export function hashString(value) {
  let hash = 0x811c9dc5;
  const text = String(value);
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Combina varias partes (semilla, categoría, variante) en una sola semilla. */
export function mixSeed(...parts) {
  let seed = 0x9e3779b9;
  for (const part of parts) {
    const value = typeof part === 'number' ? part >>> 0 : hashString(part);
    seed ^= value + 0x9e3779b9 + (seed << 6) + (seed >>> 2);
    seed >>>= 0;
  }
  return seed >>> 0;
}

/** mulberry32: rápido, determinista y suficiente para arte procedural. */
export function mulberry32(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Interfaz de azar usada por los generadores.
 *
 * `int(maximo)` devuelve un entero en `[0, maximo)`, `range` un entero en
 * `[minimo, maximo]` y `chance` un booleano con probabilidad `p`.
 */
export function createRng(seedInput) {
  const seed =
    typeof seedInput === 'number' && Number.isFinite(seedInput)
      ? Math.abs(Math.trunc(seedInput)) >>> 0
      : hashString(seedInput ?? 'nemesis');
  const source = mulberry32(seed);
  return {
    seed,
    next: source,
    int(maxExclusive) {
      if (!(maxExclusive > 0)) return 0;
      return Math.floor(source() * maxExclusive);
    },
    range(minimum, maximum) {
      if (maximum < minimum) return minimum;
      return minimum + Math.floor(source() * (maximum - minimum + 1));
    },
    pick(list) {
      if (!Array.isArray(list) || list.length === 0) return undefined;
      return list[Math.floor(source() * list.length)];
    },
    chance(probability) {
      return source() < probability;
    },
    /** Barajado Fisher-Yates con la misma fuente determinista. */
    shuffle(list) {
      const copy = [...list];
      for (let index = copy.length - 1; index > 0; index -= 1) {
        const swap = Math.floor(source() * (index + 1));
        [copy[index], copy[swap]] = [copy[swap], copy[index]];
      }
      return copy;
    },
    fork(label) {
      return createRng(mixSeed(seed, label));
    },
  };
}

/** Ruido de valor de baja frecuencia: estable y sin patrón de rejilla visible. */
export function valueNoise(x, y, seed) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const at = (ix, iy) => (hashString(`${seed}:${ix}:${iy}`) & 0xffff) / 0xffff;
  const smooth = (t) => t * t * (3 - 2 * t);
  const u = smooth(xf);
  const v = smooth(yf);
  const a = at(xi, yi);
  const b = at(xi + 1, yi);
  const c = at(xi, yi + 1);
  const d = at(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Ruido fractal de dos octavas; suficiente para texturas de terreno. */
export function fbm(x, y, seed, octaves = 2) {
  let total = 0;
  let amplitude = 1;
  let frequency = 1;
  let norm = 0;
  for (let octave = 0; octave < octaves; octave += 1) {
    total += valueNoise(x * frequency, y * frequency, seed + octave * 1013) * amplitude;
    norm += amplitude;
    amplitude *= 0.5;
    frequency *= 2;
  }
  return total / norm;
}
