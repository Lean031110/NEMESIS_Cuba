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

export interface EventDelivery {
  eventId: string;
  consumer: string;
  state: DeliveryState;
  attempts: number;
  claimedAt?: string;
  processedAt?: string;
  lastError?: string;
}

export interface EventDeliveryStore {
  get(eventId: string, consumer: string): EventDelivery | undefined;
  save(delivery: EventDelivery): void;
  list(eventId?: string): readonly EventDelivery[];
}

export class EventBusError extends Error {
  override readonly name = 'EventBusError';
}

const nonempty = (value: string): boolean => value.trim().length > 0;
const now = (): string => new Date().toISOString();

export class MemoryEventDeliveryStore implements EventDeliveryStore {
  private readonly data = new Map<string, EventDelivery>();

  get(eventId: string, consumer: string): EventDelivery | undefined {
    const delivery = this.data.get(`${eventId}\u0000${consumer}`);
    return delivery ? { ...delivery } : undefined;
  }

  save(delivery: EventDelivery): void {
    this.data.set(`${delivery.eventId}\u0000${delivery.consumer}`, { ...delivery });
  }

  list(eventId?: string): readonly EventDelivery[] {
    return [...this.data.values()]
      .filter((delivery) => eventId === undefined || delivery.eventId === eventId)
      .map((delivery) => ({ ...delivery }));
  }
}

interface RegisteredSchema {
  type: string;
  version: number;
  validator: EventValidator<unknown>;
}

function eventFingerprint(event: KernelEvent): string {
  return JSON.stringify({
    eventId: event.eventId,
    type: event.type,
    version: event.version,
    aggregateId: event.aggregateId,
    aggregateVersion: event.aggregateVersion,
    occurredAt: event.occurredAt,
    correlationId: event.correlationId,
    causationId: event.causationId,
    producer: event.producer,
    visibility: event.visibility,
    payload: event.payload,
  });
}

/**
 * Bus local del Kernel. El historial del evento es independiente del recibo de
 * cada consumidor; el EventDeliveryStore puede sustituirse por PostgreSQL.
 */
export class EventBus {
  private readonly schemas = new Map<string, RegisteredSchema>();
  private readonly handlers = new Map<string, Array<{ consumer: string; handler: EventHandler }>>();
  private readonly history = new Map<string, { event: KernelEvent; fingerprint: string }>();
  private readonly historyOrder: KernelEvent[] = [];
  private readonly deliveryStore: EventDeliveryStore;
  private sequence = 0;

  constructor(deliveryStore: EventDeliveryStore = new MemoryEventDeliveryStore()) {
    this.deliveryStore = deliveryStore;
  }

  registerSchema<P>(type: string, version: number, validator: EventValidator<P>): void {
    if (!nonempty(type) || !Number.isSafeInteger(version) || version < 1) {
      throw new EventBusError('schema de evento inválido');
    }
    const key = `${type}@${version}`;
    if (this.schemas.has(key)) throw new EventBusError(`schema duplicado: ${key}`);
    this.schemas.set(key, { type, version, validator: validator as EventValidator<unknown> });
  }

  subscribe(type: string, consumer: string, handler: EventHandler): void {
    if (!nonempty(type) || !nonempty(consumer)) throw new EventBusError('suscripción inválida');
    const list = this.handlers.get(type) ?? [];
    if (list.some((item) => item.consumer === consumer)) {
      throw new EventBusError(`consumidor duplicado: ${consumer}`);
    }
    list.push({ consumer, handler });
    this.handlers.set(type, list);
  }

  async publish<P>(event: KernelEvent<P>): Promise<number> {
    this.validateEnvelope(event);
    this.validatePayload(event);
    const existing = this.history.get(event.eventId);
    if (existing) {
      if (existing.fingerprint !== eventFingerprint(event)) {
        throw new EventBusError(`eventId reutilizado con contenido distinto: ${event.eventId}`);
      }
      return this.deliver(existing.event);
    }

    // Persistir el hecho antes de entregar a cualquier consumidor.
    this.history.set(event.eventId, { event, fingerprint: eventFingerprint(event) });
    this.historyOrder.push(event);
    return this.deliver(event);
  }

  private validateEnvelope(event: KernelEvent): void {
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
    ) {
      throw new EventBusError('envelope incompleto');
    }
  }

  private validatePayload(event: KernelEvent): void {
    const schema = this.schemas.get(`${event.type}@${event.version}`);
    if (!schema || !schema.validator(event.payload)) {
      throw new EventBusError(`payload inválido o schema ausente: ${event.type}@${event.version}`);
    }
  }

  private async deliver(event: KernelEvent): Promise<number> {
    let delivered = 0;
    const failures: Error[] = [];
    for (const { consumer, handler } of this.handlers.get(event.type) ?? []) {
      const previous = this.deliveryStore.get(event.eventId, consumer);
      if (previous?.state === 'PROCESSED') continue;
      if (previous?.state === 'DEAD_LETTER') continue;
      const claimed: EventDelivery = {
        eventId: event.eventId,
        consumer,
        state: 'CLAIMED',
        attempts: (previous?.attempts ?? 0) + 1,
        claimedAt: now(),
      };
      this.deliveryStore.save(claimed);
      try {
        await handler(event);
        this.deliveryStore.save({
          ...claimed,
          state: 'PROCESSED',
          processedAt: now(),
        });
        delivered += 1;
      } catch (error) {
        const failure = error instanceof Error ? error : new Error(String(error));
        this.deliveryStore.save({
          ...claimed,
          state: 'FAILED',
          lastError: failure.message,
        });
        failures.push(new EventBusError(`falló el consumidor ${consumer}: ${failure.message}`));
      }
    }
    if (failures.length > 0) {
      throw new AggregateError(
        failures,
        `fallaron ${failures.length} entregas: ${failures.map((failure) => failure.message).join('; ')}`,
      );
    }
    return delivered;
  }

  events(): readonly KernelEvent[] {
    return this.historyOrder;
  }

  deliveries(eventId?: string): readonly EventDelivery[] {
    return this.deliveryStore.list(eventId);
  }

  deliveredCount(consumer: string): number {
    return this.deliveryStore
      .list()
      .filter((delivery) => delivery.consumer === consumer && delivery.state === 'PROCESSED')
      .length;
  }

  nextEventId(prefix = 'evt'): string {
    this.sequence += 1;
    return `${prefix}-${this.sequence}`;
  }
}
