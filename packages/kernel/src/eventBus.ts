export type EventVisibility = 'public' | 'player' | 'admin' | 'internal';
export interface KernelEvent<P = unknown> { eventId: string; type: string; version: number; aggregateId: string; aggregateVersion: number; occurredAt: string; correlationId: string; causationId: string | null; producer: string; visibility: EventVisibility; payload: P }
export type EventValidator<P> = (payload: unknown) => payload is P;
export type EventHandler = (event: KernelEvent) => void | Promise<void>;
export class EventBusError extends Error { override readonly name = 'EventBusError' }
const nonempty = (value: string) => value.trim().length > 0;

export class EventBus {
  private readonly schemas = new Map<string, EventValidator<unknown>>();
  private readonly handlers = new Map<string, Array<{ consumer: string; handler: EventHandler }>>();
  private readonly delivered = new Map<string, Set<string>>();
  private readonly history: KernelEvent[] = [];
  private sequence = 0;
  registerSchema<P>(type: string, version: number, validator: EventValidator<P>): void { if (!nonempty(type) || !Number.isSafeInteger(version) || version < 1) throw new EventBusError('schema de evento inválido'); const key = `${type}@${version}`; if (this.schemas.has(key)) throw new EventBusError(`schema duplicado: ${key}`); this.schemas.set(key, validator as EventValidator<unknown>); }
  subscribe(type: string, consumer: string, handler: EventHandler): void { if (!nonempty(type) || !nonempty(consumer)) throw new EventBusError('suscripción inválida'); const list = this.handlers.get(type) ?? []; if (list.some((item) => item.consumer === consumer)) throw new EventBusError(`consumidor duplicado: ${consumer}`); list.push({ consumer, handler }); this.handlers.set(type, list); }
  async publish<P>(event: KernelEvent<P>): Promise<number> { if (!nonempty(event.eventId) || !nonempty(event.type) || !nonempty(event.aggregateId) || !nonempty(event.producer) || !nonempty(event.correlationId)) throw new EventBusError('envelope incompleto'); const validator = this.schemas.get(`${event.type}@${event.version}`); if (!validator || !validator(event.payload)) throw new EventBusError(`payload inválido o schema ausente: ${event.type}@${event.version}`); if (this.history.some((item) => item.eventId === event.eventId)) return 0; this.history.push(event); let delivered = 0; for (const { consumer, handler } of this.handlers.get(event.type) ?? []) { const seen = this.delivered.get(consumer) ?? new Set<string>(); if (seen.has(event.eventId)) continue; await handler(event); seen.add(event.eventId); this.delivered.set(consumer, seen); delivered += 1; } this.sequence += 1; return delivered; }
  events(): readonly KernelEvent[] { return this.history }
  deliveredCount(consumer: string): number { return this.delivered.get(consumer)?.size ?? 0 }
  nextEventId(prefix = 'evt'): string { this.sequence += 1; return `${prefix}-${this.sequence}` }
}
