/**
 * Cliente de movimiento: no es autoridad.
 *
 * El cliente solo acumula **intenciones** y muestra el estado que el servidor
 * confirmó. No interpola la posición persistida, no decide colisiones ni
 * velocidad y no adelanta la versión. Si una petición falla, la posición
 * mostrada sigue siendo la última confirmada.
 *
 * La secuencia y la versión salen del estado confirmado; la clave de
 * idempotencia se genera una vez por intención y se reutiliza al reintentar.
 */

export type MovementDirection = 'north' | 'south' | 'east' | 'west';

export interface AuthoritativeState {
  readonly worldId: string;
  readonly playerId: string;
  readonly x: number;
  readonly y: number;
  readonly facing: MovementDirection;
  readonly version: number;
  readonly sequence: number;
  readonly updatedAtMs: number;
}

export type MoveApiResult =
  | { readonly kind: 'ok'; readonly state: AuthoritativeState; readonly replayed: boolean }
  | {
      readonly kind: 'conflict';
      readonly reason: 'version' | 'sequence';
      readonly state: AuthoritativeState;
    }
  | { readonly kind: 'idempotency_conflict' }
  | { readonly kind: 'invalid'; readonly reason: string }
  | { readonly kind: 'unauthenticated' }
  | { readonly kind: 'forbidden' }
  | { readonly kind: 'transport'; readonly message: string };

export interface MovementApi {
  getState(): Promise<AuthoritativeState | MoveApiResult>;
  move(input: {
    readonly direction: MovementDirection;
    readonly sequence: number;
    readonly expectedVersion: number;
    readonly idempotencyKey: string;
    readonly signal: AbortSignal;
  }): Promise<MoveApiResult>;
}

export interface Intent {
  readonly direction: MovementDirection;
  readonly sequence: number;
  readonly idempotencyKey: string;
}

export interface MovementClientOptions {
  readonly api: MovementApi;
  /** Genera claves de idempotencia; inyectable para pruebas deterministas. */
  readonly keyFactory?: (sequence: number) => string;
  readonly onState?: (state: AuthoritativeState) => void;
  readonly onConflict?: (reason: 'version' | 'sequence', state: AuthoritativeState) => void;
  readonly onRejected?: (reason: string) => void;
  readonly onTransportError?: (message: string) => void;
  /** Máximo de intenciones pendientes; se descarta la más antigua. */
  readonly maxQueue?: number;
}

export class AuthoritativeMovementClient {
  readonly #api: MovementApi;
  readonly #keyFactory: (sequence: number) => string;
  readonly #onState?: (state: AuthoritativeState) => void;
  readonly #onConflict?: (reason: 'version' | 'sequence', state: AuthoritativeState) => void;
  readonly #onRejected?: (reason: string) => void;
  readonly #onTransportError?: (message: string) => void;
  readonly #maxQueue: number;

  #state: AuthoritativeState | null = null;
  #queue: Intent[] = [];
  #running: Promise<void> | null = null;
  #controller: AbortController | null = null;
  #disposed = false;
  #counter = 0;

  constructor(options: MovementClientOptions) {
    this.#api = options.api;
    this.#keyFactory =
      options.keyFactory ?? ((sequence) => `intent-${sequence}-${++this.#counter}`);
    this.#onState = options.onState;
    this.#onConflict = options.onConflict;
    this.#onRejected = options.onRejected;
    this.#onTransportError = options.onTransportError;
    this.#maxQueue = options.maxQueue ?? 4;
  }

  get state(): AuthoritativeState | null {
    return this.#state;
  }

  /** Descarga el estado confirmado (aparición o recuperación tras reconectar). */
  async sync(): Promise<AuthoritativeState | null> {
    if (this.#disposed) {
      return null;
    }
    const result = await this.#api.getState();
    if (this.#disposed) {
      return null;
    }
    if (isState(result)) {
      this.#accept(result);
      return result;
    }
    if (result.kind === 'transport') {
      this.#onTransportError?.(result.message);
    }
    return null;
  }

  /**
   * Encola una intención. Devuelve una promesa que se resuelve cuando se ha
   * procesado (o descartado) esa intención.
   */
  intend(direction: MovementDirection): Promise<void> {
    if (this.#disposed || this.#state === null) {
      return Promise.resolve();
    }
    const sequence = this.#state.sequence + 1;
    this.#queue.push({
      direction,
      sequence,
      idempotencyKey: this.#keyFactory(sequence),
    });
    if (this.#queue.length > this.#maxQueue) {
      this.#queue.splice(0, this.#queue.length - this.#maxQueue);
    }
    return this.#pump();
  }

  /** Cancela peticiones, vacía la cola y deja de notificar. */
  dispose(): void {
    this.#disposed = true;
    this.#queue = [];
    this.#controller?.abort();
    this.#controller = null;
  }

  #pump(): Promise<void> {
    if (this.#running !== null) {
      return this.#running;
    }
    const run = async (): Promise<void> => {
      try {
        while (!this.#disposed && this.#queue.length > 0) {
          const intent = this.#queue.shift();
          if (intent === undefined || this.#state === null) {
            continue;
          }
          if (intent.sequence !== this.#state.sequence + 1) {
            // Una intención obsoleta (p. ej. tras reconciliar) no se envía.
            continue;
          }
          const controller = new AbortController();
          this.#controller = controller;
          const result = await this.#api.move({
            direction: intent.direction,
            sequence: intent.sequence,
            expectedVersion: this.#state.version,
            idempotencyKey: intent.idempotencyKey,
            signal: controller.signal,
          });
          this.#controller = null;
          if (this.#disposed) {
            return;
          }
          await this.#handle(result);
        }
      } finally {
        this.#running = null;
      }
    };
    this.#running = run();
    return this.#running;
  }

  async #handle(result: MoveApiResult): Promise<void> {
    switch (result.kind) {
      case 'ok':
        this.#accept(result.state);
        return;
      case 'conflict':
        this.#onConflict?.(result.reason, result.state);
        this.#accept(result.state);
        // Se descartan las intenciones que el servidor ya superó.
        this.#queue = this.#queue.filter((intent) => intent.sequence > result.state.sequence);
        await this.sync();
        return;
      case 'invalid':
        this.#onRejected?.(result.reason);
        return;
      case 'unauthenticated':
        this.#onRejected?.('unauthenticated');
        return;
      case 'forbidden':
        this.#onRejected?.('forbidden');
        return;
      case 'idempotency_conflict':
        this.#onRejected?.('idempotency_conflict');
        return;
      case 'transport':
        this.#onTransportError?.(result.message);
        return;
    }
  }

  #accept(state: AuthoritativeState): void {
    this.#state = state;
    this.#onState?.(state);
  }
}

function isState(value: AuthoritativeState | MoveApiResult): value is AuthoritativeState {
  return (
    typeof value === 'object' &&
    value !== null &&
    'playerId' in value &&
    typeof (value as AuthoritativeState).playerId === 'string' &&
    typeof (value as AuthoritativeState).version === 'number'
  );
}
