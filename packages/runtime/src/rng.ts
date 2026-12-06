/**
 * RNG determinista por streams (doc 57 Fase 1).
 *
 * - xoshiro128** sobre estado uint32: rápido, reproducible y sin dependencias.
 * - Cada subsistema usa un stream con nombre; añadir un stream no altera la
 *   secuencia de los demás (clave para no romper el replay al crecer el juego).
 * - El estado es serializable y forma parte del checkpoint.
 * - No se usa `Math.random()` en ningún motor.
 */
import { sha256Hex } from './hash.js';

export type RngState = readonly [number, number, number, number];

export interface RngSnapshot {
  readonly seed: string;
  readonly stream: string;
  readonly state: RngState;
  readonly draws: number;
}

export class RngError extends Error {
  override readonly name: string = 'RngError';
}

function rotl(value: number, bits: number): number {
  return ((value << bits) | (value >>> (32 - bits))) >>> 0;
}

function stateFromSeed(seed: string, stream: string): RngState {
  const digest = sha256Hex(`${seed}\u0000${stream}`);
  const state: [number, number, number, number] = [0, 0, 0, 0];

  for (let index = 0; index < 4; index += 1) {
    const chunk = digest.slice(index * 8, index * 8 + 8);
    state[index] = Number.parseInt(chunk, 16) >>> 0;
  }

  // xoshiro exige un estado no nulo.
  if (state.every((word) => word === 0)) {
    state[0] = 0x9e3779b9;
  }

  return state;
}

export class RngStream {
  readonly seed: string;
  readonly stream: string;

  #state: RngState;
  #draws: number;

  private constructor(seed: string, stream: string, state: RngState, draws: number) {
    this.seed = seed;
    this.stream = stream;
    this.#state = state;
    this.#draws = draws;
  }

  static create(seed: string, stream: string): RngStream {
    if (seed.length === 0) {
      throw new RngError('la semilla no puede estar vacía');
    }
    if (stream.length === 0) {
      throw new RngError('el nombre del stream no puede estar vacío');
    }
    return new RngStream(seed, stream, stateFromSeed(seed, stream), 0);
  }

  static fromSnapshot(snapshot: RngSnapshot): RngStream {
    if (snapshot.state.length !== 4 || snapshot.state.some((word) => !Number.isSafeInteger(word))) {
      throw new RngError(`estado de RNG inválido para el stream ${snapshot.stream}`);
    }
    if (!Number.isSafeInteger(snapshot.draws) || snapshot.draws < 0) {
      throw new RngError(`contador de extracciones inválido para el stream ${snapshot.stream}`);
    }
    return new RngStream(
      snapshot.seed,
      snapshot.stream,
      [...snapshot.state] as RngState,
      snapshot.draws,
    );
  }

  get draws(): number {
    return this.#draws;
  }

  snapshot(): RngSnapshot {
    return {
      seed: this.seed,
      stream: this.stream,
      state: [...this.#state] as RngState,
      draws: this.#draws,
    };
  }

  /** Entero sin signo de 32 bits. */
  nextUint32(): number {
    const [s0, s1, s2, s3] = this.#state;
    const result = Math.imul(rotl(Math.imul(s1, 5) >>> 0, 7), 9) >>> 0;
    const t = (s1 << 9) >>> 0;

    // xoshiro128** canónico: s2 ^= s0 ^ t (el término `t` forma parte del
    // algoritmo; omitirlo producía una variante no documentada).
    const nextS2 = (s2 ^ s0 ^ t) >>> 0;
    const nextS3 = (s3 ^ s1) >>> 0;
    const nextS1 = (s1 ^ nextS2) >>> 0;
    const nextS0 = (s0 ^ nextS3) >>> 0;

    this.#state = [nextS0, nextS1, nextS2, rotl(nextS3, 11)];
    this.#draws += 1;
    return result;
  }

  /** Flotante en [0, 1) con 32 bits de precisión. */
  nextFloat(): number {
    return this.nextUint32() / 4_294_967_296;
  }

  /** Entero uniforme en [min, max] (ambos inclusive), sin sesgo por módulo. */
  nextInt(min: number, max: number): number {
    if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || max < min) {
      throw new RngError(`rango inválido para nextInt: [${min}, ${max}]`);
    }

    const range = max - min + 1;
    if (range > 4_294_967_296) {
      throw new RngError('el rango de nextInt excede 2^32');
    }

    const limit = 4_294_967_296 - (4_294_967_296 % range);
    for (;;) {
      const draw = this.nextUint32();
      if (draw < limit) {
        return min + (draw % range);
      }
    }
  }

  /** Booleano con probabilidad `p` (0..1). */
  nextBool(probability = 0.5): boolean {
    if (!(probability >= 0 && probability <= 1)) {
      throw new RngError(`probabilidad fuera de [0,1]: ${probability}`);
    }
    return this.nextFloat() < probability;
  }

  /**
   * Deriva un stream hijo reproducible e independiente del consumo del padre.
   * Mismo (seed, stream, hijo) => misma secuencia, sin importar el orden.
   */
  fork(child: string): RngStream {
    if (child.length === 0) {
      throw new RngError('el nombre del stream hijo no puede estar vacío');
    }
    const derived = sha256Hex(`${this.seed}\u0000${this.stream}\u0000${child}`);
    return RngStream.create(derived, `${this.stream}/${child}`);
  }
}
