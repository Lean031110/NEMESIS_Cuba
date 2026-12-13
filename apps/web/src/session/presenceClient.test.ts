// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startPresence } from './presenceClient';

class FakeSocket {
  static readonly OPEN = 1;
  static instances: FakeSocket[] = [];

  readyState = FakeSocket.OPEN;
  readonly sent: string[] = [];
  readonly listeners = new Map<string, ((event: { code?: number }) => void)[]>();

  constructor(readonly url: string) {
    FakeSocket.instances.push(this);
  }

  addEventListener(type: string, listener: (event: { code?: number }) => void): void {
    const current = this.listeners.get(type) ?? [];
    current.push(listener);
    this.listeners.set(type, current);
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    this.readyState = 3;
  }

  emit(type: string, event: { code?: number } = {}): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeSocket.instances = [];
  vi.stubGlobal('WebSocket', FakeSocket as unknown as typeof WebSocket);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('presencia', () => {
  it('no reintenta cuando el servidor cierra por política (1008)', () => {
    const handle = startPresence('mundo-1');
    expect(FakeSocket.instances).toHaveLength(1);

    FakeSocket.instances[0]?.emit('close', { code: 1008 });
    vi.advanceTimersByTime(120_000);

    expect(FakeSocket.instances).toHaveLength(1);
    handle.stop();
  });

  it('reintenta con retroceso ante un cierre de red', () => {
    const handle = startPresence('mundo-1');
    FakeSocket.instances[0]?.emit('close', { code: 1006 });

    vi.advanceTimersByTime(2_000);
    expect(FakeSocket.instances).toHaveLength(2);
    handle.stop();
  });
});
