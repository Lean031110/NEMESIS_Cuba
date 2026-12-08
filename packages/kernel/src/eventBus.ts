import { canonicalJson, type SqlClient, type JsonValue } from '@nemesis/runtime';

export type EventVisibility = 'public' | 'player' | 'admin' | 'internal';

export interface KernelEvent<P = unknown> {
  eventId: string;
  type: string;
  version: number;
  aggregateId: string;
  aggregateVersion: number;
  occurredAt: string;
  correlationId: string;
  causationId: string | null;
  producer: string;
  visibility: EventVisibility;
  payload: P;
}

export type EventValidator<P> = (payload: unknown) => payload is P;
export type EventHandler = (event: KernelEvent) => void | Promise<void>;
export type DeliveryState = 'PENDING' | 'CLAIMED' | 'PROCESSED' | 'FAILED' | 'DEAD_LETTER';
export type DeliveryFailureOutcome = 'RETRY' | 'DEAD_LETTER' | 'LOST';

export interface EventDelivery {
  eventId: string;
  consumer: string;
  state: DeliveryState;
  attempts: number;
  leaseOwner?: string;
  leaseToken?: string;
  leaseUntilMs?: number;
  nextAttemptMs: number;
  createdAt: string;
  updatedAt: string;
  processedAt?: string;
  lastError?: string;
}

export interface DeliveryClaim {
  eventId: string;
  consumer: string;
  owner: string;
  token: string;
  nowMs: number;
  leaseMs: number;
}

export interface DeliveryConfirmation {
  eventId: string;
  consumer: string;
  owner: string;
  token: string;
  processedAt: string;
}

export interface DeliveryFailure {
  eventId: string;
  consumer: string;
  owner: string;
  token: string;
  nowMs: number;
  nextAttemptMs: number;
  error: string;
  maxAttempts: number;
}

/** Contrato mínimo que puede implementar memoria o PostgreSQL. */
export interface EventDeliveryStore {
  registerEvent(event: KernelEvent): Promise<void>;
  getEvent(eventId: string): Promise<KernelEvent | undefined>;
  listEvents(): Promise<readonly KernelEvent[]>;
  get(eventId: string, consumer: string): Promise<EventDelivery | undefined>;
  claim(input: DeliveryClaim): Promise<EventDelivery | undefined>;
  confirm(input: DeliveryConfirmation): Promise<boolean>;
  fail(input: DeliveryFailure): Promise<DeliveryFailureOutcome>;
  recoverExpired(nowMs: number): Promise<number>;
  pending(eventId?: string): Promise<readonly EventDelivery[]>;
  list(eventId?: string): Promise<readonly EventDelivery[]>;
}

export class EventBusError extends Error {
  override readonly name = 'EventBusError';
}

const nonempty = (value: string): boolean => value.trim().length > 0;
const nowIso = (): string => new Date().toISOString();
const fingerprint = (event: KernelEvent): string => canonicalJson(event as unknown as JsonValue);

export class MemoryEventDeliveryStore implements EventDeliveryStore {
  private readonly events = new Map<string, { event: KernelEvent; fingerprint: string }>();
  private readonly deliveries = new Map<string, EventDelivery>();

  async registerEvent(event: KernelEvent): Promise<void> {
    const current = this.events.get(event.eventId);
    if (current && current.fingerprint !== fingerprint(event)) {
      throw new EventBusError(`eventId reutilizado con contenido distinto: ${event.eventId}`);
    }
    if (!current) this.events.set(event.eventId, { event, fingerprint: fingerprint(event) });
  }

  async getEvent(eventId: string): Promise<KernelEvent | undefined> {
    return this.events.get(eventId)?.event;
  }

  async listEvents(): Promise<readonly KernelEvent[]> {
    return [...this.events.values()].map(({ event }) => event);
  }

  async get(eventId: string, consumer: string): Promise<EventDelivery | undefined> {
    const delivery = this.deliveries.get(this.key(eventId, consumer));
    return delivery ? { ...delivery } : undefined;
  }

  async claim(input: DeliveryClaim): Promise<EventDelivery | undefined> {
    const event = await this.getEvent(input.eventId);
    if (!event) throw new EventBusError(`evento no registrado: ${input.eventId}`);
    const key = this.key(input.eventId, input.consumer);
    const previous = this.deliveries.get(key);
    if (previous?.state === 'PROCESSED' || previous?.state === 'DEAD_LETTER') return undefined;
    if (previous?.state === 'CLAIMED' && (previous.leaseUntilMs ?? 0) > input.nowMs)
      return undefined;
    if (previous && previous.nextAttemptMs > input.nowMs) return undefined;
    const claimed: EventDelivery = {
      eventId: input.eventId,
      consumer: input.consumer,
      state: 'CLAIMED',
      attempts: (previous?.attempts ?? 0) + 1,
      leaseOwner: input.owner,
      leaseToken: input.token,
      leaseUntilMs: input.nowMs + input.leaseMs,
      nextAttemptMs: input.nowMs,
      createdAt: previous?.createdAt ?? nowIso(),
      updatedAt: nowIso(),
      ...(previous?.lastError ? { lastError: previous.lastError } : {}),
    };
    this.deliveries.set(key, claimed);
    return { ...claimed };
  }

  async confirm(input: DeliveryConfirmation): Promise<boolean> {
    const key = this.key(input.eventId, input.consumer);
    const current = this.deliveries.get(key);
    if (
      current?.state !== 'CLAIMED' ||
      current.leaseOwner !== input.owner ||
      current.leaseToken !== input.token
    )
      return false;
    const {
      leaseOwner: _owner,
      leaseToken: _token,
      leaseUntilMs: _until,
      ...withoutLease
    } = current;
    const processed: EventDelivery = {
      ...withoutLease,
      state: 'PROCESSED',
      processedAt: input.processedAt,
      updatedAt: nowIso(),
    };
    this.deliveries.set(key, processed);
    return true;
  }

  async fail(input: DeliveryFailure): Promise<DeliveryFailureOutcome> {
    const key = this.key(input.eventId, input.consumer);
    const current = this.deliveries.get(key);
    if (
      current?.state !== 'CLAIMED' ||
      current.leaseOwner !== input.owner ||
      current.leaseToken !== input.token
    )
      return 'LOST';
    const dead = current.attempts >= input.maxAttempts;
    const {
      leaseOwner: _owner,
      leaseToken: _token,
      leaseUntilMs: _until,
      ...withoutLease
    } = current;
    const failed: EventDelivery = {
      ...withoutLease,
      state: dead ? 'DEAD_LETTER' : 'FAILED',
      nextAttemptMs: dead ? input.nowMs : input.nextAttemptMs,
      updatedAt: nowIso(),
      lastError: input.error,
    };
    this.deliveries.set(key, failed);
    return dead ? 'DEAD_LETTER' : 'RETRY';
  }

  async recoverExpired(nowMs: number): Promise<number> {
    let recovered = 0;
    for (const [key, current] of this.deliveries) {
      if (current.state !== 'CLAIMED' || (current.leaseUntilMs ?? 0) > nowMs) continue;
      const {
        leaseOwner: _owner,
        leaseToken: _token,
        leaseUntilMs: _until,
        ...withoutLease
      } = current;
      this.deliveries.set(key, {
        ...withoutLease,
        state: 'FAILED',
        updatedAt: nowIso(),
        lastError: 'lease expirado',
      });
      recovered += 1;
    }
    return recovered;
  }

  async pending(eventId?: string): Promise<readonly EventDelivery[]> {
    return this.list(eventId).then((items) =>
      items.filter(
        (item) => item.state === 'PENDING' || item.state === 'FAILED' || item.state === 'CLAIMED',
      ),
    );
  }

  async list(eventId?: string): Promise<readonly EventDelivery[]> {
    return [...this.deliveries.values()]
      .filter((item) => eventId === undefined || item.eventId === eventId)
      .map((item) => ({ ...item }));
  }

  private key(eventId: string, consumer: string): string {
    return `${eventId}\u0000${consumer}`;
  }
}

interface RegisteredSchema {
  validator: EventValidator<unknown>;
}

export class EventBus {
  private readonly schemas = new Map<string, RegisteredSchema>();
  private readonly handlers = new Map<string, Array<{ consumer: string; handler: EventHandler }>>();
  private readonly history = new Map<string, KernelEvent>();
  private sequence = 0;

  constructor(
    private readonly deliveryStore: EventDeliveryStore = new MemoryEventDeliveryStore(),
    private readonly owner = 'kernel-local',
  ) {}

  registerSchema<P>(type: string, version: number, validator: EventValidator<P>): void {
    if (!nonempty(type) || !Number.isSafeInteger(version) || version < 1)
      throw new EventBusError('schema de evento inválido');
    const key = `${type}@${version}`;
    if (this.schemas.has(key)) throw new EventBusError(`schema duplicado: ${key}`);
    this.schemas.set(key, { validator: validator as EventValidator<unknown> });
  }

  subscribe(type: string, consumer: string, handler: EventHandler): void {
    if (!nonempty(type) || !nonempty(consumer)) throw new EventBusError('suscripción inválida');
    const list = this.handlers.get(type) ?? [];
    if (list.some((item) => item.consumer === consumer))
      throw new EventBusError(`consumidor duplicado: ${consumer}`);
    list.push({ consumer, handler });
    this.handlers.set(type, list);
  }

  async restore(): Promise<void> {
    for (const event of await this.deliveryStore.listEvents()) {
      this.validate(event);
      this.history.set(event.eventId, event);
    }
  }

  async publish<P>(event: KernelEvent<P>): Promise<number> {
    this.validate(event);
    const existing =
      this.history.get(event.eventId) ?? (await this.deliveryStore.getEvent(event.eventId));
    if (existing && fingerprint(existing) !== fingerprint(event))
      throw new EventBusError(`eventId reutilizado con contenido distinto: ${event.eventId}`);
    await this.deliveryStore.registerEvent(event);
    this.history.set(event.eventId, event);
    if (!existing) this.sequence += 1;
    return this.deliver(event);
  }

  private validate(event: KernelEvent): void {
    if (
      !nonempty(event.eventId) ||
      !nonempty(event.type) ||
      !Number.isSafeInteger(event.version) ||
      event.version < 1 ||
      !nonempty(event.aggregateId) ||
      !Number.isSafeInteger(event.aggregateVersion) ||
      event.aggregateVersion < 1 ||
      !nonempty(event.occurredAt) ||
      !nonempty(event.correlationId) ||
      !nonempty(event.producer)
    )
      throw new EventBusError('envelope incompleto');
    const schema = this.schemas.get(`${event.type}@${event.version}`);
    if (!schema || !schema.validator(event.payload))
      throw new EventBusError(`payload inválido o schema ausente: ${event.type}@${event.version}`);
  }

  private async deliver(event: KernelEvent): Promise<number> {
    let delivered = 0;
    const failures: Error[] = [];
    for (const { consumer, handler } of this.handlers.get(event.type) ?? []) {
      const token = `${this.owner}-${++this.sequence}`;
      const claim = await this.deliveryStore.claim({
        eventId: event.eventId,
        consumer,
        owner: this.owner,
        token,
        nowMs: Date.now(),
        leaseMs: 30_000,
      });
      if (!claim) continue;
      try {
        await handler(event);
        if (
          !(await this.deliveryStore.confirm({
            eventId: event.eventId,
            consumer,
            owner: this.owner,
            token,
            processedAt: nowIso(),
          }))
        )
          throw new EventBusError(`fencing rechazó la confirmación de ${consumer}`);
        delivered += 1;
      } catch (error) {
        const failure = error instanceof Error ? error : new Error(String(error));
        await this.deliveryStore.fail({
          eventId: event.eventId,
          consumer,
          owner: this.owner,
          token,
          nowMs: Date.now(),
          nextAttemptMs: Date.now() + 1_000,
          error: failure.message,
          maxAttempts: 5,
        });
        failures.push(new EventBusError(`falló el consumidor ${consumer}: ${failure.message}`));
      }
    }
    if (failures.length > 0)
      throw new AggregateError(
        failures,
        `fallaron ${failures.length} entregas: ${failures.map((failure) => failure.message).join('; ')}`,
      );
    return delivered;
  }

  events(): readonly KernelEvent[] {
    return [...this.history.values()];
  }
  async deliveries(eventId?: string): Promise<readonly EventDelivery[]> {
    return this.deliveryStore.list(eventId);
  }
  async deliveredCount(consumer: string): Promise<number> {
    return (await this.deliveryStore.list()).filter(
      (delivery) => delivery.consumer === consumer && delivery.state === 'PROCESSED',
    ).length;
  }
  nextEventId(prefix = 'evt'): string {
    this.sequence += 1;
    return `${prefix}-${this.sequence}`;
  }
}

export type { SqlClient };
