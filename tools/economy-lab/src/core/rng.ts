/**
 * Generador pseudoaleatorio determinista y sembrado.
 *
 * xoshiro128** (32 bits) es rápido, tiene periodo 2^128-1 y estado pequeño.
 * Cada flujo ("stream") deriva una semilla propia de la semilla raíz mediante
 * splitmix32, de modo que añadir un consumidor de números aleatorios no altera
 * las secuencias de los demás. No se usa Math.random en ninguna parte del motor.
 */

const MASK32 = 0xffffffff;

function rotl(value: number, shift: number): number {
  return ((value << shift) | (value >>> (32 - shift))) >>> 0;
}

export class Rng {
  #s0: number;
  #s1: number;
  #s2: number;
  #s3: number;
  readonly seed: number;
  readonly stream: string;
  #draws = 0;

  constructor(seed: number, stream = 'root') {
    const root = hashSeed(`${seed}:${stream}`);
    this.seed = root >>> 0;
    this.stream = stream;
    let state = root >>> 0;
    const next = (): number => {
      state = (state + 0x9e3779b9) >>> 0;
      let z = state;
      z = Math.imul(z ^ (z >>> 16), 0x21f0aaad) >>> 0;
      z = Math.imul(z ^ (z >>> 15), 0x735a2d97) >>> 0;
      return (z ^ (z >>> 15)) >>> 0;
    };
    this.#s0 = next();
    this.#s1 = next();
    this.#s2 = next();
    this.#s3 = next();
    if ((this.#s0 | this.#s1 | this.#s2 | this.#s3) === 0) this.#s0 = 1;
  }

  /** Flujo independiente derivado de la misma semilla raíz. */
  fork(stream: string): Rng {
    return new Rng(this.seed >>> 0, stream);
  }

  get draws(): number {
    return this.#draws;
  }

  /** Entero sin signo de 32 bits. */
  nextUint32(): number {
    this.#draws += 1;
    const result = Math.imul(rotl(Math.imul(this.#s1, 5) >>> 0, 7), 9) >>> 0;
    const t = (this.#s1 << 9) >>> 0;
    this.#s2 = (this.#s2 ^ this.#s0) >>> 0;
    this.#s3 = (this.#s3 ^ this.#s1) >>> 0;
    this.#s1 = (this.#s1 ^ this.#s2) >>> 0;
    this.#s0 = (this.#s0 ^ this.#s3) >>> 0;
    this.#s2 = (this.#s2 ^ t) >>> 0;
    this.#s3 = rotl(this.#s3, 11);
    return result;
  }

  /** Float en [0, 1) con 53 bits de precisión. */
  nextFloat(): number {
    const high = this.nextUint32() >>> 5;
    const low = this.nextUint32() >>> 6;
    return (high * 67_108_864 + low) / 9_007_199_254_740_992;
  }

  /** Entero uniforme en [min, max] inclusive. */
  nextInt(min: number, max: number): number {
    if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min > max) {
      throw new RangeError(`rango entero inválido: ${min}..${max}`);
    }
    const span = max - min + 1;
    if (span > 0x1_0000_0000) throw new RangeError('rango demasiado amplio para nextInt');
    const limit = Math.floor(0x1_0000_0000 / span) * span;
    let value = this.nextUint32();
    while (value >= limit) value = this.nextUint32();
    return min + (value % span);
  }

  /** Booleano con probabilidad p en puntos básicos. */
  chanceBp(basisPoints: number): boolean {
    if (!Number.isInteger(basisPoints) || basisPoints < 0 || basisPoints > 10_000) {
      throw new RangeError(`probabilidad inválida: ${basisPoints} bp`);
    }
    return this.nextInt(1, 10_000) <= basisPoints;
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new RangeError('pick sobre lista vacía');
    const index = this.nextInt(0, items.length - 1);
    return items[index] as T;
  }

  shuffle<T>(items: readonly T[]): T[] {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = this.nextInt(0, i);
      const a = copy[i] as T;
      copy[i] = copy[j] as T;
      copy[j] = a;
    }
    return copy;
  }

  /** Distribución normal estándar (Box-Muller). */
  gaussian(): number {
    let u = 0;
    while (u === 0) u = this.nextFloat();
    const v = this.nextFloat();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  /** Muestreo de una distribución lognormal con media multiplicativa dada. */
  lognormal(median: number, sigma: number): number {
    return median * Math.exp(sigma * this.gaussian());
  }

  /** Estado serializable para checkpoints reproducibles. */
  snapshot(): { seed: number; stream: string; draws: number; state: [number, number, number, number] } {
    return {
      seed: this.seed,
      stream: this.stream,
      draws: this.#draws,
      state: [this.#s0, this.#s1, this.#s2, this.#s3],
    };
  }
}

export function hashSeed(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  // splitmix32 finalizer
  let z = (hash + 0x9e3779b9) >>> 0;
  z = Math.imul(z ^ (z >>> 16), 0x21f0aaad) >>> 0;
  z = Math.imul(z ^ (z >>> 15), 0x735a2d97) >>> 0;
  return (z ^ (z >>> 15)) >>> 0;
}

export function deriveSeed(...parts: Array<string | number>): number {
  return hashSeed(parts.map(String).join('|')) >>> 0;
}

/** PRNG estadístico independiente del motor, para pruebas de propiedad. */
export function randomIntFactory(seed: number): (min: number, max: number) => number {
  const rng = new Rng(seed, 'property');
  return (min: number, max: number) => rng.nextInt(min, max);
}
