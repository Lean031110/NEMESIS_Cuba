/**
 * Cliente de movimiento: no es autoridad.
 *
 * El cliente solo acumula **intenciones** y muestra el estado que el servidor
 * confirmó. No interpola la posición persistida, no decide colisiones ni
 * velocidad y no adelanta la versión. Si una petición falla, la posición
 * mostrada sigue siendo la última confirmada.
 *
 * Cola:
 * - La cola guarda solo la dirección y la clave de idempotencia de cada
 *   intención. La **secuencia** y la **versión esperada** se derivan al
 *   procesar el comando, desde el último estado confirmado, nunca al encolarlo.
 *   Así cinco pulsaciones rápidas no comparten la misma versión ni repiten
 *   secuencia.
 * - La clave se genera al crear la intención y se conserva en los reintentos:
 *   un timeout después de que el servidor confirmó el movimiento se resuelve
 *   con la respuesta guardada, sin mover dos veces.
 * - Un conflicto reconcilia el estado con el servidor y vuelve a intentar la
 *   misma intención con la versión nueva (número acotado); no se descarta una
 *   intención válida en silencio.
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

/** Intención pendiente: dirección y clave estable; sin secuencia todavía. */
export interface PendingIntent {
  readonly direction: MovementDirection;
  readonly idempotencyKey: string;
  readonly conflictRetries: number;
}

interface Command extends PendingIntent {
  readonly sequence: number;
  readonly expectedVersion: number;
  attempt: number;
}

export interface MovementClientOptions {
  readonly api: MovementApi;
  /** Genera la clave de idempotencia de cada intención. */
  readonly keyFactory?: (ordinal: number) => string;
  readonly onState?: (state: AuthoritativeState) => void;
  readonly onConflict?: (reason: 'version' | 'sequence', state: AuthoritativeState) => void;
  readonly onRejected?: (reason: string) => void;
  readonly onTransportError?: (message: string) => void;
  /** Máximo de intenciones pendientes. Al llenarse se rechaza la nueva. */
  readonly maxQueue?: number;
  /** Reintentos de transporte de un mismo comando con la misma clave. */
  readonly retryLimit?: number;
  readonly retryDelayMs?: number;
  /** Reintentos de una intención tras reconciliar un conflicto. */
  readonly maxConflictRetries?: number;
}

/**
 * Estado autoritativo más nuevo. La versión manda; la secuencia desempata
 * dentro de la misma versión. Una respuesta con versión o secuencia anterior
 * es una repetición fuera de orden y no debe reemplazar la posición mostrada.
 */
export function isNewerState(next: AuthoritativeState, previous: AuthoritativeState): boolean {
  if (next.version !== previous.version) {
    return next.version > previous.version;
  }
  return next.sequence > previous.sequence;
}

function delay(ms: number): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class AuthoritativeMovementClient {
  readonly #api: MovementApi;
  readonly #keyFactory: (ordinal: number) => string;
  readonly #onState?: (state: AuthoritativeState) => void;
  readonly #onConflict?: (reason: 'version' | 'sequence', state: AuthoritativeState) => void;
  readonly #onRejected?: (reason: string) => void;
  readonly #onTransportError?: (message: string) => void;
  readonly #maxQueue: number;
  readonly #retryLimit: number;
  readonly #retryDelayMs: number;
  readonly #maxConflictRetries: number;

  #state: AuthoritativeState | null = null;
  #queue: PendingIntent[] = [];
  #command: Command | null = null;
  #running: Promise<void> | null = null;
  #controller: AbortController | null = null;
  #disposed = false;
  #ordinal = 0;

  constructor(options: MovementClientOptions) {
    this.#api = options.api;
    this.#keyFactory =
      options.keyFactory ??
      ((ordinal) => {
        const random =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : Math.random().toString(36).slice(2);
        return `intent-${ordinal}-${random}`;
      });
    this.#onState = options.onState;
    this.#onConflict = options.onConflict;
    this.#onRejected = options.onRejected;
    this.#onTransportError = options.onTransportError;
    this.#maxQueue = options.maxQueue ?? 32;
    this.#retryLimit = options.retryLimit ?? 3;
    this.#retryDelayMs = options.retryDelayMs ?? 60;
    this.#maxConflictRetries = options.maxConflictRetries ?? 3;
  }

  get state(): AuthoritativeState | null {
    return this.#state;
  }

  /** Intenciones en cola más el comando en curso. */
  get pending(): number {
    return this.#queue.length + (this.#command === null ? 0 : 1);
  }

  /** Descarga el estado confirmado (aparición o recuperación tras reconectar). */
  async sync(): Promise<AuthoritativeState | null> {
    if (this.#disposed) {
      return null;
    }
    return this.#syncQuiet();
  }

  /**
   * Encola una intención. Devuelve una promesa que se resuelve cuando se ha
   * procesado (o rechazado explícitamente) esa intención.
   */
  intend(direction: MovementDirection): Promise<void> {
    if (this.#disposed) {
      return Promise.resolve();
    }
    if (this.#state === null) {
      // Sin posición confirmada no hay versión con la que construir el comando.
      this.#onRejected?.('not_synchronized');
      return Promise.resolve();
    }
    if (this.pending >= this.#maxQueue) {
      this.#onRejected?.('queue_full');
      return Promise.resolve();
    }
    this.#ordinal += 1;
    this.#queue.push({
      direction,
      idempotencyKey: this.#keyFactory(this.#ordinal),
      conflictRetries: 0,
    });
    return this.#pump();
  }

  /** Cancela peticiones, vacía la cola y deja de notificar. */
  dispose(): void {
    this.#disposed = true;
    this.#queue = [];
    this.#command = null;
    this.#controller?.abort();
    this.#controller = null;
  }

  #pump(): Promise<void> {
    if (this.#running !== null) {
      return this.#running;
    }
    const run = async (): Promise<void> => {
      try {
        while (!this.#disposed) {
          if (this.#command === null) {
            const next = this.#queue.shift();
            if (next === undefined) {
              break;
            }
            if (this.#state === null) {
              this.#onRejected?.('not_synchronized');
              continue;
            }
            this.#command = {
              direction: next.direction,
              idempotencyKey: next.idempotencyKey,
              conflictRetries: next.conflictRetries,
              // Secuencia y versión se determinan al procesar, no al encolar.
              sequence: this.#state.sequence + 1,
              expectedVersion: this.#state.version,
              attempt: 0,
            };
          }
          const command = this.#command;
          const controller = new AbortController();
          this.#controller = controller;
          let result: MoveApiResult;
          try {
            result = await this.#api.move({
              direction: command.direction,
              sequence: command.sequence,
              expectedVersion: command.expectedVersion,
              idempotencyKey: command.idempotencyKey,
              signal: controller.signal,
            });
          } catch (error) {
            result = { kind: 'transport', message: String(error) };
          } finally {
            this.#controller = null;
          }
          if (this.#disposed) {
            return;
          }
          const stop = await this.#apply(result, command);
          if (stop) {
            break;
          }
        }
      } finally {
        this.#running = null;
      }
    };
    this.#running = run();
    return this.#running;
  }

  /** Devuelve `true` si hay que detener la cola conservando el comando. */
  async #apply(result: MoveApiResult, command: Command): Promise<boolean> {
    switch (result.kind) {
      case 'ok':
        this.#command = null;
        this.#accept(result.state);
        return false;
      case 'conflict': {
        const intent = this.#intentOf(command);
        this.#command = null;
        // Primero se acepta el estado del servidor y solo después se notifica:
        // si la respuesta era más antigua que la posición confirmada, la
        // reconciliación recibe la posición vigente, nunca la obsoleta.
        const authoritative = this.#accept(result.state);
        this.#onConflict?.(result.reason, authoritative);
        if (intent.conflictRetries < this.#maxConflictRetries) {
          // La misma intención, con la clave intacta, vuelve al frente; al
          // procesarse tomará la secuencia y la versión reconciliadas.
          this.#queue.unshift({
            ...intent,
            conflictRetries: intent.conflictRetries + 1,
          });
        } else {
          this.#onRejected?.('conflict_unresolved');
        }
        await this.#syncQuiet();
        return false;
      }
      case 'invalid':
        this.#command = null;
        this.#onRejected?.(result.reason);
        return false;
      case 'unauthenticated':
        this.#command = null;
        this.#queue = [];
        this.#onRejected?.('unauthenticated');
        return false;
      case 'forbidden':
        this.#command = null;
        this.#queue = [];
        this.#onRejected?.('forbidden');
        return false;
      case 'idempotency_conflict':
        // Colisión de clave: la intención no se puede aplicar, pero el resto de
        // la cola sigue siendo válida.
        this.#command = null;
        this.#onRejected?.('idempotency_conflict');
        return false;
      case 'transport':
        this.#onTransportError?.(result.message);
        command.attempt += 1;
        if (command.attempt <= this.#retryLimit) {
          // Mismo comando, misma clave y misma secuencia: si el servidor ya lo
          // había confirmado, la repetición devuelve la respuesta guardada.
          await delay(this.#retryDelayMs);
          return false;
        }
        {
          const synced = await this.#syncQuiet();
          if (synced !== null && synced.sequence >= command.sequence) {
            this.#command = null;
            return false;
          }
        }
        // El servidor no confirmó: se conserva el comando, con su clave, para
        // reintentarlo cuando llegue la próxima intención o un `sync`.
        command.attempt = 0;
        return true;
    }
  }

  #intentOf(command: Command): PendingIntent {
    return {
      direction: command.direction,
      idempotencyKey: command.idempotencyKey,
      conflictRetries: command.conflictRetries,
    };
  }

  async #syncQuiet(): Promise<AuthoritativeState | null> {
    const result = await this.#api.getState();
    if (this.#disposed) {
      return null;
    }
    if (isState(result)) {
      this.#accept(result);
      // Devuelve la posición confirmada vigente: si la respuesta era antigua,
      // `#accept` la descartó y el llamador no debe tratarla como actual.
      return this.#state;
    }
    if (result.kind === 'transport') {
      this.#onTransportError?.(result.message);
    }
    return null;
  }

  /**
   * Guarda el estado si es más nuevo que el confirmado y devuelve siempre la
   * posición vigente, para que quien notifique a la UI no use una antigua.
   */
  #accept(state: AuthoritativeState): AuthoritativeState {
    const current = this.#state;
    if (current !== null && !isNewerState(state, current)) {
      // Respuesta antigua o repetida: no reemplaza una posición confirmada
      // más nueva y no notifica al consumidor otra vez.
      return current;
    }
    this.#state = state;
    this.#onState?.(state);
    return state;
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
