/**
 * Generador pseudoaleatorio determinista.
 *
 * La identidad de una ciudad depende de su semilla: regenerarla con la misma
 * configuración produce exactamente el mismo paquete y el mismo hash. No se usa
 * `Math.random()` en ningún punto del generador geográfico.
 */

export interface DeterministicRng {
  /** Uniforme en [0, 1). */
  next(): number;
  /** Entero uniforme en [min, max] (ambos incluidos). */
  int(min: number, max: number): number;
  /** Elemento uniforme de una lista no vacía. */
  pick<T>(items: readonly T[]): T;
  /** Copia barajada (Fisher-Yates determinista). */
  shuffle<T>(items: readonly T[]): T[];
  /** Verdadero con probabilidad `probability`. */
  chance(probability: number): boolean;
  /** Deriva un subgenerador independiente y estable para una etiqueta. */
  fork(label: string): DeterministicRng;
  /** Estado actual de 32 bits, útil para diagnósticos. */
  state(): number;
}

function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** Mezcla una semilla entera o textual a un estado de 32 bits. */
export function seedState(seed: number | string): number {
  if (typeof seed === 'number') {
    let value = seed >>> 0;
    value = Math.imul(value ^ (value >>> 16), 0x7feb352d) >>> 0;
    value = Math.imul(value ^ (value >>> 15), 0x846ca68b) >>> 0;
    return (value ^ (value >>> 16)) >>> 0;
  }
  return fnv1a(seed);
}

class XorShiftRng implements DeterministicRng {
  private value: number;

  constructor(state: number) {
    this.value = state === 0 ? 0x9e3779b9 : state >>> 0;
  }

  next(): number {
    let x = this.value;
    x ^= (x << 13) >>> 0;
    x ^= x >>> 17;
    x ^= (x << 5) >>> 0;
    this.value = x >>> 0;
    return this.value / 0x100000000;
  }

  int(min: number, max: number): number {
    if (!Number.isFinite(min) || !Number.isFinite(max) || max < min) {
      throw new RangeError(`rng.int: rango inválido [${min}, ${max}]`);
    }
    const low = Math.ceil(min);
    const high = Math.floor(max);
    if (high < low) return low;
    return low + Math.floor(this.next() * (high - low + 1));
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new RangeError('rng.pick: lista vacía');
    return items[this.int(0, items.length - 1)]!;
  }

  shuffle<T>(items: readonly T[]): T[] {
    const copy = [...items];
    for (let index = copy.length - 1; index > 0; index -= 1) {
      const other = this.int(0, index);
      const current = copy[index]!;
      copy[index] = copy[other]!;
      copy[other] = current;
    }
    return copy;
  }

  chance(probability: number): boolean {
    return this.next() < probability;
  }

  fork(label: string): DeterministicRng {
    return new XorShiftRng((this.value ^ fnv1a(label)) >>> 0);
  }

  state(): number {
    return this.value;
  }
}

export function createRng(seed: number | string): DeterministicRng {
  return new XorShiftRng(seedState(seed));
}

/**
 * Semilla estable de un municipio. El código administrativo es la identidad
 * principal; el nombre no participa para que un cambio de grafía no mueva la
 * ciudad.
 */
export function municipalitySeed(administrativeCode: string, contentVersion: string): number {
  return seedState(`nemesis-cuba|municipality|${administrativeCode}|${contentVersion}`);
}
