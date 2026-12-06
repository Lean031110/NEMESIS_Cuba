/**
 * Motor de ejecución (doc 57 Fase 1).
 *
 * El motor es puro respecto al entorno: no lee el reloj del sistema, no usa
 * azar global y no conoce HTTP ni base de datos. Recibe handlers de dominio y
 * garantiza:
 *
 * - Avance por ticks enteros, sin ejecución de trabajos futuros.
 * - Orden determinista de ejecución (tick, prioridad, id).
 * - Atomicidad por trabajo: si el handler lanza, se revierte su efecto
 *   (eventos, draws de RNG, outbox y claves aplicadas) antes de reprogramarlo.
 * - Idempotencia: un trabajo ya aplicado no se vuelve a aplicar tras un
 *   reintento o una restauración.
 * - Checkpoint/restore con hash de estado verificable.
 *
 * Rendimiento: los trabajos se indexan en dos montículos (pendientes por tick
 * y leases por vencimiento), de modo que avanzar N ticks con N trabajos es
 * O(N log N), no O(N²). El rollback toca solo lo que el trabajo modificó.
 */
import {
  advanceClock,
  clockToUtcMs,
  createWorldClock,
  validateClock,
  type WorldClock,
} from './clock.js';
import {
  EventLog,
  Outbox,
  type EventDraft,
  type EventRecord,
  type OutboxMessage,
} from './events.js';
import { hashJson, type JsonValue } from './hash.js';
import { RngStream, type RngSnapshot } from './rng.js';
import {
  claimJob,
  completeJob,
  compareJobs,
  createJob,
  failJob,
  type NewJob,
  type ScheduledJob,
} from './scheduler.js';

export interface PersistedRuntimeState {
  readonly version: 1;
  readonly seed: string;
  readonly clock: WorldClock;
  readonly rngs: readonly RngSnapshot[];
  readonly jobs: readonly ScheduledJob[];
  readonly outbox: readonly OutboxMessage[];
  readonly applied: readonly string[];
  readonly eventSequence: number;
  readonly eventHash: string;
}

export interface RuntimeCheckpoint {
  readonly state: PersistedRuntimeState;
  readonly stateHash: string;
  readonly events: readonly EventRecord[];
}

export interface JobContext {
  readonly clock: WorldClock;
  /** Stream de RNG del subsistema; su estado se persiste en el checkpoint. */
  rng(stream: string): RngStream;
  /** Añade un evento versionado al log; idempotente por clave. */
  emit(input: {
    type: string;
    version: number;
    payload: JsonValue;
    key: string;
    subject?: string;
  }): EventRecord;
  /** Encola un efecto externo en el outbox; idempotente por clave. */
  publish(input: { topic: string; payload: JsonValue; key: string }): OutboxMessage;
}

export type JobHandler = (job: ScheduledJob, ctx: JobContext) => void;

export type HandlerMap = Readonly<Record<string, JobHandler>>;

export interface AdvanceReport {
  readonly startTick: number;
  readonly endTick: number;
  readonly executed: number;
  readonly failed: number;
  readonly dead: number;
  readonly events: number;
  readonly stateHash: string;
}

export interface CreateEngineOptions {
  readonly seed: string;
  readonly epochMs?: number;
  readonly tickMs?: number;
  readonly clock?: WorldClock;
  readonly owner?: string;
  readonly leaseMs?: number;
  /** Mundo al que pertenece el motor; aísla eventos y outbox. */
  readonly worldId?: string;
}

export class RuntimeError extends Error {
  override readonly name: string = 'RuntimeError';
}

/** El trabajo no se completó; el motor ya revirtió su efecto parcial. */
export class JobExecutionError extends Error {
  override readonly name: string = 'JobExecutionError';
  constructor(
    readonly jobId: string,
    message: string,
  ) {
    super(message);
  }
}

const MAX_EXECUTIONS_PER_TICK = 100_000;

interface HeapNode {
  readonly jobId: string;
  readonly runAtTick: number;
  readonly priority: number;
  readonly leaseUntilMs: number;
}

type NodeComparator = (a: HeapNode, b: HeapNode) => number;

class MinHeap {
  #items: HeapNode[] = [];
  readonly #compare: NodeComparator;

  constructor(compare: NodeComparator) {
    this.#compare = compare;
  }

  get size(): number {
    return this.#items.length;
  }

  peek(): HeapNode | undefined {
    return this.#items[0];
  }

  push(node: HeapNode): void {
    this.#items.push(node);
    let index = this.#items.length - 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      const parentNode = this.#items[parent];
      const current = this.#items[index];
      if (
        parentNode === undefined ||
        current === undefined ||
        this.#compare(parentNode, current) <= 0
      ) {
        break;
      }
      this.#items[parent] = current;
      this.#items[index] = parentNode;
      index = parent;
    }
  }

  pop(): HeapNode | undefined {
    const first = this.#items[0];
    const last = this.#items.pop();
    if (first === undefined || last === undefined) {
      return undefined;
    }
    if (this.#items.length === 0) {
      return first;
    }

    this.#items[0] = last;
    let index = 0;
    for (;;) {
      const left = index * 2 + 1;
      const right = left + 1;
      let smallest = index;
      const atSmallest = this.#items[smallest];
      const atLeft = this.#items[left];
      const atRight = this.#items[right];

      if (
        atLeft !== undefined &&
        atSmallest !== undefined &&
        this.#compare(atLeft, atSmallest) < 0
      ) {
        smallest = left;
      }
      const atNewSmallest = this.#items[smallest];
      if (
        atRight !== undefined &&
        atNewSmallest !== undefined &&
        this.#compare(atRight, atNewSmallest) < 0
      ) {
        smallest = right;
      }
      if (smallest === index) {
        break;
      }

      const current = this.#items[index];
      const target = this.#items[smallest];
      if (current === undefined || target === undefined) {
        break;
      }
      this.#items[index] = target;
      this.#items[smallest] = current;
      index = smallest;
    }
    return first;
  }
}

const pendingCompare: NodeComparator = (a, b) => {
  if (a.runAtTick !== b.runAtTick) {
    return a.runAtTick - b.runAtTick;
  }
  if (a.priority !== b.priority) {
    return b.priority - a.priority;
  }
  return a.jobId < b.jobId ? -1 : a.jobId > b.jobId ? 1 : 0;
};

const leaseCompare: NodeComparator = (a, b) => {
  if (a.leaseUntilMs !== b.leaseUntilMs) {
    return a.leaseUntilMs - b.leaseUntilMs;
  }
  return a.jobId < b.jobId ? -1 : a.jobId > b.jobId ? 1 : 0;
};

export class RuntimeEngine {
  #seed: string;
  #clock: WorldClock;
  #rngs = new Map<string, RngStream>();
  #jobs = new Map<string, ScheduledJob>();
  #liveDedupe = new Map<string, string>();
  #pending = new MinHeap(pendingCompare);
  #leases = new MinHeap(leaseCompare);
  #outbox = new Outbox();
  #applied = new Set<string>();
  #log = new EventLog();
  #owner: string;
  #leaseMs: number;
  #worldId: string;
  #executed = 0;
  #failed = 0;
  #dead = 0;

  private constructor(options: CreateEngineOptions) {
    this.#seed = options.seed;
    this.#worldId = options.worldId ?? 'world';
    this.#clock =
      options.clock ??
      createWorldClock({
        ...(options.epochMs === undefined ? {} : { epochMs: options.epochMs }),
        ...(options.tickMs === undefined ? {} : { tickMs: options.tickMs }),
      });
    this.#owner = options.owner ?? 'worker-0';
    this.#leaseMs = options.leaseMs ?? 30_000;
    this.#log = new EventLog(this.#worldId);
    this.#outbox = new Outbox(this.#worldId);
  }

  static create(options: CreateEngineOptions): RuntimeEngine {
    if (options.seed.length === 0) {
      throw new RuntimeError('la semilla del motor no puede estar vacía');
    }
    return new RuntimeEngine(options);
  }

  static restore(
    checkpoint: RuntimeCheckpoint,
    options: Partial<CreateEngineOptions> = {},
  ): RuntimeEngine {
    const state = checkpoint.state;
    if (state.version !== 1) {
      throw new RuntimeError(`versión de estado no soportada: ${state.version}`);
    }

    const engine = new RuntimeEngine({
      seed: state.seed,
      clock: validateClock(state.clock),
      ...(options.worldId === undefined ? {} : { worldId: options.worldId }),
      ...(options.owner === undefined ? {} : { owner: options.owner }),
      ...(options.leaseMs === undefined ? {} : { leaseMs: options.leaseMs }),
    });

    engine.#loadState(state);
    engine.#log.load(checkpoint.events);

    if (
      engine.#log.lastSequence !== state.eventSequence ||
      engine.#log.headHash !== state.eventHash
    ) {
      throw new RuntimeError('el checkpoint no concuerda con el log de eventos');
    }
    if (engine.stateHash() !== checkpoint.stateHash) {
      throw new RuntimeError('el hash del checkpoint no coincide: estado manipulado o corrupto');
    }

    return engine;
  }

  get clock(): WorldClock {
    return this.#clock;
  }

  get seed(): string {
    return this.#seed;
  }

  get worldId(): string {
    return this.#worldId;
  }

  get events(): readonly EventRecord[] {
    return this.#log.records;
  }

  get jobs(): readonly ScheduledJob[] {
    return [...this.#jobs.values()].sort(compareJobs);
  }

  get metrics(): { executed: number; failed: number; dead: number } {
    return { executed: this.#executed, failed: this.#failed, dead: this.#dead };
  }

  /** Programa un trabajo; rechaza duplicados vivos con la misma clave. */
  schedule(input: NewJob): ScheduledJob {
    if (this.#jobs.has(input.id)) {
      throw new RuntimeError(`ya existe un trabajo con el id ${input.id}`);
    }
    if (this.#liveDedupe.has(input.dedupeKey)) {
      throw new RuntimeError(`ya existe un trabajo vivo con la clave ${input.dedupeKey}`);
    }

    const job = createJob(input);
    this.#jobs.set(job.id, job);
    this.#liveDedupe.set(job.dedupeKey, job.id);
    this.#index(job);
    return job;
  }

  /** Trabajos pendientes ordenados por su próxima ejecución. */
  pendingJobs(): readonly ScheduledJob[] {
    return [...this.#jobs.values()]
      .filter((job) => job.status === 'pending' || job.status === 'leased')
      .sort(compareJobs);
  }

  /** Avanza `ticks` ejecutando trabajos vencidos en cada tick. */
  advance(ticks: number, handlers: HandlerMap): AdvanceReport {
    if (!Number.isSafeInteger(ticks) || ticks < 0) {
      throw new RuntimeError(`ticks inválido: ${ticks}`);
    }

    const startTick = this.#clock.tick;
    let executed = 0;
    let failed = 0;
    let dead = 0;
    let events = 0;

    for (let step = 0; step < ticks; step += 1) {
      this.#clock = advanceClock(this.#clock, 1);
      let guard = 0;

      for (;;) {
        const due = this.#nextDue();
        if (due === undefined) {
          break;
        }

        guard += 1;
        if (guard > MAX_EXECUTIONS_PER_TICK) {
          throw new RuntimeError(`demasiadas ejecuciones en el tick ${this.#clock.tick}`);
        }

        const beforeEvents = this.#log.length;
        const outcome = this.#execute(due, handlers);
        if (outcome === 'executed') {
          executed += 1;
        } else if (outcome === 'failed') {
          failed += 1;
        } else {
          dead += 1;
        }
        events += this.#log.length - beforeEvents;
      }
    }

    return {
      startTick,
      endTick: this.#clock.tick,
      executed,
      failed,
      dead,
      events,
      stateHash: this.stateHash(),
    };
  }

  /**
   * Avanza solo el reloj, sin ejecutar trabajos. Lo usa el worker duradero:
   * el tiempo del mundo es una decisión persistida, no un efecto del bucle.
   */
  advanceTime(ticks: number): void {
    if (!Number.isSafeInteger(ticks) || ticks < 0) {
      throw new RuntimeError(`ticks inválido: ${ticks}`);
    }
    this.#clock = advanceClock(this.#clock, ticks);
  }

  /**
   * Ejecuta un trabajo **ya reclamado** (por ejemplo desde PostgreSQL) y
   * devuelve solo lo que produjo, para persistirlo en la misma transacción.
   * Si falla, revierte el efecto parcial y lanza `JobExecutionError`.
   */
  runJob(
    job: ScheduledJob,
    handlers: HandlerMap,
  ): {
    readonly events: readonly EventRecord[];
    readonly outbox: readonly OutboxMessage[];
    readonly state: PersistedRuntimeState;
    readonly stateHash: string;
  } {
    // El trabajo recibido (p. ej. reclamado en PostgreSQL) sustituye a la
    // versión del estado del mundo: su lease y contador de intentos son los
    // autoritativos para esta ejecución.
    this.#jobs.set(job.id, job);
    this.#index(job);

    const beforeEvents = this.#log.length;
    const beforeOutbox = this.#outbox.messages.length;
    const outcome = this.#execute(job, handlers);

    if (outcome !== 'executed') {
      const failed = this.#jobs.get(job.id);
      throw new JobExecutionError(
        job.id,
        `el trabajo ${job.id} no se completó (${outcome}${failed?.lastError === undefined ? '' : `: ${failed.lastError}`})`,
      );
    }

    return {
      events: this.#log.records.slice(beforeEvents),
      outbox: this.#outbox.messages.slice(beforeOutbox),
      state: this.#snapshotState(),
      stateHash: this.stateHash(),
    };
  }

  /**
   * Siguiente trabajo ejecutable con **orden global**: pendientes vencidos y
   * leases caducados compiten por el mismo orden (tick, prioridad, id). Si se
   * consultara un índice y luego el otro, un lease de tick menor podría
   * ejecutarse después de un pendiente de tick mayor.
   */
  #nextDue(): ScheduledJob | undefined {
    const nowMs = clockToUtcMs(this.#clock);
    const tick = this.#clock.tick;

    for (;;) {
      const pendingJob = this.#peekPending();
      const pending =
        pendingJob !== undefined && pendingJob.runAtTick <= tick ? pendingJob : undefined;
      const leasedJob = this.#peekExpiredLease(nowMs);

      if (pending === undefined && leasedJob === undefined) {
        return undefined;
      }
      if (pending === undefined) {
        this.#leases.pop();
        return leasedJob;
      }
      if (leasedJob === undefined) {
        this.#pending.pop();
        return pending;
      }
      if (compareJobs(pending, leasedJob) <= 0) {
        this.#pending.pop();
        return pending;
      }
      this.#leases.pop();
      return leasedJob;
    }
  }

  /** Cima válida del índice de pendientes, descartando entradas obsoletas. */
  #peekPending(): ScheduledJob | undefined {
    for (;;) {
      const top = this.#pending.peek();
      if (top === undefined) {
        return undefined;
      }
      const job = this.#jobs.get(top.jobId);
      if (job === undefined || job.status !== 'pending' || job.runAtTick !== top.runAtTick) {
        this.#pending.pop();
        continue;
      }
      return job;
    }
  }

  /** Cima válida de leases vencidos, descartando entradas obsoletas. */
  #peekExpiredLease(nowMs: number): ScheduledJob | undefined {
    for (;;) {
      const top = this.#leases.peek();
      if (top === undefined) {
        return undefined;
      }
      const job = this.#jobs.get(top.jobId);
      if (job === undefined || job.status !== 'leased' || job.leaseUntilMs !== top.leaseUntilMs) {
        this.#leases.pop();
        continue;
      }
      return top.leaseUntilMs <= nowMs ? job : undefined;
    }
  }

  #index(job: ScheduledJob): void {
    if (job.status === 'pending') {
      this.#pending.push({
        jobId: job.id,
        runAtTick: job.runAtTick,
        priority: job.priority,
        leaseUntilMs: 0,
      });
      return;
    }
    if (job.status === 'leased' && job.leaseUntilMs !== undefined) {
      this.#leases.push({
        jobId: job.id,
        runAtTick: job.runAtTick,
        priority: job.priority,
        leaseUntilMs: job.leaseUntilMs,
      });
    }
  }

  #execute(job: ScheduledJob, handlers: HandlerMap): 'executed' | 'failed' | 'dead' {
    const nowMs = clockToUtcMs(this.#clock);
    // Un trabajo ya reclamado por este mismo worker conserva su lease: no se
    // vuelve a reclamar (reclamar dos veces es un error de programación).
    const alreadyOurs =
      job.status === 'leased' && job.leaseOwner === this.#owner && job.leaseUntilMs !== undefined;
    const claimed = alreadyOurs ? job : claimJob(job, this.#owner, nowMs, this.#leaseMs);
    this.#jobs.set(claimed.id, claimed);
    this.#index(claimed);

    const rollback = {
      events: this.#log.length,
      outbox: this.#outbox.messages.length,
      wasApplied: this.#applied.has(claimed.id),
      rngs: new Map([...this.#rngs].map(([key, rng]) => [key, rng.snapshot()])),
    };

    try {
      if (!this.#applied.has(claimed.id)) {
        const handler = handlers[claimed.handler];
        if (handler === undefined) {
          throw new RuntimeError(`handler no registrado: ${claimed.handler}`);
        }
        handler(claimed, this.#context(claimed));
        this.#applied.add(claimed.id);
      }

      this.#jobs.set(claimed.id, completeJob(claimed));
      this.#liveDedupe.delete(claimed.dedupeKey);
      this.#executed += 1;
      return 'executed';
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      // Rollback acotado: solo lo que este trabajo pudo tocar.
      this.#rngs = new Map(
        [...rollback.rngs].map(([key, snapshot]) => [key, RngStream.fromSnapshot(snapshot)]),
      );
      this.#log.load(this.#log.records.slice(0, rollback.events));
      this.#outbox.truncate(rollback.outbox);
      if (!rollback.wasApplied) {
        this.#applied.delete(claimed.id);
      }

      const restored = this.#jobs.get(job.id) ?? job;
      // El intento ya se contó al reclamar; no se vuelve a reclamar ni a
      // incrementar. El trabajo vuelve a `pending` para un reintento
      // determinista o pasa a `dead` al agotar los intentos.
      const failedJob = failJob(restored, message);
      this.#jobs.set(failedJob.id, failedJob);
      if (failedJob.status === 'dead') {
        this.#liveDedupe.delete(failedJob.dedupeKey);
      }
      this.#index(failedJob);

      if (failedJob.status === 'dead') {
        this.#dead += 1;
        return 'dead';
      }
      this.#failed += 1;
      return 'failed';
    }
  }

  #context(job: ScheduledJob): JobContext {
    const clock = this.#clock;

    // Funciones flecha: conservan el `this` del motor sin alias explícito.
    return {
      clock,
      rng: (stream: string): RngStream => {
        // La clave incluye el subsistema: dos subsistemas que pidan «prices»
        // no comparten secuencia, y una restauración encuentra el mismo stream.
        const key = `${job.subsystem}:${stream}`;
        let rng = this.#rngs.get(key);
        if (rng === undefined) {
          rng = RngStream.create(this.#seed, key);
          this.#rngs.set(key, rng);
        }
        return rng;
      },
      emit: (input) => {
        const draft: EventDraft = {
          type: input.type,
          version: input.version,
          producer: job.subsystem,
          tick: clock.tick,
          payload: input.payload,
          idempotencyKey: input.key,
          ...(input.subject === undefined ? {} : { subject: input.subject }),
        };
        return this.#log.append(draft).record;
      },
      publish: (input) => {
        return this.#outbox.enqueue({
          topic: input.topic,
          payload: input.payload,
          createdAtMs: clockToUtcMs(clock),
          dedupeKey: input.key,
        });
      },
    };
  }

  /** Hash estable del estado (sin el propio hash ni el log completo). */
  stateHash(): string {
    return hashJson(this.#stateAsJson());
  }

  #stateAsJson(): JsonValue {
    return {
      version: 1,
      seed: this.#seed,
      clock: { epochMs: this.#clock.epochMs, tickMs: this.#clock.tickMs, tick: this.#clock.tick },
      rngs: [...this.#rngs.values()]
        .map((rng) => rng.snapshot())
        .sort((a, b) => (a.stream < b.stream ? -1 : a.stream > b.stream ? 1 : 0))
        .map((snapshot) => ({
          seed: snapshot.seed,
          stream: snapshot.stream,
          state: [...snapshot.state],
          draws: snapshot.draws,
        })),
      jobs: this.jobs.map((job) => ({
        id: job.id,
        subsystem: job.subsystem,
        handler: job.handler,
        runAtTick: job.runAtTick,
        priority: job.priority,
        payload: job.payload,
        dedupeKey: job.dedupeKey,
        status: job.status,
        attempts: job.attempts,
        maxAttempts: job.maxAttempts,
        ...(job.leaseOwner === undefined ? {} : { leaseOwner: job.leaseOwner }),
        ...(job.leaseUntilMs === undefined ? {} : { leaseUntilMs: job.leaseUntilMs }),
        ...(job.lastError === undefined ? {} : { lastError: job.lastError }),
      })),
      outbox: this.#outbox.messages.map((message) => ({
        id: message.id,
        topic: message.topic,
        payload: message.payload,
        createdAtMs: message.createdAtMs,
        dedupeKey: message.dedupeKey,
        attempts: message.attempts,
        ...(message.publishedAtMs === undefined ? {} : { publishedAtMs: message.publishedAtMs }),
      })),
      applied: [...this.#applied].sort(),
      eventSequence: this.#log.lastSequence,
      eventHash: this.#log.headHash,
    };
  }

  #snapshotState(): PersistedRuntimeState {
    return structuredClone(this.#stateAsJson()) as unknown as PersistedRuntimeState;
  }

  #loadState(state: PersistedRuntimeState): void {
    this.#seed = state.seed;
    this.#clock = validateClock(state.clock);
    this.#rngs = new Map(
      state.rngs.map((snapshot) => [snapshot.stream, RngStream.fromSnapshot(snapshot)]),
    );
    this.#jobs = new Map(state.jobs.map((job) => [job.id, Object.freeze({ ...job })]));
    this.#liveDedupe = new Map(
      [...this.#jobs.values()]
        .filter((job) => job.status === 'pending' || job.status === 'leased')
        .map((job) => [job.dedupeKey, job.id]),
    );
    this.#pending = new MinHeap(pendingCompare);
    this.#leases = new MinHeap(leaseCompare);
    for (const job of this.#jobs.values()) {
      this.#index(job);
    }

    this.#outbox = new Outbox(this.#worldId);
    for (const message of state.outbox) {
      const enqueued = this.#outbox.enqueue({
        topic: message.topic,
        payload: message.payload,
        createdAtMs: message.createdAtMs,
        dedupeKey: message.dedupeKey,
      });
      for (let attempt = 0; attempt < message.attempts; attempt += 1) {
        this.#outbox.fail(enqueued.id);
      }
      if (message.publishedAtMs !== undefined) {
        this.#outbox.markPublished(enqueued.id, message.publishedAtMs);
      }
    }
    this.#applied = new Set(state.applied);
  }

  /** Checkpoint completo (incluye eventos para replay en memoria). */
  checkpoint(): RuntimeCheckpoint {
    const state = this.#snapshotState();
    return {
      state,
      stateHash: hashJson(state as unknown as JsonValue),
      events: [...this.#log.records],
    };
  }

  /** Estado serializable para la fila `runtime_world` de PostgreSQL. */
  persistedState(): PersistedRuntimeState {
    return this.#snapshotState();
  }

  eventsSince(sequence: number): readonly EventRecord[] {
    return this.#log.since(sequence);
  }

  pendingOutbox(): readonly OutboxMessage[] {
    return this.#outbox.pending();
  }
}
