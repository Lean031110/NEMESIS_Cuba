import { EventBus, type KernelEvent } from './eventBus.js';

export const TEST_ONLY_CAUSAL_LAB = true as const;

export type CausalDomain =
  'energy' | 'factory' | 'inventory' | 'market' | 'home' | 'indicators' | 'government';

export interface CausalLabState {
  energy: 'OUTAGE';
  factory: 'REDUCED';
  inventory: number;
  marketPrice: number;
  homeComfort: number;
  territorialOutages: number;
  governmentAction: 'RESPONSE_OPENED';
}

export interface CausalLabResult {
  state: CausalLabState;
  events: readonly KernelEvent[];
  causalChain: readonly string[];
}

export class CausalLabError extends Error {
  override readonly name = 'CausalLabError';
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** TEST_ONLY: cola acotada para demostrar saturación y recuperación de consumidores. */
export class TestOnlyConsumerQueue<T> {
  private readonly values: T[] = [];
  private available = true;

  constructor(private readonly capacity: number) {
    if (!Number.isSafeInteger(capacity) || capacity < 1) {
      throw new CausalLabError('capacidad de cola inválida');
    }
  }

  setAvailable(available: boolean): void {
    this.available = available;
  }

  enqueue(value: T): void {
    if (!this.available) throw new CausalLabError('consumidor caído');
    if (this.values.length >= this.capacity) throw new CausalLabError('cola saturada');
    this.values.push(value);
  }

  drain(): T[] {
    if (!this.available) throw new CausalLabError('consumidor caído');
    return this.values.splice(0);
  }

  get size(): number {
    return this.values.length;
  }
}

/** TEST_ONLY: demostración determinista del flujo causal entre módulos del mundo. */
export async function runTestOnlyCausalScenario(): Promise<CausalLabResult> {
  const bus = new EventBus();
  const state: CausalLabState = {
    energy: 'OUTAGE',
    factory: 'REDUCED',
    inventory: 0,
    marketPrice: 0,
    homeComfort: 100,
    territorialOutages: 0,
    governmentAction: 'RESPONSE_OPENED',
  };
  let eventNumber = 0;
  const next = (
    type: string,
    aggregateId: string,
    causationId: string | null,
    payload: unknown,
    producer: CausalDomain,
  ): KernelEvent => ({
    eventId: `causal-${++eventNumber}`,
    type,
    version: 1,
    aggregateId,
    aggregateVersion: 1,
    occurredAt: '2026-12-07T12:00:00.000Z',
    correlationId: 'TEST_ONLY-causal-scenario',
    causationId,
    producer,
    visibility: 'internal',
    payload,
  });
  const register = (type: string): void => bus.registerSchema(type, 1, isRecord);
  const publish = async (event: KernelEvent): Promise<void> => {
    await bus.publish(event);
  };

  for (const type of [
    'energy.outage.started',
    'factory.production.reduced',
    'inventory.stock.updated',
    'market.price.updated',
    'home.comfort.changed',
    'indicators.outage.counted',
    'government.response.opened',
  ])
    register(type);

  bus.subscribe('energy.outage.started', 'factory', async (event) => {
    await publish(
      next(
        'factory.production.reduced',
        'factory:test',
        event.eventId,
        { output: 'reduced' },
        'factory',
      ),
    );
  });
  bus.subscribe('factory.production.reduced', 'inventory', async (event) => {
    state.inventory = 1;
    await publish(
      next('inventory.stock.updated', 'inventory:test', event.eventId, { stock: 1 }, 'inventory'),
    );
  });
  bus.subscribe('inventory.stock.updated', 'market', async (event) => {
    state.marketPrice = 12;
    await publish(
      next('market.price.updated', 'market:test', event.eventId, { price: 12 }, 'market'),
    );
  });
  bus.subscribe('market.price.updated', 'home', async (event) => {
    state.homeComfort = 80;
    await publish(
      next('home.comfort.changed', 'home:test', event.eventId, { comfort: 80 }, 'home'),
    );
  });
  bus.subscribe('home.comfort.changed', 'indicators', async (event) => {
    state.territorialOutages += 1;
    await publish(
      next(
        'indicators.outage.counted',
        'territory:test',
        event.eventId,
        { outages: 1 },
        'indicators',
      ),
    );
  });
  bus.subscribe('indicators.outage.counted', 'government', async (event) => {
    await publish(
      next(
        'government.response.opened',
        'government:test',
        event.eventId,
        { action: 'RESPONSE_OPENED' },
        'government',
      ),
    );
  });

  await publish(next('energy.outage.started', 'region:test', null, { region: 'test' }, 'energy'));
  return {
    state,
    events: bus.events(),
    causalChain: bus.events().map((event) => `${event.type}<-${event.causationId ?? 'root'}`),
  };
}
