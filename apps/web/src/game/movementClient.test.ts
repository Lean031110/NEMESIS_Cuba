import { describe, expect, it } from 'vitest';
import {
  AuthoritativeMovementClient,
  type AuthoritativeState,
  type MoveApiResult,
  type MovementApi,
  type MovementDirection,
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

interface Call {
  direction: MovementDirection;
  sequence: number;
  expectedVersion: number;
  key: string;
}

/**
 * Servidor simulado con la misma semántica que PostgreSQL: versión optimista,
 * secuencias contiguas e idempotencia por clave. Permite inyectar latencia,
 * fallos de transporte y movimientos de otra sesión.
 */
class SimServer implements MovementApi {
  state: AuthoritativeState = state();
  calls: Call[] = [];
  records = new Map<string, { hash: string; result: AuthoritativeState }>();
  failures = 0;
  failAfterApply = false;
  rejectMove: string | null = null;
  rejectDestination: string | null = null;
  destFailAfterApply = false;
  destRecords = new Map<string, { hash: string; result: AuthoritativeState }>();
  gate: Promise<void> | null = null;
  destGate: Promise<void> | null = null;
  cancelGate: Promise<void> | null = null;
  destCalls: {
    x: number;
    y: number;
    sequence: number;
    expectedVersion: number;
    key: string;
  }[] = [];
  cancelCalls: { sequence: number; expectedVersion: number; key: string }[] = [];
  routeCounter = 0;
  travel?: MovementApi['travel'];
  enterInterior?: MovementApi['enterInterior'];
  exitInterior?: MovementApi['exitInterior'];

  async getState(): Promise<AuthoritativeState> {
    return this.state;
  }

  /** Otra sesión (o el mundo) avanza el estado sin pasar por este cliente. */
  advanceElsewhere(): void {
    this.state = {
      ...this.state,
      x: this.state.x + 500,
      version: this.state.version + 1,
      sequence: this.state.sequence + 1,
    };
  }

  async move(input: {
    direction: MovementDirection;
    sequence: number;
    expectedVersion: number;
    idempotencyKey: string;
    signal: AbortSignal;
  }): Promise<MoveApiResult> {
    this.calls.push({
      direction: input.direction,
      sequence: input.sequence,
      expectedVersion: input.expectedVersion,
      key: input.idempotencyKey,
    });
    if (this.gate !== null) {
      await this.gate;
    }
    if (input.signal.aborted) {
      return { kind: 'transport', message: 'aborted' };
    }
    if (this.failures > 0) {
      this.failures -= 1;
      return { kind: 'transport', message: 'timeout de red' };
    }
    if (this.rejectMove !== null) {
      return { kind: 'invalid', reason: this.rejectMove };
    }

    const hash = JSON.stringify([input.direction, input.sequence, input.expectedVersion]);
    const stored = this.records.get(input.idempotencyKey);
    if (stored !== undefined) {
      if (stored.hash === hash) {
        return { kind: 'ok', state: stored.result, replayed: true };
      }
      return { kind: 'idempotency_conflict' };
    }
    if (input.expectedVersion !== this.state.version) {
      return { kind: 'conflict', reason: 'version', state: this.state };
    }
    if (input.sequence !== this.state.sequence + 1) {
      return { kind: 'conflict', reason: 'sequence', state: this.state };
    }

    const next: AuthoritativeState = {
      ...this.state,
      x: this.state.x + 100,
      facing: input.direction,
      version: this.state.version + 1,
      sequence: input.sequence,
    };
    this.state = next;
    this.records.set(input.idempotencyKey, { hash, result: next });

    if (this.failAfterApply) {
      // El servidor confirmó, pero la respuesta se pierde por el camino.
      this.failAfterApply = false;
      return { kind: 'transport', message: 'la respuesta se perdió' };
    }
    return { kind: 'ok', state: next, replayed: false };
  }

  /** Mismo contrato que el servidor: versión, secuencia y ruta persistida. */
  async setDestination(input: {
    destination: { x: number; y: number };
    sequence: number;
    expectedVersion: number;
    idempotencyKey: string;
    signal: AbortSignal;
  }): Promise<MoveApiResult> {
    this.destCalls.push({
      x: input.destination.x,
      y: input.destination.y,
      sequence: input.sequence,
      expectedVersion: input.expectedVersion,
      key: input.idempotencyKey,
    });
    if (this.destGate !== null) {
      await this.destGate;
    }
    if (this.failures > 0) {
      this.failures -= 1;
      return { kind: 'transport', message: 'timeout de red' };
    }
    if (this.rejectDestination !== null) {
      return { kind: 'invalid', reason: this.rejectDestination };
    }
    const hash = JSON.stringify([
      input.destination.x,
      input.destination.y,
      input.sequence,
      input.expectedVersion,
    ]);
    const stored = this.destRecords.get(input.idempotencyKey);
    if (stored !== undefined) {
      if (stored.hash === hash) {
        return { kind: 'ok', state: stored.result, replayed: true };
      }
      return { kind: 'idempotency_conflict' };
    }
    if (input.expectedVersion !== this.state.version) {
      return { kind: 'conflict', reason: 'version', state: this.state };
    }
    if (input.sequence !== this.state.sequence + 1) {
      return { kind: 'conflict', reason: 'sequence', state: this.state };
    }
    const next = this.#applyDestination(input);
    this.destRecords.set(input.idempotencyKey, { hash, result: next });
    if (this.destFailAfterApply) {
      // La escritura se confirmó, pero la respuesta no llegó al cliente.
      this.destFailAfterApply = false;
      return { kind: 'transport', message: 'la respuesta se perdió' };
    }
    return { kind: 'ok', state: next, replayed: false };
  }

  #applyDestination(input: {
    destination: { x: number; y: number };
    sequence: number;
    expectedVersion: number;
  }): AuthoritativeState {
    this.routeCounter += 1;
    const length =
      Math.abs(input.destination.x - this.state.x) + Math.abs(input.destination.y - this.state.y);
    const next: AuthoritativeState = {
      ...this.state,
      version: this.state.version + 1,
      sequence: input.sequence,
      route: {
        routeId: `route-${this.routeCounter}`,
        status: 'active',
        destination: input.destination,
        path: [{ x: this.state.x, y: this.state.y }, input.destination],
        routeLength: length,
        travelled: 0,
        remaining: length,
        startedAtMs: this.state.updatedAtMs,
        updatedAtMs: this.state.updatedAtMs,
        arrivedAtMs: null,
      },
    };
    this.state = next;
    return next;
  }

  /** Simula una transacción de destino que se confirma tarde en el servidor. */
  commitDestinationLate(call: {
    x: number;
    y: number;
    sequence: number;
    expectedVersion: number;
    key: string;
  }): void {
    const hash = JSON.stringify([call.x, call.y, call.sequence, call.expectedVersion]);
    const next = this.#applyDestination({
      destination: { x: call.x, y: call.y },
      sequence: call.sequence,
      expectedVersion: call.expectedVersion,
    });
    this.destRecords.set(call.key, { hash, result: next });
  }

  async cancelDestination(input: {
    sequence: number;
    expectedVersion: number;
    idempotencyKey: string;
    signal: AbortSignal;
  }): Promise<MoveApiResult> {
    this.cancelCalls.push({
      sequence: input.sequence,
      expectedVersion: input.expectedVersion,
      key: input.idempotencyKey,
    });
    if (this.cancelGate !== null) {
      await this.cancelGate;
    }
    if (this.failures > 0) {
      this.failures -= 1;
      return { kind: 'transport', message: 'timeout de red' };
    }
    if (input.expectedVersion !== this.state.version) {
      return { kind: 'conflict', reason: 'version', state: this.state };
    }
    if (input.sequence !== this.state.sequence + 1) {
      return { kind: 'conflict', reason: 'sequence', state: this.state };
    }
    const route = this.state.route;
    if (route === undefined || route === null) {
      return { kind: 'ok', state: this.state, replayed: false };
    }
    const next: AuthoritativeState = {
      ...this.state,
      version: this.state.version + 1,
      sequence: input.sequence,
      route: { ...route, status: 'cancelled' },
    };
    this.state = next;
    return { kind: 'ok', state: next, replayed: false };
  }
}

function client(api: SimServer, events: string[] = [], prefix = 'key') {
  let ordinal = 0;
  return new AuthoritativeMovementClient({
    api,
    keyFactory: (value) => {
      ordinal += 1;
      return `${prefix}-${value}-${ordinal}`;
    },
    retryDelayMs: 0,
    onState: (next) => events.push(`state:v${next.version}`),
    onConflict: (reason, next) => events.push(`conflict:${reason}:v${next.version}`),
    onRejected: (reason) => events.push(`rejected:${reason}`),
    onDestinationRejected: (reason) => events.push(`destinationRejected:${reason}`),
    onTransportError: (message) => events.push(`transport:${message}`),
  });
}

describe('web — cliente de movimiento autoritativo', () => {
  it('un paso cardinal rechazado no invalida el destino recién fijado', async () => {
    const api = new SimServer();
    const events: string[] = [];
    const subject = client(api, events);
    await subject.sync();

    api.rejectMove = 'blocked';
    await subject.intend('north');
    expect(events).toContain('rejected:blocked');
    expect(events.some((event) => event.startsWith('destinationRejected:'))).toBe(false);

    api.rejectMove = null;
    await subject.travelTo({ x: 2_600, y: 2_000 });
    expect(subject.state?.route?.status).toBe('active');
    expect(events).not.toContain('destinationRejected:blocked');

    api.rejectDestination = 'blocked';
    await subject.travelTo({ x: 2_900, y: 2_900 });
    expect(events).toContain('destinationRejected:blocked');
  });
  it('solo muestra el estado que confirma el servidor', async () => {
    const api = new SimServer();
    const subject = client(api);

    const synced = await subject.sync();

    expect(synced?.x).toBe(2_000);
    expect(subject.state?.version).toBe(1);
  });

  it('envía intención con versión, secuencia y clave, sin posición', async () => {
    const api = new SimServer();
    const subject = client(api);
    await subject.sync();

    await subject.intend('east');

    expect(api.calls).toEqual([
      { direction: 'east', sequence: 1, expectedVersion: 1, key: 'key-1-1' },
    ]);
    expect(subject.state).toMatchObject({ x: 2_100, version: 2, sequence: 1 });
  });

  it('cinco intenciones rápidas mientras la primera está pendiente usan versiones y secuencias distintas', async () => {
    const api = new SimServer();
    let release!: () => void;
    api.gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const subject = client(api);
    await subject.sync();

    const movements = [
      subject.intend('east'),
      subject.intend('east'),
      subject.intend('east'),
      subject.intend('east'),
      subject.intend('east'),
    ];
    release();
    await Promise.all(movements);

    expect(api.calls).toHaveLength(5);
    expect(api.calls.map((call) => call.sequence)).toEqual([1, 2, 3, 4, 5]);
    expect(api.calls.map((call) => call.expectedVersion)).toEqual([1, 2, 3, 4, 5]);
    expect(new Set(api.calls.map((call) => call.key)).size).toBe(5);
    expect(subject.state).toMatchObject({ version: 6, sequence: 5, x: 2_500 });
  });

  it('una respuesta de red retrasada no adelanta la posición mostrada', async () => {
    const api = new SimServer();
    const subject = client(api);
    await subject.sync();

    let release!: () => void;
    api.gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const pending = subject.intend('east');
    expect(subject.state).toMatchObject({ version: 1, x: 2_000 });
    release();
    await pending;

    expect(subject.state).toMatchObject({ version: 2, x: 2_100 });
  });

  it('un timeout después de la confirmación se reintenta con la misma clave y no mueve dos veces', async () => {
    const api = new SimServer();
    const subject = client(api);
    await subject.sync();
    api.failAfterApply = true;

    await subject.intend('east');

    expect(api.calls).toHaveLength(2);
    expect(api.calls[0]?.key).toBe(api.calls[1]?.key);
    expect(api.calls[1]).toMatchObject({ sequence: 1, expectedVersion: 1 });
    expect(subject.state).toMatchObject({ version: 2, sequence: 1, x: 2_100 });
    expect(api.state).toMatchObject({ version: 2, sequence: 1, x: 2_100 });
  });

  it('agota reintentos, sincroniza y reconoce el comando ya aplicado', async () => {
    const api = new SimServer();
    const subject = client(api);
    await subject.sync();
    api.failAfterApply = true;

    // Sin reintentos de transporte: el cliente debe resolverlo con `sync`.
    const strict = new AuthoritativeMovementClient({
      api,
      keyFactory: (value) => `strict-${value}`,
      retryDelayMs: 0,
      retryLimit: 0,
    });
    await strict.sync();
    await strict.intend('east');

    expect(strict.state).toMatchObject({ version: 2, sequence: 1 });
    expect(strict.pending).toBe(0);
    expect(subject.state).toMatchObject({ version: 1 });
  });

  it('un conflicto de versión reconcilia y reintenta la misma intención', async () => {
    const api = new SimServer();
    const events: string[] = [];
    const subject = client(api, events);
    await subject.sync();
    api.advanceElsewhere();

    await subject.intend('east');

    expect(events).toContain('conflict:version:v2');
    expect(api.calls).toHaveLength(2);
    expect(api.calls[0]?.key).toBe(api.calls[1]?.key);
    expect(api.calls[1]).toMatchObject({ sequence: 2, expectedVersion: 2 });
    expect(subject.state).toMatchObject({ version: 3, sequence: 2 });
  });

  it('dos sesiones simultáneas no pierden la intención perdedora ni repiten secuencia', async () => {
    const api = new SimServer();
    const a = client(api, [], 'session-a');
    const b = client(api, [], 'session-b');
    await a.sync();
    await b.sync();

    await a.intend('east');
    await b.intend('south');

    expect(a.state).toMatchObject({ version: 2, sequence: 1 });
    // La sesión perdedora reconcilia y reintenta la misma intención: no se pierde.
    expect(b.state).toMatchObject({ version: 3, sequence: 2 });
    const bCalls = api.calls.filter((call) => call.key.startsWith('session-b-'));
    expect(bCalls).toHaveLength(2);
    expect(bCalls[0]?.key).toBe(bCalls[1]?.key);
    expect(api.state.sequence).toBe(2);
  });

  it('un conflicto durante una cola conserva las intenciones válidas', async () => {
    const api = new SimServer();
    const subject = client(api);
    await subject.sync();

    let release!: () => void;
    api.gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const first = subject.intend('east');
    const second = subject.intend('east');
    const third = subject.intend('east');
    // Otra sesión mueve el mundo mientras la primera petición está en vuelo.
    api.advanceElsewhere();
    release();
    await Promise.all([first, second, third]);

    expect(api.calls).toHaveLength(4); // 1 conflicto + 3 intenciones aplicadas
    const sequences = api.calls.map((call) => call.sequence);
    expect(new Set(sequences).size).toBe(sequences.length);
    expect(sequences).toEqual([1, 2, 3, 4]);
    expect(subject.pending).toBe(0);
    expect(subject.state?.sequence).toBe(api.state.sequence);
    expect(subject.state?.sequence).toBe(4);
  });

  it('recupera la posición tras volver a sincronizar después de un transporte fallido', async () => {
    const api = new SimServer();
    const events: string[] = [];
    const subject = client(api, events);
    await subject.sync();
    api.failures = 10;
    const strict = new AuthoritativeMovementClient({
      api,
      keyFactory: (value) => `recover-${value}`,
      retryDelayMs: 0,
      retryLimit: 0,
    });
    await strict.sync();
    await strict.intend('east');
    expect(strict.pending).toBe(1);

    api.failures = 0;
    const recovered = await strict.sync();

    expect(recovered).not.toBeNull();
    expect(strict.state?.version).toBe(1);
    expect(api.calls.some((call) => call.key.startsWith('recover-'))).toBe(true);
    expect(strict.state?.x).toBe(subject.state?.x);
  });

  it('sin identidad no mueve la posición mostrada', async () => {
    const api = new SimServer();
    const events: string[] = [];
    const subject = client(api, events);
    await subject.sync();
    api.move = async () => ({ kind: 'unauthenticated' });

    await subject.intend('east');

    expect(subject.state?.x).toBe(2_000);
    expect(subject.state?.version).toBe(1);
    expect(events).toContain('rejected:unauthenticated');
  });

  it('una intención inválida no cambia la posición confirmada', async () => {
    const api = new SimServer();
    const subject = client(api);
    await subject.sync();
    api.move = async () => ({ kind: 'invalid', reason: 'blocked' });

    await subject.intend('east');

    expect(subject.state).toMatchObject({ x: 2_000, version: 1 });
  });

  it('una intención no confirmada se rechaza explícitamente, no en silencio', async () => {
    const api = new SimServer();
    const events: string[] = [];
    const subject = client(api, events);

    await subject.intend('east');

    expect(api.calls).toHaveLength(0);
    expect(events).toContain('rejected:not_synchronized');
  });

  it('una respuesta antigua no reemplaza la posición confirmada', async () => {
    const api = new SimServer();
    const states: AuthoritativeState[] = [];
    const subject = new AuthoritativeMovementClient({
      api,
      keyFactory: (value) => `stale-${value}`,
      onState: (next) => states.push(next),
    });
    await subject.sync();
    await subject.intend('east');
    const newer = subject.state;
    expect(newer).not.toBeNull();
    expect(newer?.version).toBeGreaterThan(1);
    const notified = states.length;

    // Una respuesta retrasada del servidor con la versión anterior llega
    // después de la confirmación nueva.
    api.getState = async () => state({ x: 0, y: 0, version: 1, sequence: 0 });
    const synced = await subject.sync();

    expect(synced).toBe(newer);
    expect(subject.state).toBe(newer);
    expect(states).toHaveLength(notified);
  });

  it('un conflicto con una posición antigua no reemplaza la última confirmada', async () => {
    const api = new SimServer();
    const states: AuthoritativeState[] = [];
    const conflicts: AuthoritativeState[] = [];
    const subject = new AuthoritativeMovementClient({
      api,
      keyFactory: (value) => `stale-conflict-${value}`,
      retryDelayMs: 0,
      maxConflictRetries: 0,
      onState: (next) => states.push(next),
      onConflict: (_reason, next) => conflicts.push(next),
    });
    await subject.sync();
    await subject.intend('east');
    const confirmed = subject.state;
    expect(confirmed).not.toBeNull();
    expect(confirmed?.version).toBe(2);
    const notified = states.length;

    // El servidor responde un conflicto con una versión anterior a la que ya
    // se confirmó (respuesta reordenada por la red).
    api.move = async () => ({
      kind: 'conflict',
      reason: 'version',
      state: state({ x: 0, y: 0, version: 1, sequence: 0 }),
    });
    await subject.intend('north');

    // Ni la pantalla ni el padre reciben la posición antigua: `onConflict`
    // entrega la posición vigente, no la del cuerpo del conflicto.
    expect(subject.state).toBe(confirmed);
    expect(states).toHaveLength(notified);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]).toBe(confirmed);
    expect(conflicts[0]?.version).toBe(2);
  });

  it('travelTo envía el destino con la versión vigente y sustituye intenciones pendientes', async () => {
    const api = new SimServer();
    const sent: { x: number; y: number; sequence: number; expectedVersion: number }[] = [];
    api.setDestination = async (input) => {
      sent.push({
        x: input.destination.x,
        y: input.destination.y,
        sequence: input.sequence,
        expectedVersion: input.expectedVersion,
      });
      return {
        kind: 'ok',
        replayed: false,
        state: state({
          x: input.destination.x,
          y: input.destination.y,
          version: input.expectedVersion + 1,
          sequence: input.sequence,
          route: {
            routeId: '11111111-1111-4111-8111-111111111111',
            status: 'active',
            destination: input.destination,
            path: [
              { x: 2_000, y: 2_000 },
              { x: input.destination.x, y: input.destination.y },
            ],
            routeLength: 500,
            travelled: 0,
            remaining: 500,
            startedAtMs: 1_000,
            updatedAtMs: 1_000,
            arrivedAtMs: null,
          },
        }),
      };
    };
    const subject = client(api);
    await subject.sync();
    await subject.travelTo({ x: 2_500, y: 2_000 });

    expect(sent).toEqual([{ x: 2_500, y: 2_000, sequence: 1, expectedVersion: 1 }]);
    expect(subject.state?.route?.status).toBe('active');
    expect(subject.state?.route?.destination).toEqual({ x: 2_500, y: 2_000 });
  });

  it('travelToMunicipality envía solo código y modo y acepta la zona confirmada', async () => {
    const api = new SimServer();
    const sent: { destination: string; mode: string; sequence: number; expectedVersion: number }[] =
      [];
    const zone = {
      municipalityCode: '3008',
      municipalityName: 'Camagüey',
      sceneId: 'geo-3008',
      contentHash: 'b'.repeat(64),
      sceneVersion: '1',
      width: 7_600,
      height: 6_000,
      spawn: { x: 3_800, y: 3_000 },
      pixelsPerMilliunit: 0.004,
      synthetic: true,
    };
    api.travel = async (input) => {
      sent.push({
        destination: input.destination,
        mode: input.mode,
        sequence: input.sequence,
        expectedVersion: input.expectedVersion,
      });
      return {
        kind: 'ok',
        replayed: false,
        state: state({
          x: zone.spawn.x,
          y: zone.spawn.y,
          version: input.expectedVersion + 1,
          sequence: input.sequence,
          zone,
        }),
      };
    };
    const subject = client(api);
    await subject.sync();
    await expect(subject.travelToMunicipality('3008', 'car')).resolves.toBe(true);

    expect(sent).toEqual([{ destination: '3008', mode: 'car', sequence: 1, expectedVersion: 1 }]);
    expect(subject.state?.zone?.municipalityCode).toBe('3008');
    expect(subject.state?.zone?.sceneId).toBe('geo-3008');
  });

  it('enterInterior y exitInterior envían secuencia y versión y aceptan la zona', async () => {
    const api = new SimServer();
    const calls: { kind: string; sequence: number; expectedVersion: number }[] = [];
    const municipal = {
      municipalityCode: '3008',
      municipalityName: 'Camagüey',
      sceneId: 'geo-3008',
      contentHash: 'b'.repeat(64),
      sceneVersion: '1',
      width: 7_600,
      height: 6_000,
      spawn: { x: 3_800, y: 3_000 },
      pixelsPerMilliunit: 0.004,
      synthetic: true,
    };
    const interior = {
      ...municipal,
      sceneId: 'interior-int-bldg-3008-21',
      width: 28_000,
      height: 22_000,
      spawn: { x: 14_000, y: 17_000 },
      pixelsPerMilliunit: 0.024,
      kind: 'interior' as const,
      interiorId: 'int-bldg-3008-21',
      buildingId: 'bldg-3008-21',
      interiorName: 'Cafetería El Progreso',
      exit: { x: 14_000, y: 20_000 },
    };
    api.state = state({ zone: municipal });
    api.enterInterior = async (input) => {
      calls.push({
        kind: 'enter',
        sequence: input.sequence,
        expectedVersion: input.expectedVersion,
      });
      return {
        kind: 'ok',
        replayed: false,
        state: state({
          x: interior.spawn.x,
          y: interior.spawn.y,
          version: input.expectedVersion + 1,
          sequence: input.sequence,
          zone: interior,
        }),
      };
    };
    api.exitInterior = async (input) => {
      calls.push({
        kind: 'exit',
        sequence: input.sequence,
        expectedVersion: input.expectedVersion,
      });
      return {
        kind: 'ok',
        replayed: false,
        state: state({
          x: 342_000,
          y: 857_000,
          version: input.expectedVersion + 1,
          sequence: input.sequence,
          zone: municipal,
        }),
      };
    };
    const subject = client(api);
    await subject.sync();
    await expect(subject.enterInterior('bldg-3008-21')).resolves.toBe(true);
    expect(subject.state?.zone?.kind).toBe('interior');
    expect(subject.state?.x).toBe(14_000);
    await expect(subject.exitInterior()).resolves.toBe(true);
    expect(subject.state?.zone?.sceneId).toBe('geo-3008');
    expect(subject.state?.x).toBe(342_000);
    expect(calls).toEqual([
      { kind: 'enter', sequence: 1, expectedVersion: 1 },
      { kind: 'exit', sequence: 2, expectedVersion: 2 },
    ]);
  });

  it('refresh acepta el avance derivado aunque la versión no cambie y no retrocede', async () => {
    const route = (travelled: number, updatedAtMs: number) => ({
      routeId: '11111111-1111-4111-8111-111111111111',
      status: 'active' as const,
      destination: { x: 2_600, y: 2_000 },
      path: [
        { x: 2_000, y: 2_000 },
        { x: 2_600, y: 2_000 },
      ],
      routeLength: 600,
      travelled,
      remaining: 600 - travelled,
      startedAtMs: 1_000,
      updatedAtMs,
      arrivedAtMs: null,
    });
    const api = new SimServer();
    const subject = client(api);
    await subject.sync();

    // Consultar la posición no consume versión: solo avanza el progreso.
    api.state = state({ x: 2_300, updatedAtMs: 1_100, route: route(300, 1_100) });
    const advanced = await subject.refresh();
    expect(advanced?.x).toBe(2_300);
    expect(subject.state?.route?.travelled).toBe(300);

    // Una respuesta retrasada con menos progreso no hace retroceder al personaje.
    api.state = state({ x: 2_100, updatedAtMs: 1_050, route: route(100, 1_050) });
    const stale = await subject.refresh();
    expect(stale?.x).toBe(2_300);
    expect(subject.state?.route?.travelled).toBe(300);

    // Una lectura calculada antes del cierre no reabre la ruta cerrada.
    api.state = state({
      x: 2_600,
      updatedAtMs: 1_120,
      route: { ...route(600, 1_120), status: 'cancelled' },
    });
    expect((await subject.refresh())?.route?.status).toBe('cancelled');
    api.state = state({ x: 2_400, updatedAtMs: 1_150, route: route(400, 1_150) });
    const afterCancel = await subject.refresh();
    expect(afterCancel?.route?.status).toBe('cancelled');
    expect(afterCancel?.x).toBe(2_600);
  });

  it('cancelTravel reintenta un conflicto con una clave nueva', async () => {
    const api = new SimServer();
    const keys: string[] = [];
    let attempt = 0;
    api.cancelDestination = async (input) => {
      keys.push(input.idempotencyKey);
      attempt += 1;
      if (attempt === 1) {
        return {
          kind: 'conflict',
          reason: 'version',
          state: state({ version: 2, sequence: 1, x: 2_100 }),
        };
      }
      return {
        kind: 'ok',
        replayed: false,
        state: state({ version: 3, sequence: 2, x: 2_100 }),
      };
    };
    const subject = client(api);
    await subject.sync();
    await subject.cancelTravel();

    expect(keys).toHaveLength(2);
    expect(keys[0]).not.toBe(keys[1]);
    expect(subject.state?.version).toBe(3);
  });

  it('dispose cancela y deja de procesar la cola', async () => {
    const api = new SimServer();
    const subject = client(api);
    await subject.sync();
    subject.dispose();

    await subject.intend('east');
    await subject.intend('south');

    expect(api.calls).toHaveLength(0);
    expect(subject.state?.version).toBe(1);
  });

  const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

  it('un destino espera a la orden cardinal en vuelo y usa la versión que esta deja', async () => {
    const api = new SimServer();
    let release!: () => void;
    api.gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const subject = client(api);
    await subject.sync();

    const cardinal = subject.intend('east');
    await settle();
    const destination = subject.travelTo({ x: 3_000, y: 2_000 });
    await settle();

    // Dos mutaciones no compiten por la misma versión: el destino espera.
    expect(api.calls).toHaveLength(1);
    expect(api.destCalls).toHaveLength(0);

    release();
    await Promise.all([cardinal, destination]);

    expect(api.calls).toHaveLength(1);
    expect(api.destCalls).toHaveLength(1);
    expect(api.destCalls[0]).toMatchObject({ sequence: 2, expectedVersion: 2 });
    expect(subject.state?.version).toBe(3);
    expect(subject.state?.route?.status).toBe('active');
    expect(subject.state?.route?.destination).toEqual({ x: 3_000, y: 2_000 });
    expect(api.state.route?.destination).toEqual({ x: 3_000, y: 2_000 });
  });

  it('un conflicto de la orden cardinal anterior no cancela el destino más reciente', async () => {
    const api = new SimServer();
    let release!: () => void;
    api.gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const subject = client(api);
    await subject.sync();

    const cardinal = subject.intend('east');
    await settle();
    const destination = subject.travelTo({ x: 3_000, y: 2_000 });
    await settle();
    // Otra sesión gana la versión mientras la orden cardinal está en vuelo.
    api.advanceElsewhere();
    release();
    await Promise.all([cardinal, destination]);

    // La intención anterior no se reintenta después del destino.
    expect(api.calls).toHaveLength(1);
    expect(api.destCalls).toHaveLength(1);
    expect(api.destCalls[0]).toMatchObject({ sequence: 2, expectedVersion: 2 });
    expect(api.state.route?.status).toBe('active');
    expect(api.state.route?.destination).toEqual({ x: 3_000, y: 2_000 });
    expect(api.state.sequence).toBe(2);
    expect(subject.state?.route?.destination).toEqual({ x: 3_000, y: 2_000 });
  });

  it('la cancelación espera al destino en vuelo y prevalece sobre él', async () => {
    const api = new SimServer();
    let release!: () => void;
    api.destGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const subject = client(api);
    await subject.sync();

    const destination = subject.travelTo({ x: 3_000, y: 2_000 });
    await settle();
    expect(api.destCalls).toHaveLength(1);
    const cancelled = subject.cancelTravel();

    expect(api.cancelCalls).toHaveLength(0);
    release();
    await Promise.all([destination, cancelled]);

    expect(api.cancelCalls).toHaveLength(1);
    expect(api.cancelCalls[0]).toMatchObject({ sequence: 2, expectedVersion: 2 });
    expect(subject.state?.route?.status).toBe('cancelled');
    expect(api.state.route?.status).toBe('cancelled');
  });

  it('un destino nuevo después de una cancelación en vuelo prevalece', async () => {
    const api = new SimServer();
    const subject = client(api);
    await subject.sync();
    await subject.travelTo({ x: 3_000, y: 2_000 });

    let release!: () => void;
    api.cancelGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const cancelled = subject.cancelTravel();
    await settle();
    expect(api.cancelCalls).toHaveLength(1);

    // El destino llega mientras la cancelación sigue en vuelo.
    const destination = subject.travelTo({ x: 4_000, y: 2_000 });
    release();
    await Promise.all([cancelled, destination]);

    expect(api.cancelCalls).toHaveLength(1);
    expect(api.destCalls).toHaveLength(2);
    expect(api.destCalls[1]).toMatchObject({ expectedVersion: 3, sequence: 3 });
    expect(api.state.route?.status).toBe('active');
    expect(api.state.route?.destination).toEqual({ x: 4_000, y: 2_000 });
  });

  it('dos destinos seguidos sin respuesta solo envían el último', async () => {
    const api = new SimServer();
    const subject = client(api);
    await subject.sync();

    const first = subject.travelTo({ x: 3_000, y: 2_000 });
    const second = subject.travelTo({ x: 4_000, y: 2_000 });
    await Promise.all([first, second]);

    expect(api.destCalls).toHaveLength(1);
    expect(api.destCalls[0]).toMatchObject({ x: 4_000, y: 2_000 });
    expect(subject.state?.route?.destination).toEqual({ x: 4_000, y: 2_000 });
  });

  it('dos destinos con el primero en vuelo se envían en orden y gana el último', async () => {
    const api = new SimServer();
    let release!: () => void;
    api.destGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const subject = client(api);
    await subject.sync();

    const first = subject.travelTo({ x: 3_000, y: 2_000 });
    await settle();
    expect(api.destCalls).toHaveLength(1);
    const second = subject.travelTo({ x: 4_000, y: 2_000 });
    release();
    await Promise.all([first, second]);

    expect(api.destCalls.map((call) => call.x)).toEqual([3_000, 4_000]);
    expect(api.destCalls[1]).toMatchObject({ expectedVersion: 2, sequence: 2 });
    expect(api.state.route?.destination).toEqual({ x: 4_000, y: 2_000 });
  });

  it('un error de transporte del destino se reintenta con la misma clave', async () => {
    const api = new SimServer();
    const subject = client(api);
    await subject.sync();
    api.failures = 1;

    await subject.travelTo({ x: 3_000, y: 2_000 });

    expect(api.destCalls).toHaveLength(2);
    expect(api.destCalls[0]?.key).toBe(api.destCalls[1]?.key);
    expect(api.destCalls[1]).toMatchObject({ expectedVersion: 1, sequence: 1 });
    expect(subject.state?.route?.status).toBe('active');
    expect(api.state.route?.destination).toEqual({ x: 3_000, y: 2_000 });
  });

  it('se recupera de una desconexión y el destino siguiente vuelve a enviarse', async () => {
    const api = new SimServer();
    const events: string[] = [];
    const subject = client(api, events);
    await subject.sync();
    api.failures = 50;

    await subject.travelTo({ x: 3_000, y: 2_000 });

    // Sin respuesta no se inventa estado ni se avanza la versión mostrada.
    expect(subject.state?.version).toBe(1);
    expect(subject.state?.route ?? null).toBeNull();
    expect(events.some((event) => event.startsWith('transport:'))).toBe(true);
    expect(events).toContain('rejected:not_synchronized');

    api.failures = 0;
    const recovered = await subject.sync();
    expect(recovered?.version).toBe(1);
    await subject.travelTo({ x: 4_000, y: 2_000 });

    expect(subject.state?.route?.status).toBe('active');
    expect(subject.state?.route?.destination).toEqual({ x: 4_000, y: 2_000 });
    expect(api.state.route?.destination).toEqual({ x: 4_000, y: 2_000 });
  });

  it('descarta intenciones de una época anterior y no deja la cola colgada', async () => {
    const api = new SimServer();
    const subject = client(api);
    await subject.sync();
    let release!: () => void;
    api.gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const first = subject.intend('east');
    while (api.calls.length === 0) await Promise.resolve();
    // Intenciones encoladas mientras el primer paso sigue en vuelo.
    const staleOne = subject.intend('north');
    const staleTwo = subject.intend('north');
    // La cancelación abre una época nueva; luego llega una intención nueva.
    const cancel = subject.cancelTravel();
    const fresh = subject.intend('south');
    // Queda el comando en vuelo y la única intención nueva.
    expect(subject.pending).toBe(2);
    api.gate = null;
    release();
    await Promise.all([first, staleOne, staleTwo, cancel, fresh]);
    // Las dos órdenes norte de la época anterior no deben enviarse; la sur sí.
    expect(api.calls.map((call) => call.direction)).toEqual(['east', 'south']);
    expect(subject.pending).toBe(0);
    expect(api.state.x).toBe(2_200);
  });

  it('un bombeo con la cola vacía no bloquea las intenciones siguientes', async () => {
    const api = new SimServer();
    const subject = client(api);
    await subject.sync();
    let release!: () => void;
    api.gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const first = subject.intend('east');
    while (api.calls.length === 0) await Promise.resolve();
    // El segundo intent encola mientras el primero está en vuelo: su tarea de
    // serialización llama a #pump con la cola ya vacía.
    const second = subject.intend('south');
    api.gate = null;
    release();
    await Promise.all([first, second]);
    expect(subject.pending).toBe(0);
    // Una intención posterior debe seguir enviándose y no quedarse colgada.
    await subject.intend('west');
    expect(api.calls.map((call) => call.direction)).toEqual(['east', 'south', 'west']);
    expect(subject.pending).toBe(0);
  });

  it('un paso en vuelo con destino en cola: la entrada espera, descarta el destino y confirma que no hay ruta', async () => {
    const api = new SimServer();
    const subject = client(api);
    await subject.sync();
    let release!: () => void;
    api.gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let moveCalls = 0;
    api.move = async () => {
      moveCalls += 1;
      await api.gate;
      return { kind: 'invalid', reason: 'blocked' };
    };
    const step = subject.intend('east');
    while (moveCalls === 0) await Promise.resolve();
    expect(subject.processing).toBe(true);
    expect(subject.pendingWork).toMatchObject({
      manual: 1,
      commandInFlight: true,
      destination: false,
    });
    // El destino queda en cola detrás del paso en vuelo y el paso se rechaza.
    const destination = subject.travelTo({ x: 3_000, y: 2_000 });
    await settle();
    expect(subject.pendingWork.destination).toBe(true);
    expect(subject.hasPendingWork).toBe(true);
    const barrier = subject.settleForInteriorEntry();
    release();
    const [entered] = await Promise.all([barrier, step, destination]);
    expect(entered).toBe(true);
    expect(api.calls).toHaveLength(0);
    expect(api.destCalls).toHaveLength(0);
    expect(api.state.route ?? null).toBeNull();
    expect(subject.state?.route ?? null).toBeNull();
    expect(subject.state).toMatchObject({ x: 2_000, version: 1, sequence: 0 });
    expect(subject.pendingWork).toMatchObject({
      manual: 0,
      commandInFlight: false,
      commandRetained: false,
      destination: false,
    });
    expect(subject.hasPendingWork).toBe(false);
    expect(subject.processing).toBe(false);
  });

  it('la entrada espera un destino en vuelo, lo cancela en el servidor y confirma la ruta inactiva', async () => {
    const api = new SimServer();
    const subject = client(api);
    await subject.sync();
    let release!: () => void;
    api.destGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const destination = subject.travelTo({ x: 3_000, y: 2_000 });
    await settle();
    expect(api.destCalls).toHaveLength(1);
    const first = subject.settleForInteriorEntry();
    const second = subject.settleForInteriorEntry();
    await settle();
    // Mientras el destino sigue en vuelo no se ha cancelado nada.
    expect(api.cancelCalls).toHaveLength(0);
    release();
    await expect(Promise.all([first, second])).resolves.toEqual([true, true]);
    await destination;
    expect(api.destCalls).toHaveLength(1);
    expect(api.cancelCalls).toHaveLength(1);
    expect(subject.state?.route?.status).toBe('cancelled');
    expect(api.state.route?.status).toBe('cancelled');
    expect(subject.hasPendingWork).toBe(false);
  });

  it('dos cancelaciones de entrada concurrentes se serializan en una sola cancelación confirmada', async () => {
    const api = new SimServer();
    const subject = client(api);
    await subject.sync();
    await subject.travelTo({ x: 3_000, y: 2_000 });
    let release!: () => void;
    api.cancelGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const first = subject.settleForInteriorEntry();
    const second = subject.settleForInteriorEntry();
    await settle();
    expect(api.cancelCalls).toHaveLength(1);
    release();
    await expect(Promise.all([first, second])).resolves.toEqual([true, true]);
    expect(api.cancelCalls).toHaveLength(1);
    expect(api.state.route?.status).toBe('cancelled');
    expect(subject.state?.route?.status).toBe('cancelled');
    expect(subject.hasPendingWork).toBe(false);
  });

  it('si la cancelación de la entrada no se confirma, la barrera devuelve false y la ruta sigue activa', async () => {
    const api = new SimServer();
    const subject = client(api);
    await subject.sync();
    await subject.travelTo({ x: 3_000, y: 2_000 });
    api.failures = 20;
    await expect(subject.settleForInteriorEntry()).resolves.toBe(false);
    expect(api.state.route?.status).toBe('active');
    expect(subject.state?.route?.status).toBe('active');
  });

  it('un destino aplicado con la respuesta perdida se resuelve repitiendo la misma clave', async () => {
    const api = new SimServer();
    const subject = client(api);
    await subject.sync();
    api.destFailAfterApply = true;

    await subject.travelTo({ x: 3_000, y: 2_000 });

    expect(api.destCalls).toHaveLength(2);
    expect(api.destCalls[0]?.key).toBe(api.destCalls[1]?.key);
    expect(api.destCalls[1]).toMatchObject({ sequence: 1, expectedVersion: 1 });
    expect(api.state.route).toMatchObject({
      status: 'active',
      destination: { x: 3_000, y: 2_000 },
    });
    expect(subject.state?.route).toMatchObject({
      status: 'active',
      destination: { x: 3_000, y: 2_000 },
    });
    expect(subject.hasPendingWork).toBe(false);
  });

  it('la barrera resuelve un destino desconocido con la misma clave y rechaza la entrada si no puede confirmarlo', async () => {
    const api = new SimServer();
    const subject = client(api);
    await subject.sync();
    api.failures = 50;

    await subject.travelTo({ x: 3_000, y: 2_000 });

    expect(subject.state?.route ?? null).toBeNull();
    expect(subject.pendingWork.destination).toBe(true);
    expect(subject.hasPendingWork).toBe(true);
    const original = api.destCalls[0]!;
    const attemptsBeforeBarrier = api.destCalls.length;
    // Sin conectividad la barrera no puede saber si la escritura se confirmó:
    // reenvía la misma clave y rechaza la entrada al fallar el reenvío.
    await expect(subject.settleForInteriorEntry()).resolves.toBe(false);
    expect(api.destCalls.length).toBeGreaterThan(attemptsBeforeBarrier);
    expect(api.destCalls.at(-1)).toMatchObject({
      key: original.key,
      sequence: original.sequence,
      expectedVersion: original.expectedVersion,
    });
    expect(api.cancelCalls).toHaveLength(0);

    // La transacción original se confirma tarde: la barrera la recupera por
    // repetición de clave, cancela la ruta en el servidor y recién confirma.
    api.commitDestinationLate(original);
    api.failures = 0;
    await expect(subject.settleForInteriorEntry()).resolves.toBe(true);
    expect(api.state.route?.status).toBe('cancelled');
    expect(subject.state?.route?.status).toBe('cancelled');
    expect(api.cancelCalls.length).toBeGreaterThanOrEqual(1);
    expect(subject.hasPendingWork).toBe(false);
  });

  it('la barrera aplica una sola vez el destino desconocido si la escritura original no se confirmó', async () => {
    const api = new SimServer();
    const subject = client(api);
    await subject.sync();
    api.failures = 50;
    await subject.travelTo({ x: 3_000, y: 2_000 });
    api.failures = 0;

    await expect(subject.settleForInteriorEntry()).resolves.toBe(true);

    expect(api.state.route?.status).toBe('cancelled');
    expect(api.state.version).toBe(3);
    expect(api.destCalls.at(-1)?.key).toBe(api.destCalls[0]?.key);
    expect(api.cancelCalls).toHaveLength(1);
    expect(subject.hasPendingWork).toBe(false);
  });

  it('la entrada con un destino en vuelo cuya respuesta se pierde lo resuelve con la misma clave y no deja ruta posterior', async () => {
    const api = new SimServer();
    const subject = client(api);
    await subject.sync();
    let release!: () => void;
    api.destGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    // El servidor confirma la transacción, pero la respuesta se pierde.
    api.destFailAfterApply = true;
    const destination = subject.travelTo({ x: 3_000, y: 2_000 });
    await settle();
    expect(api.destCalls).toHaveLength(1);
    const original = api.destCalls[0]!;

    // La entrada empieza con la petición de destino todavía en vuelo.
    const barrier = subject.settleForInteriorEntry();
    release();
    await expect(barrier).resolves.toBe(true);
    await destination;

    // La barrera resolvió el mismo request key (clave, secuencia y versión):
    // una sola aplicación de ruta y ninguna ruta activa tras entrar.
    expect(api.destCalls.length).toBeGreaterThanOrEqual(2);
    expect(api.destCalls[1]).toMatchObject({
      key: original.key,
      sequence: original.sequence,
      expectedVersion: original.expectedVersion,
    });
    expect(api.routeCounter).toBe(1);
    expect(api.cancelCalls).toHaveLength(1);
    expect(api.state.route?.status).toBe('cancelled');
    expect(subject.state?.route?.status).toBe('cancelled');

    // Un GET de confirmación posterior no reactiva la ruta original.
    expect((await api.getState()).route?.status).toBe('cancelled');
    await subject.refresh();
    await settle();
    expect(api.state.route?.status).toBe('cancelled');
    expect(subject.state?.route?.status).toBe('cancelled');
    expect(subject.hasPendingWork).toBe(false);
  });

  it('la entrada con un destino en vuelo no confirmado lo aplica una sola vez con la misma clave', async () => {
    const api = new SimServer();
    const subject = client(api);
    await subject.sync();
    let release!: () => void;
    api.destGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const destination = subject.travelTo({ x: 3_000, y: 2_000 });
    await settle();
    expect(api.destCalls).toHaveLength(1);
    const original = api.destCalls[0]!;

    const barrier = subject.settleForInteriorEntry();
    // La petición en vuelo se pierde sin confirmar: el servidor no la aplicó.
    api.failures = 1;
    release();
    await expect(barrier).resolves.toBe(true);
    await destination;

    expect(api.destCalls.length).toBeGreaterThanOrEqual(2);
    expect(api.destCalls[1]).toMatchObject({
      key: original.key,
      sequence: original.sequence,
      expectedVersion: original.expectedVersion,
    });
    expect(api.routeCounter).toBe(1);
    expect(api.cancelCalls).toHaveLength(1);
    expect(api.state.route?.status).toBe('cancelled');
    expect(subject.state?.route?.status).toBe('cancelled');
    expect(subject.hasPendingWork).toBe(false);
  });

  it('si el destino en vuelo no puede confirmarse al entrar, la barrera devuelve false y no abre interior', async () => {
    const api = new SimServer();
    const subject = client(api);
    await subject.sync();
    let release!: () => void;
    api.destGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const destination = subject.travelTo({ x: 3_000, y: 2_000 });
    await settle();
    expect(api.destCalls).toHaveLength(1);
    const original = api.destCalls[0]!;

    const barrier = subject.settleForInteriorEntry();
    // La petición en vuelo y su repetición fallan: el resultado es desconocido.
    api.failures = 100;
    release();
    await expect(barrier).resolves.toBe(false);
    await destination;

    expect(api.destCalls.length).toBeGreaterThanOrEqual(2);
    expect(api.destCalls.at(-1)).toMatchObject({
      key: original.key,
      sequence: original.sequence,
      expectedVersion: original.expectedVersion,
    });
    expect(api.routeCounter).toBe(0);
    expect(api.state.route ?? null).toBeNull();
    expect(api.cancelCalls).toHaveLength(0);
    expect(subject.hasPendingWork).toBe(true);
    expect(subject.pendingWork.destination).toBe(true);

    // Al reconectar, la barrera resuelve el destino una sola vez con su clave.
    api.failures = 0;
    await expect(subject.settleForInteriorEntry()).resolves.toBe(true);
    expect(api.routeCounter).toBe(1);
    expect(api.state.route?.status).toBe('cancelled');
    expect(subject.hasPendingWork).toBe(false);
  });

  it('si cancelTravel sustituye un destino ya enviado, la entrada conserva su identidad y la resuelve antes de abrir', async () => {
    const api = new SimServer();
    const subject = client(api);
    await subject.sync();
    let release!: () => void;
    api.destGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const destination = subject.travelTo({ x: 3_000, y: 2_000 });
    await settle();
    expect(api.destCalls).toHaveLength(1);
    const original = api.destCalls[0]!;

    // La cancelación sustituye la intención antes de que llegue el fallo de
    // transporte: la escritura ya salió y su resultado sigue siendo desconocido.
    const cancel = subject.cancelTravel();
    api.failures = 1; // el destino en vuelo pierde la respuesta; no hay ruta que cancelar
    release();
    await destination;
    await cancel;
    const cancelsBeforeBarrier = api.cancelCalls.length;

    // El write enviado no se descarta aunque su intención fuera sustituida.
    expect(api.routeCounter).toBe(0);
    expect(api.state.route ?? null).toBeNull();
    expect(subject.hasPendingWork).toBe(true);
    expect(subject.pendingWork.destination).toBe(true);

    // Mientras el reenvío no confirme el resultado, la entrada se rechaza.
    api.failures = 1;
    const attemptsBeforeBarrier = api.destCalls.length;
    await expect(subject.settleForInteriorEntry()).resolves.toBe(false);
    expect(api.destCalls.length).toBe(attemptsBeforeBarrier + 1);
    expect(api.destCalls.at(-1)).toMatchObject({
      key: original.key,
      sequence: original.sequence,
      expectedVersion: original.expectedVersion,
    });
    expect(api.cancelCalls).toHaveLength(cancelsBeforeBarrier);
    expect(api.routeCounter).toBe(0);

    // Al confirmar, se aplica una sola vez con la misma clave y se cancela la
    // ruta; un replay posterior del mismo key no vuelve a activar el destino.
    api.failures = 0;
    await expect(subject.settleForInteriorEntry()).resolves.toBe(true);
    expect(api.routeCounter).toBe(1);
    expect(api.state.route?.status).toBe('cancelled');
    expect(subject.state?.route?.status).toBe('cancelled');
    expect(subject.hasPendingWork).toBe(false);

    const replay = await api.setDestination({
      destination: { x: original.x, y: original.y },
      sequence: original.sequence,
      expectedVersion: original.expectedVersion,
      idempotencyKey: original.key,
      signal: new AbortController().signal,
    });
    expect(replay.kind).toBe('ok');
    expect(api.routeCounter).toBe(1);
    expect(api.state.route?.status).toBe('cancelled');
  });

  it('la entrada resuelve todos los destinos enviados sin confirmar, no solo el último', async () => {
    const api = new SimServer();
    const subject = client(api);
    await subject.sync();

    // Destino A: se envió y agotó los reintentos sin resultado conocido.
    api.failures = 50;
    await subject.travelTo({ x: 3_000, y: 2_000 });
    api.failures = 0;
    expect(subject.pendingWork.destination).toBe(true);
    const a = api.destCalls[0]!;

    // Destino B: se envía después y sigue en vuelo cuando comienza la entrada.
    let release!: () => void;
    api.destGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const destinationB = subject.travelTo({ x: 4_000, y: 2_000 });
    await settle();
    const b = api.destCalls.at(-1)!;
    expect(b.key).not.toBe(a.key);
    const attemptsBeforeBarrier = api.destCalls.length;

    const barrier = subject.settleForInteriorEntry();
    api.failures = 1; // la respuesta de B en vuelo se pierde
    release();
    await expect(barrier).resolves.toBe(true);
    await destinationB;

    // La barrera reenvía A y B, cada uno con su propia clave, secuencia y
    // versión, y en orden de llegada: no se descarta ninguno.
    const replays = api.destCalls.slice(attemptsBeforeBarrier);
    expect(replays.map((call) => call.key)).toEqual([a.key, b.key]);
    expect(replays[0]).toMatchObject({ sequence: a.sequence, expectedVersion: a.expectedVersion });
    expect(replays[1]).toMatchObject({ sequence: b.sequence, expectedVersion: b.expectedVersion });
    expect(api.routeCounter).toBe(1);
    expect(api.state.route?.status).toBe('cancelled');
    expect(subject.state?.route?.status).toBe('cancelled');
    expect(subject.hasPendingWork).toBe(false);
  });

  it('un comando en espera de reintento no se envía si un destino lo reemplaza antes', async () => {
    const api = new SimServer();
    const subject = new AuthoritativeMovementClient({
      api,
      keyFactory: (value) => `epoch-${value}`,
      retryDelayMs: 15,
    });
    await subject.sync();
    api.failures = 1;
    const move = subject.intend('east');
    while (api.calls.length === 0) await Promise.resolve();
    // El primer intento falló y el comando espera el reintento de transporte.
    const destination = subject.travelTo({ x: 3_000, y: 2_000 });
    await Promise.all([move, destination]);
    // Solo hubo un intento east (el fallido); el comando caducado no se reenvió.
    expect(api.calls).toHaveLength(1);
    expect(api.calls[0]?.direction).toBe('east');
    expect(api.destCalls).toHaveLength(1);
    expect(api.state.route?.status).toBe('active');
    expect(api.state.x).toBe(2_000);
    expect(subject.pendingWork).toMatchObject({ manual: 0, destination: false });
  });

  it('un comando retenido tras fallo de transporte se reanuda al recuperar conectividad con la misma clave y sin duplicar pasos', async () => {
    const api = new SimServer();
    const subject = client(api);
    await subject.sync();
    api.failures = 100;
    await subject.intend('east');
    const attempts = api.calls.length;
    expect(attempts).toBeGreaterThan(1);
    expect(new Set(api.calls.map((call) => call.key)).size).toBe(1);
    expect(subject.state).toMatchObject({ x: 2_000, version: 1, sequence: 0 });
    expect(subject.processing).toBe(false);
    expect(subject.pendingWork).toMatchObject({
      manual: 1,
      commandInFlight: false,
      commandRetained: true,
    });
    expect(subject.hasPendingWork).toBe(true);

    // Vuelve la conectividad: la lectura de avance (reconexión) reanuda el
    // comando retenido sin que el llamador tenga que pedirlo.
    api.failures = 0;
    const recovered = await subject.refresh();
    expect(recovered).not.toBeNull();
    for (let guard = 0; guard < 50 && subject.pending > 0; guard += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    expect(subject.pending).toBe(0);
    expect(api.calls).toHaveLength(attempts + 1);
    expect(api.calls.at(-1)?.key).toBe(api.calls[0]?.key);
    expect(api.calls.at(-1)).toMatchObject({ direction: 'east', sequence: 1, expectedVersion: 1 });
    expect(subject.state).toMatchObject({ x: 2_100, version: 2, sequence: 1 });
    expect(api.state.x).toBe(2_100);
    expect(subject.pending).toBe(0);
    expect(subject.hasPendingWork).toBe(false);

    // Una orden posterior avanza exactamente un paso más.
    await subject.intend('east');
    expect(api.calls).toHaveLength(attempts + 2);
    expect(subject.state).toMatchObject({ x: 2_200, version: 3, sequence: 2 });
  });

  it('una lectura de reconexión pendiente no bloquea una reanudación pedida por tecla', async () => {
    const api = new SimServer();
    const subject = client(api);
    await subject.sync();
    api.failures = 100;
    await subject.intend('east');
    const attempts = api.calls.length;
    expect(subject.pendingWork.commandRetained).toBe(true);

    // La lectura de reconexión queda retenida en getState.
    let releaseState!: () => void;
    const stateGate = new Promise<void>((resolve) => {
      releaseState = resolve;
    });
    const originalGetState = api.getState.bind(api);
    api.getState = async () => {
      await stateGate;
      return originalGetState();
    };
    api.failures = 0;
    const refreshing = subject.refresh();
    await settle();
    // Mientras la lectura sigue pendiente, la tecla pide reanudar el comando.
    const keyResume = subject.resume();
    await settle();
    releaseState();
    await expect(Promise.all([refreshing, keyResume])).resolves.toBeDefined();
    for (let guard = 0; guard < 50 && subject.pending > 0; guard += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    // El comando se envía una sola vez y sin pasos duplicados.
    expect(subject.pending).toBe(0);
    expect(api.calls).toHaveLength(attempts + 1);
    expect(api.calls.at(-1)?.key).toBe(api.calls[0]?.key);
    expect(subject.state).toMatchObject({ x: 2_100, version: 2, sequence: 1 });
    expect(api.state.x).toBe(2_100);
  });

  it('una orden cardinal en vuelo con la respuesta perdida se resuelve antes de entrar con la misma identidad', async () => {
    const api = new SimServer();
    const subject = client(api);
    await subject.sync();
    let release!: () => void;
    api.gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    api.failAfterApply = true;
    const step = subject.intend('east');
    while (api.calls.length === 0) await Promise.resolve();
    // La entrada empieza con la orden cardinal todavía en vuelo y su época
    // queda invalidada antes de que la respuesta llegue.
    const barrier = subject.settleForInteriorEntry();
    release();
    const [entered] = await Promise.all([barrier, step]);

    expect(entered).toBe(true);
    const original = api.calls[0]!;
    expect(api.calls.length).toBeGreaterThanOrEqual(2);
    expect(api.calls[1]).toMatchObject({
      direction: original.direction,
      key: original.key,
      sequence: original.sequence,
      expectedVersion: original.expectedVersion,
    });
    expect(api.state).toMatchObject({ x: 2_100, version: 2, sequence: 1 });
    expect(subject.state).toMatchObject({ x: 2_100, version: 2, sequence: 1 });
    expect(subject.pendingWork).toMatchObject({
      commandInFlight: false,
      commandRetained: false,
      commandUnresolved: false,
    });
    expect(subject.hasPendingWork).toBe(false);
    // Tras entrar no hay ninguna confirmación posterior que mueva la posición.
    const callsAfterBarrier = api.calls.length;
    await settle();
    expect(api.calls).toHaveLength(callsAfterBarrier);
    expect(subject.state?.x).toBe(2_100);
    expect(api.state.x).toBe(2_100);
  });

  it('si la orden cardinal enviada no puede confirmarse, la barrera devuelve false y conserva su identidad', async () => {
    const api = new SimServer();
    const subject = new AuthoritativeMovementClient({
      api,
      keyFactory: (value) => `card-${value}`,
      retryDelayMs: 0,
      retryLimit: 0,
    });
    await subject.sync();
    api.failures = 100;
    await subject.intend('east');
    expect(subject.pendingWork.commandRetained).toBe(true);
    expect(subject.pendingWork.commandUnresolved).toBe(false);
    const original = api.calls[0]!;
    expect(original).toMatchObject({ direction: 'east', sequence: 1, expectedVersion: 1 });

    // Sin conectividad el resultado es desconocido: la barrera reenvía la
    // misma identidad y rechaza la entrada en vez de descartar la orden.
    const attemptsBeforeBarrier = api.calls.length;
    await expect(subject.settleForInteriorEntry()).resolves.toBe(false);
    expect(api.calls.length).toBeGreaterThan(attemptsBeforeBarrier);
    expect(api.calls.at(-1)).toMatchObject({
      direction: 'east',
      key: original.key,
      sequence: original.sequence,
      expectedVersion: original.expectedVersion,
    });
    expect(subject.pendingWork.commandUnresolved).toBe(true);
    expect(subject.hasPendingWork).toBe(true);
    expect(subject.state).toMatchObject({ x: 2_000, version: 1, sequence: 0 });

    // Al reconectar, la barrera resuelve la orden una sola vez con su clave.
    api.failures = 0;
    await expect(subject.settleForInteriorEntry()).resolves.toBe(true);
    expect(api.calls.at(-1)).toMatchObject({
      direction: 'east',
      key: original.key,
      sequence: 1,
      expectedVersion: 1,
    });
    expect(api.state).toMatchObject({ x: 2_100, version: 2, sequence: 1 });
    expect(subject.state).toMatchObject({ x: 2_100, version: 2, sequence: 1 });
    expect(subject.pendingWork).toMatchObject({
      commandUnresolved: false,
      commandRetained: false,
      commandInFlight: false,
    });
    expect(subject.hasPendingWork).toBe(false);
  });

  it('una confirmación tardía de la orden cardinal se recupera por clave en la barrera sin mover dos veces', async () => {
    const api = new SimServer();
    const subject = new AuthoritativeMovementClient({
      api,
      keyFactory: (value) => `late-${value}`,
      retryDelayMs: 0,
      retryLimit: 0,
    });
    await subject.sync();
    api.failures = 100;
    await subject.intend('east');
    const original = api.calls[0]!;
    expect(original).toMatchObject({ direction: 'east', sequence: 1, expectedVersion: 1 });
    expect(subject.state).toMatchObject({ x: 2_000, version: 1, sequence: 0 });

    // La transacción original se confirma tarde en el servidor mientras el
    // cliente aún muestra la posición anterior.
    api.failures = 0;
    const late = await api.move({
      direction: original.direction,
      sequence: original.sequence,
      expectedVersion: original.expectedVersion,
      idempotencyKey: original.key,
      signal: new AbortController().signal,
    });
    expect(late.kind).toBe('ok');
    expect(api.state).toMatchObject({ x: 2_100, version: 2, sequence: 1 });
    expect(subject.state).toMatchObject({ x: 2_000, version: 1, sequence: 0 });

    const callsBeforeBarrier = api.calls.length;
    await expect(subject.settleForInteriorEntry()).resolves.toBe(true);
    // El reenvío de la barrera reproduce la respuesta guardada: un solo paso.
    expect(api.calls).toHaveLength(callsBeforeBarrier + 1);
    expect(api.calls.at(-1)).toMatchObject({
      direction: 'east',
      key: original.key,
      sequence: original.sequence,
      expectedVersion: original.expectedVersion,
    });
    expect(api.state).toMatchObject({ x: 2_100, version: 2, sequence: 1 });
    expect(subject.state).toMatchObject({ x: 2_100, version: 2, sequence: 1 });
    expect(subject.pendingWork).toMatchObject({
      commandUnresolved: false,
      commandRetained: false,
    });
    expect(subject.hasPendingWork).toBe(false);
  });

  it('dispose durante el replay de la barrera no actualiza el estado ni notifica a la UI', async () => {
    const api = new SimServer();
    const events: string[] = [];
    const subject = client(api, events);
    await subject.sync();
    api.failures = 50;
    await subject.travelTo({ x: 3_000, y: 2_000 });
    expect(subject.state?.route ?? null).toBeNull();
    api.failures = 0;

    let release!: () => void;
    api.destGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const replayIndex = api.destCalls.length;
    const barrier = subject.settleForInteriorEntry();
    for (let guard = 0; guard < 100 && api.destCalls.length <= replayIndex; guard += 1) {
      await Promise.resolve();
    }
    expect(api.destCalls.length).toBeGreaterThan(replayIndex);

    // El cliente se destruye con la respuesta del replay aún bloqueada.
    subject.dispose();
    const eventsAfterDispose = events.length;
    release();

    await expect(barrier).resolves.toBe(false);
    expect(events).toHaveLength(eventsAfterDispose);
    // El servidor aplicó el destino, pero el cliente destruido no lo acepta.
    expect(api.state.route?.status).toBe('active');
    expect(subject.state).toMatchObject({ x: 2_000, version: 1, sequence: 0 });
    expect(subject.state?.route ?? null).toBeNull();
  });

  it('dispose durante una cancelación en vuelo no notifica estado posterior', async () => {
    const api = new SimServer();
    const events: string[] = [];
    const subject = client(api, events);
    await subject.sync();
    await subject.travelTo({ x: 3_000, y: 2_000 });

    let release!: () => void;
    api.cancelGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const cancelled = subject.cancelTravel();
    await settle();
    expect(api.cancelCalls).toHaveLength(1);

    subject.dispose();
    const eventsAfterDispose = events.length;
    release();
    await cancelled;

    expect(api.state.route?.status).toBe('cancelled');
    expect(events).toHaveLength(eventsAfterDispose);
    expect(subject.state?.route?.status).toBe('active');
  });

  it('una respuesta de destino fuera de orden no reabre ni retrocede la ruta', async () => {
    const api = new SimServer();
    const subject = client(api);
    await subject.sync();
    await subject.travelTo({ x: 3_000, y: 2_000 });

    // Una lectura calculada antes del cierre llega después de la cancelación.
    const snapshot = { ...api.state };
    await subject.cancelTravel();
    expect(subject.state?.route?.status).toBe('cancelled');
    const confirmed = subject.state?.version;
    api.getState = async () => snapshot;

    const after = await subject.refresh();

    expect(after?.route?.status).toBe('cancelled');
    expect(subject.state?.version).toBe(confirmed);
  });

  it('la barrera conserva y resuelve varias órdenes cardinales sin confirmar, no solo la primera', async () => {
    const api = new SimServer();
    const subject = new AuthoritativeMovementClient({
      api,
      keyFactory: (value) => `multi-${value}`,
      retryDelayMs: 0,
      retryLimit: 0,
    });
    await subject.sync();

    // Orden A: se envió con la red caída y su resultado quedó desconocido.
    api.failures = 100;
    await subject.intend('east');
    const a = api.calls[0]!;
    await expect(subject.settleForInteriorEntry()).resolves.toBe(false);
    expect(subject.pendingWork.commandUnresolved).toBe(true);

    // A se confirma tarde en el servidor y una lectura la acepta. Su identidad
    // sigue pendiente de resolver antes de entrar.
    api.failures = 0;
    const lateA = await api.move({
      direction: a.direction,
      sequence: a.sequence,
      expectedVersion: a.expectedVersion,
      idempotencyKey: a.key,
      signal: new AbortController().signal,
    });
    expect(lateA.kind).toBe('ok');
    expect((await subject.sync())?.sequence).toBe(1);
    expect(subject.pendingWork.commandUnresolved).toBe(true);

    // Orden B: se envía después con la red caída y también queda desconocida.
    api.failures = 100;
    await subject.intend('east');
    const b = api.calls.at(-1)!;
    expect(b.key).not.toBe(a.key);
    expect(b).toMatchObject({ sequence: 2, expectedVersion: 2 });

    // Sin conectividad la barrera no puede confirmar A ni B: conserva ambas
    // identidades en vez de descartar la segunda.
    await expect(subject.settleForInteriorEntry()).resolves.toBe(false);
    expect(api.calls.at(-1)).toMatchObject({
      direction: a.direction,
      key: a.key,
      sequence: a.sequence,
      expectedVersion: a.expectedVersion,
    });
    expect(subject.pendingWork.commandUnresolved).toBe(true);

    // Al volver la red, la barrera resuelve A y B con su misma identidad, una
    // sola vez cada una, y solo entonces permite entrar.
    api.failures = 0;
    const replaysStart = api.calls.length;
    await expect(subject.settleForInteriorEntry()).resolves.toBe(true);
    const replays = api.calls.slice(replaysStart);
    expect(replays.map((call) => call.key)).toEqual([a.key, b.key]);
    expect(replays[0]).toMatchObject({
      direction: a.direction,
      sequence: a.sequence,
      expectedVersion: a.expectedVersion,
    });
    expect(replays[1]).toMatchObject({
      direction: b.direction,
      sequence: b.sequence,
      expectedVersion: b.expectedVersion,
    });
    expect(api.state).toMatchObject({ x: 2_200, version: 3, sequence: 2 });
    expect(subject.state).toMatchObject({ x: 2_200, version: 3, sequence: 2 });
    expect(subject.pendingWork).toMatchObject({
      commandUnresolved: false,
      commandRetained: false,
      commandInFlight: false,
    });
    expect(subject.hasPendingWork).toBe(false);
  });
});
