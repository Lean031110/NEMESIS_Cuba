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
 * - Todas las mutaciones (cardinal, destino y cancelación) pasan por una sola
 *   cadena serial: ninguna se solapa con otra, así que ninguna pide dos veces
 *   la misma versión. Una orden enviada antes de un destino o de una
 *   cancelación queda sustituida y no se reencola: la última intención del
 *   jugador es la que llega al servidor. Las lecturas no entran en la cadena y
 *   se omiten mientras hay una mutación.
 */

export type MovementDirection = 'north' | 'south' | 'east' | 'west';

export type DestinationRouteStatus = 'active' | 'arrived' | 'cancelled' | 'replaced';

export interface DestinationRoute {
  readonly routeId: string;
  readonly status: DestinationRouteStatus;
  readonly destination: { readonly x: number; readonly y: number };
  readonly path: readonly { readonly x: number; readonly y: number }[];
  readonly routeLength: number;
  readonly travelled: number;
  readonly remaining: number;
  readonly startedAtMs: number;
  readonly updatedAtMs: number;
  readonly arrivedAtMs: number | null;
}

export interface GeographyZone {
  readonly municipalityCode: string;
  readonly municipalityName: string;
  readonly sceneId: string;
  readonly contentHash: string | null;
  readonly sceneVersion: string;
  readonly width: number;
  readonly height: number;
  readonly spawn: { readonly x: number; readonly y: number };
  readonly pixelsPerMilliunit: number;
  readonly synthetic: boolean;
  readonly kind?: 'interior';
  readonly interiorId?: string;
  readonly interiorName?: string;
  readonly buildingId?: string;
  readonly buildingName?: string;
  readonly exit?: { readonly x: number; readonly y: number };
}

export interface AuthoritativeState {
  readonly worldId: string;
  readonly playerId: string;
  readonly x: number;
  readonly y: number;
  readonly facing: MovementDirection;
  readonly version: number;
  readonly sequence: number;
  readonly updatedAtMs: number;
  readonly route?: DestinationRoute | null;
  readonly zone?: GeographyZone;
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
  setDestination?(input: {
    readonly destination: { readonly x: number; readonly y: number };
    readonly sequence: number;
    readonly expectedVersion: number;
    readonly idempotencyKey: string;
    readonly signal: AbortSignal;
  }): Promise<MoveApiResult>;
  cancelDestination?(input: {
    readonly sequence: number;
    readonly expectedVersion: number;
    readonly idempotencyKey: string;
    readonly signal: AbortSignal;
  }): Promise<MoveApiResult>;
  travel?(input: {
    readonly destination: string;
    readonly mode: string;
    readonly sequence: number;
    readonly expectedVersion: number;
    readonly idempotencyKey: string;
    readonly signal: AbortSignal;
  }): Promise<MoveApiResult>;
  enterInterior?(input: {
    readonly buildingId: string;
    readonly sequence: number;
    readonly expectedVersion: number;
    readonly idempotencyKey: string;
    readonly signal: AbortSignal;
  }): Promise<MoveApiResult>;
  exitInterior?(input: {
    readonly sequence: number;
    readonly expectedVersion: number;
    readonly idempotencyKey: string;
    readonly signal: AbortSignal;
  }): Promise<MoveApiResult>;
}

/**
 * Estado real del trabajo exterior pendiente. Lo usan la escena y la barrera
 * de entrada a interiores para no abrir un interior con mutaciones en vuelo.
 */
export interface PendingMovementWork {
  /** Intenciones en cola más el comando cardinal en curso o retenido. */
  readonly manual: number;
  /** Hay una petición cardinal en vuelo (incluye la espera de reintento). */
  readonly commandInFlight: boolean;
  /** El comando cardinal quedó retenido tras agotar reintentos de transporte. */
  readonly commandRetained: boolean;
  /** Comando cardinal ya enviado cuyo resultado quedó desconocido. */
  readonly commandUnresolved: boolean;
  /** Hay un destino pendiente o en vuelo. */
  readonly destination: boolean;
  /** Una mutación de la cadena serial está ejecutándose. */
  readonly mutating: boolean;
  /** Hay una lectura de avance en curso. */
  readonly refreshing: boolean;
}

/** Intención pendiente: dirección y clave estable; sin secuencia todavía. */
export interface PendingIntent {
  readonly direction: MovementDirection;
  readonly idempotencyKey: string;
  readonly conflictRetries: number;
  /**
   * Época manual vigente cuando se encoló la intención. Si cambia, el jugador
   * eligió un destino o una cancelación después: esta orden es anterior y no
   * debe enviarse ni quedarse colgada en la cola.
   */
  readonly manualEpoch: number;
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
  /**
   * Rechazo de una intención de destino (fijar, sustituir o cancelar una
   * ruta). Un paso cardinal rechazado no invalida el destino elegido por el
   * jugador: se notifica solo en `onRejected`.
   */
  readonly onDestinationRejected?: (reason: string) => void;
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
 *
 * Durante una ruta, consultar la posición **no** cambia la versión: el avance
 * se deriva del reloj del servidor. Con la misma versión y secuencia, manda el
 * progreso de la ruta (`travelled`) y, si no cambia, la posición confirmada.
 * Así una respuesta vieja no hace retroceder al personaje y una posición igual
 * no genera avisos repetidos.
 *
 * Una ruta terminada (`arrived`, `cancelled`, `replaced`) no puede volver a
 * `active` con la misma versión: sería una lectura calculada antes del cierre y
 * entregada después, y dejaría el HUD «caminando» sobre una ruta ya cerrada.
 */
export type ConfirmedPosition = Pick<
  AuthoritativeState,
  'x' | 'y' | 'version' | 'sequence' | 'updatedAtMs' | 'zone'
> & {
  readonly route?: Pick<DestinationRoute, 'status' | 'travelled'> | null;
};

export function isNewerState(next: ConfirmedPosition, previous: ConfirmedPosition): boolean {
  if (next.version !== previous.version) {
    return next.version > previous.version;
  }
  if (next.sequence !== previous.sequence) {
    return next.sequence > previous.sequence;
  }
  const previousFinished =
    previous.route !== undefined && previous.route !== null && previous.route.status !== 'active';
  const nextFinished =
    next.route !== undefined && next.route !== null && next.route.status !== 'active';
  if (previousFinished && !nextFinished) {
    return false;
  }
  const nextTravelled = next.route?.travelled ?? -1;
  const previousTravelled = previous.route?.travelled ?? -1;
  if (nextTravelled !== previousTravelled) {
    return nextTravelled > previousTravelled;
  }
  const moved = next.x !== previous.x || next.y !== previous.y;
  return moved && next.updatedAtMs > previous.updatedAtMs;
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
  readonly #onDestinationRejected?: (reason: string) => void;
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
  #destinationRequest: { x: number; y: number; key: string; ordinal: number } | null = null;
  #destinationRunning: Promise<void> | null = null;
  /**
   * Identidad de la escritura de destino ya enviada cuya respuesta sigue
   * pendiente (en vuelo). La barrera de entrada la conserva antes de invalidar
   * la intención: aunque la respuesta se pierda, el servidor pudo aplicar la
   * transacción y su clave, secuencia y versión deben resolverse antes de entrar.
   */
  #destinationInFlight: {
    x: number;
    y: number;
    key: string;
    sequence: number;
    expectedVersion: number;
  } | null = null;
  /**
   * Destinos ya enviados cuyo resultado quedó desconocido (fallo de
   * transporte, cancelación o sustitución de la intención): la escritura pudo
   * confirmarse tarde en el servidor. Se conserva la identidad de cada uno
   * (clave, secuencia y versión) y la barrera de entrada los reenvía todos con
   * su misma clave antes de confirmar que no hay ruta. Ninguno se descarta sin
   * resolverlo.
   */
  #unresolvedDestinations: Array<{
    x: number;
    y: number;
    key: string;
    sequence: number;
    expectedVersion: number;
  }> = [];
  /**
   * Órdenes cardinales ya enviadas cuyo resultado quedó desconocido: la
   * petición pudo confirmarse tarde en el servidor aunque el cliente sufriera
   * timeout o su época fuera invalidada. Se conserva la identidad de cada una
   * (dirección, clave, secuencia y versión) para resolverlas con el servidor
   * antes de entrar en un interior; ninguna se descarta en silencio.
   */
  #unresolvedCommands: Array<{
    direction: MovementDirection;
    idempotencyKey: string;
    sequence: number;
    expectedVersion: number;
  }> = [];
  #destinationCounter = 0;
  /** GET de avance en curso; las mutaciones esperan para no chocar con su versión. */
  #refreshPromise: Promise<AuthoritativeState | null> | null = null;
  /**
   * Cadena única de mutaciones. Un movimiento cardinal, un destino y una
   * cancelación nunca se solapan: cada tarea empieza cuando la anterior
   * terminó, en el orden en que el jugador las pidió. Toda petición toma su
   * versión después de aceptar el resultado de la anterior, así que dos
   * mutaciones no compiten por la misma versión.
   */
  #mutationChain: Promise<void> = Promise.resolve();
  /** Mutaciones ejecutándose (o esperando a una lectura) en este instante. */
  #mutating = 0;
  /**
   * Época de intención manual. Cada destino o cancelación la incrementa: un
   * comando cardinal enviado con una época anterior queda sustituido y no se
   * reencola después de la intención más reciente.
   */
  #manualEpoch = 0;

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
    this.#onDestinationRejected = options.onDestinationRejected;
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

  /**
   * `true` si hay un paso manual procesándose ahora mismo (cola con trabajo o
   * petición cardinal en vuelo). Un comando retenido tras un fallo de
   * transporte no cuenta: no está procesándose y una tecla puede reanudarlo.
   */
  get processing(): boolean {
    return this.#queue.length > 0 || (this.#command !== null && this.#running !== null);
  }

  /** Estado real de las operaciones exteriores pendientes. */
  get pendingWork(): PendingMovementWork {
    return {
      manual: this.pending,
      commandInFlight: this.#command !== null && this.#running !== null,
      commandRetained: this.#command !== null && this.#running === null,
      commandUnresolved: this.#unresolvedCommands.length > 0,
      destination:
        this.#destinationRequest !== null ||
        this.#destinationRunning !== null ||
        this.#unresolvedDestinations.length > 0,
      mutating: this.#mutating > 0,
      refreshing: this.#refreshPromise !== null,
    };
  }

  /** `true` si queda cualquier mutación o lectura exterior por resolver. */
  get hasPendingWork(): boolean {
    return (
      this.pending > 0 ||
      this.#destinationRequest !== null ||
      this.#destinationRunning !== null ||
      this.#unresolvedDestinations.length > 0 ||
      this.#unresolvedCommands.length > 0 ||
      this.#mutating > 0 ||
      this.#refreshPromise !== null
    );
  }

  /** Descarga el estado confirmado (aparición o recuperación tras reconectar). */
  async sync(): Promise<AuthoritativeState | null> {
    if (this.#disposed) {
      return null;
    }
    return this.#syncQuiet();
  }

  /**
   * Reanuda un comando cardinal retenido tras un fallo de transporte. Usa la
   * misma intención, clave y secuencia: no encola pasos nuevos ni duplica el
   * movimiento si el servidor ya lo había aplicado. Sin comando retenido no
   * hace nada.
   */
  resume(): Promise<void> {
    if (this.#disposed) return Promise.resolve();
    if (this.#command === null || this.#running !== null) return Promise.resolve();
    if (this.#command.manualEpoch !== this.#manualEpoch) {
      // Ya se envió al menos una vez: si su resultado es desconocido no se
      // descarta sin resolverlo.
      this.#retainUnresolvedCommand(this.#command);
      this.#command = null;
      return Promise.resolve();
    }
    return this.#serialize(() => this.#pump());
  }

  /**
   * Barrera serializada de entrada a un interior. Espera al paso cardinal en
   * vuelo, a los destinos y cancelaciones anteriores y a la lectura en curso;
   * descarta las intenciones y destinos que aún no se enviaron; confirma con
   * el servidor que no queda una ruta activa y solo entonces devuelve `true`.
   * Ninguna ruta puede activarse después de entrar por trabajo anterior.
   */
  settleForInteriorEntry(): Promise<boolean> {
    if (this.#disposed || this.#state === null) return Promise.resolve(false);
    this.#queue = [];
    // Una escritura de destino ya enviada no se descarta al invalidar la
    // intención: aunque su respuesta se pierda, el servidor pudo confirmarla.
    // Se conserva su identidad para resolverla con la misma clave, secuencia y
    // versión antes de aceptar la entrada. Solo las intenciones que todavía no
    // salieron pueden descartarse.
    if (this.#destinationInFlight !== null) {
      this.#retainUnresolvedDestination(this.#destinationInFlight);
    }
    this.#destinationRequest = null;
    this.#destinationCounter += 1;
    this.#manualEpoch += 1;
    const keyForRetry = (): string => {
      this.#ordinal += 1;
      return this.#keyFactory(this.#ordinal);
    };
    const run = async (): Promise<boolean> => {
      for (let round = 0; round < 4 && !this.#disposed; round += 1) {
        // Lo que haya llegado mientras se esperaba también se descarta: la
        // entrada ya está en curso y ninguna ruta debe activarse después.
        this.#queue = [];
        if (this.#destinationRequest !== null) {
          this.#destinationRequest = null;
          this.#destinationCounter += 1;
          this.#manualEpoch += 1;
        }
        // Al ejecutarse esta tarea ya no hay petición cardinal en vuelo. Un
        // comando que siga aquí ya se envió: si su resultado es desconocido se
        // conserva su identidad para resolverlo antes de entrar. Las
        // intenciones de la cola nunca se enviaron y se descartan.
        if (this.#command !== null) {
          this.#retainUnresolvedCommand(this.#command);
          this.#command = null;
        }
        // Cada orden cardinal ya enviada cuyo resultado quedó desconocido se
        // reenvía con la misma dirección, clave, secuencia y versión: el
        // servidor reproduce la escritura si ya se aplicó, o la aplica una
        // sola vez. Se resuelven todas, no solo la última. Si algún reenvío no
        // confirma el resultado, la entrada se rechaza para no mover la
        // posición exterior después de entrar.
        for (
          let unresolvedCommand = this.#unresolvedCommands[0];
          unresolvedCommand !== undefined;
          unresolvedCommand = this.#unresolvedCommands[0]
        ) {
          const resolved = await this.#callDestination(() =>
            this.#api.move({
              direction: unresolvedCommand.direction,
              sequence: unresolvedCommand.sequence,
              expectedVersion: unresolvedCommand.expectedVersion,
              idempotencyKey: unresolvedCommand.idempotencyKey,
              signal: new AbortController().signal,
            }),
          );
          if (this.#disposed) return false;
          if (resolved.kind === 'ok') {
            this.#resolveUnresolvedCommand(unresolvedCommand.idempotencyKey);
            this.#accept(resolved.state);
          } else if (resolved.kind === 'conflict') {
            // El servidor no aplicó este paso: su estado es el autoritativo.
            this.#resolveUnresolvedCommand(unresolvedCommand.idempotencyKey);
            this.#accept(resolved.state);
            await this.#syncQuiet();
          } else if (resolved.kind === 'transport') {
            this.#onTransportError?.(resolved.message);
            return false;
          } else {
            this.#onRejected?.(resolved.kind === 'invalid' ? resolved.reason : resolved.kind);
            return false;
          }
        }
        // Las escrituras de destino ya enviadas cuyo resultado quedó
        // desconocido se reenvían todas, cada una con su misma clave: el
        // servidor devuelve el resultado guardado si la escritura original se
        // confirmó, o la aplica una sola vez. Si alguna no se puede confirmar,
        // no se puede garantizar que no haya ruta y la entrada se rechaza.
        for (
          let unresolved = this.#unresolvedDestinations[0];
          unresolved !== undefined;
          unresolved = this.#unresolvedDestinations[0]
        ) {
          const resolved = await this.#callDestination(() =>
            this.#api.setDestination
              ? this.#api.setDestination({
                  destination: { x: unresolved.x, y: unresolved.y },
                  sequence: unresolved.sequence,
                  expectedVersion: unresolved.expectedVersion,
                  idempotencyKey: unresolved.key,
                  signal: new AbortController().signal,
                })
              : Promise.resolve({ kind: 'invalid' as const, reason: 'unavailable' }),
          );
          if (this.#disposed) return false;
          if (resolved.kind === 'ok') {
            this.#resolveUnresolvedDestination(unresolved.key);
            this.#accept(resolved.state);
          } else if (resolved.kind === 'conflict') {
            this.#resolveUnresolvedDestination(unresolved.key);
            this.#accept(resolved.state);
            await this.#syncQuiet();
          } else if (resolved.kind === 'transport') {
            this.#onTransportError?.(resolved.message);
            return false;
          } else {
            this.#onRejected?.(resolved.kind === 'invalid' ? resolved.reason : resolved.kind);
            return false;
          }
        }
        const state = this.#state;
        if (state === null) return false;
        if (state.route?.status === 'active') {
          let cancelled = false;
          for (let attempt = 0; attempt < 4 && !cancelled && !this.#disposed; attempt += 1) {
            const current = this.#state;
            if (current === null) break;
            if (current.route?.status !== 'active') {
              cancelled = true;
              break;
            }
            const result = await this.#callDestination(() =>
              this.#api.cancelDestination
                ? this.#api.cancelDestination({
                    sequence: current.sequence + 1,
                    expectedVersion: current.version,
                    idempotencyKey: keyForRetry(),
                    signal: new AbortController().signal,
                  })
                : Promise.resolve({ kind: 'invalid' as const, reason: 'unavailable' }),
            );
            if (this.#disposed) return false;
            if (result.kind === 'ok') {
              this.#accept(result.state);
              cancelled = true;
            } else if (result.kind === 'conflict') {
              this.#accept(result.state);
              await this.#syncQuiet();
            } else if (result.kind === 'transport') {
              this.#onTransportError?.(result.message);
              await this.#syncQuiet();
            } else {
              this.#onRejected?.(result.kind === 'invalid' ? result.reason : result.kind);
              return false;
            }
          }
          if (!cancelled) return false;
        }
        // Confirmación independiente del servidor: no basta el estado local.
        const confirmed = await this.#syncQuiet();
        if (confirmed === null) return false;
        if (confirmed.route?.status === 'active') continue;
        if (
          this.#queue.length === 0 &&
          this.#command === null &&
          this.#unresolvedCommands.length === 0 &&
          this.#destinationRequest === null &&
          this.#destinationRunning === null &&
          this.#unresolvedDestinations.length === 0
        ) {
          return true;
        }
      }
      return false;
    };
    return this.#serialize(run);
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
      manualEpoch: this.#manualEpoch,
    });
    // El control manual descarta una intención de destino pendiente; la
    // cadena espera a la petición en curso, así que tampoco compite con ella
    // por la misma versión.
    this.#destinationRequest = null;
    this.#destinationCounter += 1;
    return this.#serialize(() => this.#pump());
  }

  /**
   * Envía una intención de destino al servidor. Sustituye cualquier destino
   * anterior: si llegan dos toques seguidos, solo se envía el más reciente.
   * El servidor calcula la ruta, la persiste y controla el avance.
   */
  travelTo(destination: { x: number; y: number }): Promise<void> {
    if (this.#disposed) return Promise.resolve();
    if (this.#state === null) {
      this.#onRejected?.('not_synchronized');
      this.#onDestinationRejected?.('not_synchronized');
      return Promise.resolve();
    }
    this.#destinationCounter += 1;
    const ordinal = this.#destinationCounter;
    this.#ordinal += 1;
    this.#manualEpoch += 1;
    this.#destinationRequest = {
      x: Math.round(destination.x),
      y: Math.round(destination.y),
      key: this.#keyFactory(this.#ordinal),
      ordinal,
    };
    // El destino reemplaza cualquier intención cardinal pendiente.
    this.#queue = [];
    // La cadena espera a la orden cardinal en vuelo, al destino anterior y a
    // la lectura en curso: el destino se calcula sobre la versión que dejó la
    // última confirmación y no sobre una anterior.
    return this.#serialize(() => this.#pumpDestination());
  }

  /** Cancela la ruta activa en el servidor. */
  cancelTravel(): Promise<void> {
    if (this.#disposed) return Promise.resolve();
    if (this.#state === null) return Promise.resolve();
    this.#destinationRequest = null;
    this.#destinationCounter += 1;
    // La cancelación sustituye cualquier intención cardinal pendiente.
    this.#queue = [];
    const ordinal = this.#destinationCounter;
    this.#manualEpoch += 1;
    const epoch = this.#manualEpoch;
    this.#ordinal += 1;
    // Cada reintento tras un conflicto usa una clave nueva: la misma clave
    // con secuencia distinta es un conflicto de idempotencia en el servidor.
    const keyForRetry = (): string => {
      this.#ordinal += 1;
      return this.#keyFactory(this.#ordinal);
    };
    const run = async (): Promise<void> => {
      // La cadena ya esperó al destino anterior, a la orden cardinal en vuelo
      // y a la lectura en curso. Un toque o una tecla posterior invalida esta
      // cancelación antes de enviarla.
      if (!this.#isCurrentIntent(ordinal, epoch)) return;
      let retries = 0;
      while (!this.#disposed && retries <= 3 && this.#state !== null) {
        if (!this.#isCurrentIntent(ordinal, epoch)) return;
        const state = this.#state;
        if (routeAlreadyCancelled(state)) return;
        const result = await this.#callDestination(() =>
          this.#api.cancelDestination
            ? this.#api.cancelDestination({
                sequence: state.sequence + 1,
                expectedVersion: state.version,
                idempotencyKey: keyForRetry(),
                signal: new AbortController().signal,
              })
            : Promise.resolve({ kind: 'invalid' as const, reason: 'unavailable' }),
        );
        if (this.#disposed) return;
        if (result.kind === 'ok') {
          this.#accept(result.state);
          return;
        }
        if (result.kind === 'conflict') {
          this.#accept(result.state);
          retries += 1;
          await this.#syncQuiet();
          continue;
        }
        this.#onRejected?.(result.kind === 'invalid' ? result.reason : result.kind);
        this.#onDestinationRejected?.(result.kind === 'invalid' ? result.reason : result.kind);
        return;
      }
    };
    return this.#serialize(run);
  }

  /**
   * Viaje autoritativo a otro municipio. Solo envía código y modo; el servidor
   * calcula la ruta nacional y devuelve la zona nueva con su versión.
   */
  travelToMunicipality(destination: string, mode: string): Promise<boolean> {
    if (this.#disposed || this.#state === null) {
      this.#onRejected?.('not_synchronized');
      return Promise.resolve(false);
    }
    this.#destinationRequest = null;
    this.#destinationCounter += 1;
    this.#manualEpoch += 1;
    const epoch = this.#manualEpoch;
    this.#queue = [];
    return this.#serialize(async () => {
      let retries = 0;
      while (!this.#disposed && retries <= this.#maxConflictRetries) {
        if (this.#manualEpoch !== epoch) return false;
        const state = this.#state;
        if (state === null) return false;
        if (this.#api.travel === undefined) {
          this.#onRejected?.('unavailable');
          return false;
        }
        this.#ordinal += 1;
        const result = await this.#callDestination(() =>
          this.#api.travel!({
            destination,
            mode,
            sequence: state.sequence + 1,
            expectedVersion: state.version,
            idempotencyKey: this.#keyFactory(this.#ordinal),
            signal: new AbortController().signal,
          }),
        );
        if (result.kind === 'ok') {
          this.#accept(result.state);
          return true;
        }
        if (result.kind === 'conflict') {
          this.#accept(result.state);
          retries += 1;
          await this.#syncQuiet();
          continue;
        }
        if (result.kind === 'transport') {
          this.#onTransportError?.(result.message);
          retries += 1;
          await delay(this.#retryDelayMs);
          await this.#syncQuiet();
          continue;
        }
        this.#onRejected?.(result.kind === 'invalid' ? result.reason : result.kind);
        return false;
      }
      return false;
    });
  }

  /** Entra en un interior; el servidor decide acceso, distancia y posición. */
  enterInterior(buildingId: string): Promise<boolean> {
    return this.#zoneCommand((state) => {
      if (this.#api.enterInterior === undefined) {
        this.#onRejected?.('unavailable');
        return null;
      }
      this.#ordinal += 1;
      return this.#api.enterInterior({
        buildingId,
        sequence: state.sequence + 1,
        expectedVersion: state.version,
        idempotencyKey: this.#keyFactory(this.#ordinal),
        signal: new AbortController().signal,
      });
    });
  }

  /** Sale del interior actual; el servidor devuelve al acceso exterior. */
  exitInterior(): Promise<boolean> {
    return this.#zoneCommand((state) => {
      if (this.#api.exitInterior === undefined) {
        this.#onRejected?.('unavailable');
        return null;
      }
      this.#ordinal += 1;
      return this.#api.exitInterior({
        sequence: state.sequence + 1,
        expectedVersion: state.version,
        idempotencyKey: this.#keyFactory(this.#ordinal),
        signal: new AbortController().signal,
      });
    });
  }

  /**
   * Comando de transición de zona (interior). Igual que el viaje, vacía la cola
   * manual y se serializa para no competir con pasos en vuelo.
   */
  #zoneCommand(
    request: (state: AuthoritativeState) => Promise<MoveApiResult> | null,
  ): Promise<boolean> {
    if (this.#disposed || this.#state === null) {
      this.#onRejected?.('not_synchronized');
      return Promise.resolve(false);
    }
    this.#destinationRequest = null;
    this.#destinationCounter += 1;
    this.#manualEpoch += 1;
    const epoch = this.#manualEpoch;
    this.#queue = [];
    return this.#serialize(async () => {
      let retries = 0;
      while (!this.#disposed && retries <= this.#maxConflictRetries) {
        if (this.#manualEpoch !== epoch) return false;
        const state = this.#state;
        if (state === null) return false;
        const pending = request(state);
        if (pending === null) return false;
        const result = await this.#callDestination(() => pending);
        if (result.kind === 'ok') {
          this.#accept(result.state);
          return true;
        }
        if (result.kind === 'conflict') {
          this.#accept(result.state);
          retries += 1;
          await this.#syncQuiet();
          continue;
        }
        if (result.kind === 'transport') {
          this.#onTransportError?.(result.message);
          retries += 1;
          await delay(this.#retryDelayMs);
          await this.#syncQuiet();
          continue;
        }
        this.#onRejected?.(result.kind === 'invalid' ? result.reason : result.kind);
        return false;
      }
      return false;
    });
  }

  /** `true` si ninguna intención manual posterior sustituyó a esta. */
  #isCurrentIntent(ordinal: number, epoch: number): boolean {
    return this.#destinationCounter === ordinal && this.#manualEpoch === epoch;
  }

  /**
   * Encola una mutación en la cadena única. Ninguna mutación se solapa con
   * otra ni con la lectura en curso; las lecturas se omiten mientras hay una
   * mutación, de modo que el cliente siempre parte de la última confirmación.
   */
  #serialize<T>(task: () => Promise<T>): Promise<T> {
    const run = this.#mutationChain.then(async () => {
      const pendingRefresh = this.#refreshPromise;
      if (pendingRefresh !== null) await pendingRefresh.catch(() => undefined);
      this.#mutating += 1;
      try {
        return await task();
      } finally {
        this.#mutating -= 1;
      }
    });
    this.#mutationChain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  /**
   * Vuelve a consultar el estado confirmado para avanzar la ruta activa. Nunca
   * se solapa con una mutación en curso ni con otro GET de avance.
   */
  refresh(): Promise<AuthoritativeState | null> {
    if (this.#disposed) return Promise.resolve(null);
    if (this.#refreshPromise !== null) return this.#refreshPromise;
    if (this.#mutating > 0 || this.#destinationRequest !== null) {
      return Promise.resolve(this.#state);
    }
    const run = this.#syncQuiet().finally(() => {
      if (this.#refreshPromise === run) this.#refreshPromise = null;
    });
    this.#refreshPromise = run;
    // Tras recuperar conectividad, un comando retenido debe poder seguir. La
    // reanudación se lanza fuera de la promesa de lectura: si `refresh`
    // esperara a `resume()`, una tarea de la cadena serial que ya hubiera
    // capturado `#refreshPromise` quedaría esperando a esta lectura y esta a
    // esa tarea (bloqueo mutuo).
    void run.then((synced) => {
      if (synced !== null) void this.resume();
    });
    return run;
  }

  /** Cancela peticiones, vacía la cola y deja de notificar. */
  dispose(): void {
    this.#disposed = true;
    this.#queue = [];
    this.#command = null;
    this.#unresolvedCommands = [];
    this.#destinationRequest = null;
    this.#destinationInFlight = null;
    this.#unresolvedDestinations = [];
    this.#controller?.abort();
    this.#controller = null;
  }

  async #callDestination(call: () => Promise<MoveApiResult>): Promise<MoveApiResult> {
    try {
      return await call();
    } catch (error) {
      return { kind: 'transport', message: String(error) };
    }
  }

  #pumpDestination(): Promise<void> {
    if (this.#destinationRunning !== null) return this.#destinationRunning;
    const run = async (): Promise<void> => {
      while (!this.#disposed && this.#destinationRequest !== null) {
        const request = this.#destinationRequest;
        if (this.#api.setDestination === undefined) {
          this.#destinationRequest = null;
          this.#onRejected?.('unavailable');
          this.#onDestinationRejected?.('unavailable');
          break;
        }
        const state = this.#state;
        if (state === null) {
          this.#destinationRequest = null;
          this.#onRejected?.('not_synchronized');
          this.#onDestinationRejected?.('not_synchronized');
          break;
        }
        let retries = 0;
        let done = false;
        let lastAttempt: { sequence: number; expectedVersion: number } | null = null;
        let recomputeAttempt = true;
        let lastWasTransport = false;
        while (!done && !this.#disposed && retries <= 3) {
          if (this.#destinationRequest === null || this.#destinationRequest.key !== request.key) {
            // Un toque más reciente sustituye a este: no se envía el antiguo.
            done = true;
            break;
          }
          const current = this.#state;
          if (current === null) {
            done = true;
            break;
          }
          if (recomputeAttempt || lastAttempt === null) {
            lastAttempt = { sequence: current.sequence + 1, expectedVersion: current.version };
          }
          recomputeAttempt = false;
          this.#destinationInFlight = {
            x: request.x,
            y: request.y,
            key: request.key,
            sequence: lastAttempt!.sequence,
            expectedVersion: lastAttempt!.expectedVersion,
          };
          const result = await this.#callDestination(() =>
            this.#api.setDestination!({
              destination: { x: request.x, y: request.y },
              sequence: lastAttempt!.sequence,
              expectedVersion: lastAttempt!.expectedVersion,
              idempotencyKey: request.key,
              signal: new AbortController().signal,
            }),
          );
          if (this.#disposed) return;
          if (result.kind === 'ok') {
            this.#destinationInFlight = null;
            this.#resolveUnresolvedDestination(request.key);
            this.#accept(result.state);
            done = true;
            lastWasTransport = false;
          } else if (result.kind === 'conflict') {
            this.#destinationInFlight = null;
            this.#resolveUnresolvedDestination(request.key);
            this.#accept(result.state);
            retries += 1;
            lastWasTransport = false;
            recomputeAttempt = true;
            await this.#syncQuiet();
          } else if (result.kind === 'transport') {
            this.#onTransportError?.(result.message);
            retries += 1;
            lastWasTransport = true;
            // Un reintento de transporte conserva la misma clave, secuencia y
            // versión: si el servidor ya aplicó la escritura, la reproduce.
            await delay(this.#retryDelayMs);
            await this.#syncQuiet();
          } else if (result.kind === 'invalid') {
            this.#destinationInFlight = null;
            this.#resolveUnresolvedDestination(request.key);
            this.#onRejected?.(result.reason);
            this.#onDestinationRejected?.(result.reason);
            done = true;
          } else {
            this.#destinationInFlight = null;
            this.#resolveUnresolvedDestination(request.key);
            this.#onRejected?.(result.kind);
            this.#onDestinationRejected?.(result.kind);
            done = true;
          }
        }
        if (this.#destinationInFlight?.key === request.key) {
          this.#destinationInFlight = null;
        }
        // Si la última tentativa enviada terminó en fallo de transporte, su
        // resultado es desconocido aunque la intención ya se haya sustituido o
        // cancelado: la escritura pudo confirmarse tarde. Se conserva siempre
        // para que la barrera la resuelva antes de permitir entrar.
        if (lastWasTransport && lastAttempt !== null) {
          this.#retainUnresolvedDestination({
            x: request.x,
            y: request.y,
            key: request.key,
            sequence: lastAttempt.sequence,
            expectedVersion: lastAttempt.expectedVersion,
          });
        }
        if (this.#destinationRequest?.key === request.key) {
          if (!done && !this.#disposed) {
            this.#onRejected?.('not_synchronized');
            this.#onDestinationRejected?.('not_synchronized');
          }
          this.#destinationRequest = null;
        }
      }
    };
    // Igual que en `#pump`: la limpieza va en un `.finally` de la promesa ya
    // asignada para que una ejecución síncrona no deje una promesa resuelta
    // como "en vuelo".
    const tracked = run().finally(() => {
      if (this.#destinationRunning === tracked) this.#destinationRunning = null;
    });
    this.#destinationRunning = tracked;
    return tracked;
  }

  #pump(): Promise<void> {
    if (this.#running !== null) {
      return this.#running;
    }
    const run = async (): Promise<void> => {
      while (!this.#disposed) {
        if (this.#command === null) {
          // Un destino o una cancelación más recientes sustituyen a la cola
          // cardinal: las intenciones de una época anterior se descartan y
          // la cola no queda con elementos que nadie vaya a procesar.
          let next = this.#queue.shift();
          while (next !== undefined && next.manualEpoch !== this.#manualEpoch) {
            next = this.#queue.shift();
          }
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
            manualEpoch: next.manualEpoch,
            // Secuencia y versión se determinan al procesar, no al encolar.
            sequence: this.#state.sequence + 1,
            expectedVersion: this.#state.version,
            attempt: 0,
          };
        }
        const command = this.#command;
        if (command.manualEpoch !== this.#manualEpoch) {
          // La orden fue sustituida por un destino o una cancelación durante un
          // reintento de transporte o una espera: no se envía. Si ya había
          // salido, su resultado pudo quedar desconocido y no se descarta.
          this.#retainUnresolvedCommand(command);
          this.#command = null;
          continue;
        }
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
    };
    // La limpieza va en un `.finally` de la promesa ya asignada: si el bucle
    // termina de forma síncrona (cola vacía), un `finally` interno dejaría
    // `#running = null` antes de la asignación y esta quedaría con una promesa
    // resuelta que bloquearía para siempre el bombeo siguiente.
    const tracked = run().finally(() => {
      if (this.#running === tracked) this.#running = null;
    });
    this.#running = tracked;
    return tracked;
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
        if (command.manualEpoch !== this.#manualEpoch) {
          // Una intención más reciente (destino o cancelación) sustituyó a esta
          // orden: no se reencola, porque aplicarla ahora cancelaría el destino
          // que el jugador acaba de elegir.
          await this.#syncQuiet();
          return false;
        }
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
        if (command.manualEpoch !== this.#manualEpoch) {
          // Una intención más reciente sustituye a este comando: reintentarlo
          // lo aplicaría después del destino o de la cancelación elegidos.
          // La petición ya salió y su resultado es desconocido: se conserva
          // su identidad para resolverla con el servidor, no se descarta.
          this.#retainUnresolvedCommand(command);
          this.#command = null;
          return false;
        }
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

  #retainUnresolvedDestination(identity: {
    x: number;
    y: number;
    key: string;
    sequence: number;
    expectedVersion: number;
  }): void {
    if (this.#unresolvedDestinations.some((entry) => entry.key === identity.key)) return;
    this.#unresolvedDestinations.push({
      x: identity.x,
      y: identity.y,
      key: identity.key,
      sequence: identity.sequence,
      expectedVersion: identity.expectedVersion,
    });
  }

  #resolveUnresolvedDestination(key: string): void {
    this.#unresolvedDestinations = this.#unresolvedDestinations.filter(
      (entry) => entry.key !== key,
    );
  }

  #retainUnresolvedCommand(command: Command): void {
    if (this.#unresolvedCommands.some((entry) => entry.idempotencyKey === command.idempotencyKey)) {
      return;
    }
    this.#unresolvedCommands.push({
      direction: command.direction,
      idempotencyKey: command.idempotencyKey,
      sequence: command.sequence,
      expectedVersion: command.expectedVersion,
    });
  }

  #resolveUnresolvedCommand(idempotencyKey: string): void {
    this.#unresolvedCommands = this.#unresolvedCommands.filter(
      (entry) => entry.idempotencyKey !== idempotencyKey,
    );
  }

  #intentOf(command: Command): PendingIntent {
    return {
      direction: command.direction,
      idempotencyKey: command.idempotencyKey,
      conflictRetries: command.conflictRetries,
      manualEpoch: command.manualEpoch,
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
    if (this.#disposed) {
      // Un cliente destruido no actualiza su estado ni notifica a la UI.
      return current ?? state;
    }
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

function routeAlreadyCancelled(state: AuthoritativeState): boolean {
  return state.route !== undefined && state.route !== null && state.route.status === 'cancelled';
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
