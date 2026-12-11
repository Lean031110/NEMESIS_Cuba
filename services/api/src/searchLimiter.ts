/**
 * Ventana deslizante por identidad para una sola instancia.
 *
 * - Cada identidad guarda como máximo `limit` marcas de tiempo.
 * - Las ventanas vencidas se eliminan en cada consumo.
 * - Si el mapa está lleno de identidades activas, una identidad nueva se
 *   rechaza en lugar de expulsar a una activa: expulsar permitiría saltarse el
 *   límite y haría impredecible la cuota.
 */
export interface SearchWindowLimiterOptions {
  readonly limit?: number;
  readonly windowMs?: number;
  readonly maxKeys?: number;
  readonly now?: () => number;
}

export class SearchWindowLimiter {
  readonly #limit: number;
  readonly #windowMs: number;
  readonly #maxKeys: number;
  readonly #now: () => number;
  readonly #windows = new Map<string, number[]>();

  constructor(options: SearchWindowLimiterOptions = {}) {
    this.#limit = options.limit ?? 30;
    this.#windowMs = options.windowMs ?? 60_000;
    this.#maxKeys = options.maxKeys ?? 5_000;
    this.#now = options.now ?? (() => Date.now());
  }

  get size(): number {
    return this.#windows.size;
  }

  consume(key: string): boolean {
    const at = this.#now();
    const existing = this.#windows.get(key);
    if (existing !== undefined) {
      const recent = existing.filter((stamp) => at - stamp < this.#windowMs);
      if (recent.length >= this.#limit) {
        this.#windows.set(key, recent);
        return false;
      }
      recent.push(at);
      this.#windows.set(key, recent);
      return true;
    }
    this.#prune(at);
    if (this.#windows.size >= this.#maxKeys) return false;
    this.#windows.set(key, [at]);
    return true;
  }

  #prune(at: number): void {
    for (const [key, stamps] of this.#windows) {
      if (stamps.every((stamp) => at - stamp >= this.#windowMs)) {
        this.#windows.delete(key);
      }
    }
  }
}
