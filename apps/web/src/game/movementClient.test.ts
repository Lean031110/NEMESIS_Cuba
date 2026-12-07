import { describe, expect, it } from 'vitest';
import {
  AuthoritativeMovementClient,
  type AuthoritativeState,
  type MoveApiResult,
  type MovementApi,
} from './movementClient';

function state(overrides: Partial<AuthoritativeState> = {}): AuthoritativeState {
  return {
    worldId: 'test-zone-01',
    playerId: 'player-1',
    x: 2_000,
    y: 2_000,
    facing: 'south',
    version: 1,
    sequence: 0,
    updatedAtMs: 1_000,
    ...overrides,
  };
}

class FakeApi implements MovementApi {
  current: AuthoritativeState = state();
  readonly calls: { direction: string; sequence: number; expectedVersion: number; key: string }[] =
    [];
  moveResult: MoveApiResult = {
    kind: 'ok',
    state: state({ version: 2, sequence: 1, x: 3_500 }),
    replayed: false,
  };
  syncCalls = 0;

  async getState(): Promise<AuthoritativeState> {
    this.syncCalls += 1;
    return this.current;
  }

  async move(input: {
    direction: 'north' | 'south' | 'east' | 'west';
    sequence: number;
    expectedVersion: number;
    idempotencyKey: string;
  }): Promise<MoveApiResult> {
    this.calls.push({
      direction: input.direction,
      sequence: input.sequence,
      expectedVersion: input.expectedVersion,
      key: input.idempotencyKey,
    });
    if (this.moveResult.kind === 'ok') {
      this.current = this.moveResult.state;
    }
    return this.moveResult;
  }
}

function client(api: FakeApi, events: string[] = []) {
  let key = 0;
  return new AuthoritativeMovementClient({
    api,
    keyFactory: (sequence) => `key-${sequence}-${++key}`,
    onState: (next) => events.push(`state:v${next.version}`),
    onConflict: (reason, next) => events.push(`conflict:${reason}:v${next.version}`),
    onRejected: (reason) => events.push(`rejected:${reason}`),
    onTransportError: (message) => events.push(`transport:${message}`),
  });
}

describe('web — cliente de movimiento autoritativo', () => {
  it('solo muestra el estado que confirma el servidor', async () => {
    const api = new FakeApi();
    const subject = client(api);

    const synced = await subject.sync();

    expect(synced?.x).toBe(2_000);
    expect(subject.state?.version).toBe(1);
  });

  it('envía intención con versión, secuencia y clave, sin posición', async () => {
    const api = new FakeApi();
    const subject = client(api);
    await subject.sync();

    await subject.intend('east');

    expect(api.calls).toEqual([
      { direction: 'east', sequence: 1, expectedVersion: 1, key: 'key-1-1' },
    ]);
    expect(subject.state).toMatchObject({ x: 3_500, version: 2, sequence: 1 });
  });

  it('sin identidad no mueve la posición mostrada', async () => {
    const api = new FakeApi();
    const events: string[] = [];
    const subject = client(api, events);
    await subject.sync();
    api.moveResult = { kind: 'unauthenticated' };

    await subject.intend('east');

    expect(subject.state?.x).toBe(2_000);
    expect(subject.state?.version).toBe(1);
    expect(events).toContain('rejected:unauthenticated');
  });

  it('una intención inválida no cambia la posición confirmada', async () => {
    const api = new FakeApi();
    const subject = client(api);
    await subject.sync();
    api.moveResult = { kind: 'invalid', reason: 'blocked' };

    await subject.intend('east');

    expect(subject.state).toMatchObject({ x: 2_000, version: 1 });
  });

  it('un conflicto reconciliación con el estado del servidor', async () => {
    const api = new FakeApi();
    const events: string[] = [];
    const subject = client(api, events);
    await subject.sync();
    api.current = state({ version: 5, sequence: 4, x: 9_000 });
    api.moveResult = {
      kind: 'conflict',
      reason: 'version',
      state: state({ version: 5, sequence: 4, x: 9_000 }),
    };

    await subject.intend('east');

    expect(events).toContain('conflict:version:v5');
    expect(subject.state).toMatchObject({ version: 5, sequence: 4, x: 9_000 });
    expect(api.syncCalls).toBeGreaterThanOrEqual(2);
  });

  it('un error de transporte no confirma ni inventa posición', async () => {
    const api = new FakeApi();
    const events: string[] = [];
    const subject = client(api, events);
    await subject.sync();
    api.moveResult = { kind: 'transport', message: 'sin red' };

    await subject.intend('south');

    expect(events.some((event) => event.startsWith('transport:'))).toBe(true);
    expect(subject.state?.y).toBe(2_000);
  });

  it('descarta la intención si aún no hay estado confirmado', async () => {
    const api = new FakeApi();

    const subject = client(api);
    await subject.intend('east');

    expect(api.calls).toHaveLength(0);
  });

  it('dispose cancela y deja de procesar la cola', async () => {
    const api = new FakeApi();
    const subject = client(api);
    await subject.sync();
    subject.dispose();

    await subject.intend('east');
    await subject.intend('south');

    expect(api.calls).toHaveLength(0);
    expect(subject.state?.version).toBe(1);
  });
});
