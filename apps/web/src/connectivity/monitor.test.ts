import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reportTransportOutcome } from '../api/transportEvents';
import type { MonitorEnvironment } from './monitor';
import { ConnectivityMonitor } from './monitor';
import type { ConnectivityMonitorOptions } from './monitor';
import type { ProbeOutcome } from './types';

function createEnv(initialOnline = true, initialVisible = true) {
  let online = initialOnline;
  let visible = initialVisible;
  const onlineListeners = new Set<() => void>();
  const offlineListeners = new Set<() => void>();
  const visibilityListeners = new Set<() => void>();
  const env: MonitorEnvironment = {
    isOnline: () => online,
    isVisible: () => visible,
    onOnline: (listener) => {
      onlineListeners.add(listener);
      return () => onlineListeners.delete(listener);
    },
    onOffline: (listener) => {
      offlineListeners.add(listener);
      return () => offlineListeners.delete(listener);
    },
    onVisibility: (listener) => {
      visibilityListeners.add(listener);
      return () => visibilityListeners.delete(listener);
    },
  };
  return {
    env,
    setOnline: (value: boolean) => {
      online = value;
    },
    setVisible: (value: boolean) => {
      visible = value;
    },
    emitOnline: () => {
      for (const listener of [...onlineListeners]) listener();
    },
    emitOffline: () => {
      for (const listener of [...offlineListeners]) listener();
    },
    emitVisibility: () => {
      for (const listener of [...visibilityListeners]) listener();
    },
    listenerCount: () => onlineListeners.size + offlineListeners.size + visibilityListeners.size,
  };
}

async function flush(): Promise<void> {
  for (let index = 0; index < 6; index += 1) await Promise.resolve();
}

function setup(
  probe: ConnectivityMonitorOptions['probe'],
  options: Partial<ConnectivityMonitorOptions> = {},
  online = true,
  visible = true,
) {
  const env = createEnv(online, visible);
  const monitor = new ConnectivityMonitor({
    probe,
    now: () => Date.now(),
    environment: env.env,
    jitter: () => 0,
    ...options,
  });
  return { monitor, env };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('connectivity — monitor', () => {
  it('realiza una comprobación inicial y pasa a online sin avisos repetidos', async () => {
    const outcomes: ProbeOutcome[] = ['online', 'online'];
    const probe = vi.fn(async () => outcomes.shift() ?? 'online');
    const { monitor } = setup(probe);
    const seen: string[] = [];
    monitor.subscribe(() => seen.push(monitor.getSnapshot().status));

    monitor.start();
    await flush();
    expect(monitor.getSnapshot().status).toBe('online');
    expect(probe).toHaveBeenCalledTimes(1);
    expect(seen).toEqual(['online']);

    await vi.advanceTimersByTimeAsync(30_000);
    expect(probe).toHaveBeenCalledTimes(2);
    expect(seen).toEqual(['online']);
    monitor.stop();
  });

  it('si el navegador ya está sin red no lanza la sonda y reacciona a eventos', async () => {
    const probe = vi.fn(async () => 'online' as ProbeOutcome);
    const { monitor, env } = setup(probe, {}, false);
    monitor.start();
    await flush();
    expect(monitor.getSnapshot().status).toBe('offline');
    expect(probe).not.toHaveBeenCalled();

    env.setOnline(true);
    env.emitOnline();
    await flush();
    expect(monitor.getSnapshot().status).toBe('online');
    expect(monitor.getSnapshot().recovery?.previous).toBe('reconnecting');
    expect(probe).toHaveBeenCalledTimes(1);
    monitor.stop();
  });

  it('detecta pérdida de red al instante, reconecta y muestra un único aviso de recuperación', async () => {
    const probe = vi.fn(async () => 'online' as ProbeOutcome);
    const { monitor, env } = setup(probe);
    const statuses: string[] = [];
    monitor.subscribe(() => statuses.push(monitor.getSnapshot().status));

    monitor.start();
    await flush();
    env.setOnline(false);
    env.emitOffline();
    expect(monitor.getSnapshot().status).toBe('offline');

    env.setOnline(true);
    env.emitOnline();
    expect(monitor.getSnapshot().status).toBe('reconnecting');
    await flush();
    expect(monitor.getSnapshot().status).toBe('online');
    expect(monitor.getSnapshot().recovery).toEqual({
      at: expect.any(Number),
      previous: 'reconnecting',
    });
    expect(statuses).toEqual(['online', 'offline', 'reconnecting', 'online']);

    // Otra comprobación periódica no duplica el estado ni el aviso.
    await vi.advanceTimersByTimeAsync(30_000);
    expect(statuses).toEqual(['online', 'offline', 'reconnecting', 'online']);
    expect(monitor.getSnapshot().recovery?.previous).toBe('reconnecting');

    monitor.dismissRecovery();
    expect(monitor.getSnapshot().recovery).toBeNull();
    monitor.stop();
  });

  it('reintenta con backoff exponencial, respeta el límite y se recupera después', async () => {
    const outcomes: ProbeOutcome[] = [
      'online', // comprobación inicial
      'unreachable',
      'unreachable',
      'unreachable',
      'unreachable',
      'unreachable',
      'unreachable',
      'online',
    ];
    const probe = vi.fn(async () => outcomes.shift() ?? 'online');
    const { monitor, env } = setup(probe);
    monitor.start();
    await flush();

    env.setOnline(false);
    env.emitOffline();
    await vi.advanceTimersByTimeAsync(100);
    const disconnectedAt = Date.now();
    env.setOnline(true);
    env.emitOnline();
    await flush();
    // Primer intento fallido.
    expect(monitor.getSnapshot().status).toBe('reconnecting');
    expect(monitor.getSnapshot().attempt).toBe(1);
    expect(monitor.getSnapshot().nextRetryAt).toBe(disconnectedAt + 1_000);
    expect(probe).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(999);
    expect(probe).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    await flush();
    expect(probe).toHaveBeenCalledTimes(3);
    expect(monitor.getSnapshot().attempt).toBe(2);
    expect(monitor.getSnapshot().nextRetryAt).toBe(Date.now() + 2_000);

    await vi.advanceTimersByTimeAsync(2_000);
    await flush();
    expect(probe).toHaveBeenCalledTimes(4);
    expect(monitor.getSnapshot().nextRetryAt).toBe(Date.now() + 4_000);

    await vi.advanceTimersByTimeAsync(4_000);
    await flush();
    expect(probe).toHaveBeenCalledTimes(5);
    expect(monitor.getSnapshot().nextRetryAt).toBe(Date.now() + 8_000);

    await vi.advanceTimersByTimeAsync(8_000);
    await flush();
    expect(probe).toHaveBeenCalledTimes(6);
    expect(monitor.getSnapshot().status).toBe('server_unavailable');
    expect(monitor.getSnapshot().failure).toBe('unreachable');
    expect(monitor.getSnapshot().nextRetryAt).toBe(Date.now() + 16_000);

    // Reintento lento posterior; la recuperación solo ocurre con evidencia online.
    await vi.advanceTimersByTimeAsync(16_000);
    await flush();
    expect(probe).toHaveBeenCalledTimes(7);
    expect(monitor.getSnapshot().status).toBe('server_unavailable');

    await vi.advanceTimersByTimeAsync(16_000);
    await flush();
    expect(monitor.getSnapshot().status).toBe('online');
    expect(monitor.getSnapshot().recovery?.previous).toBe('server_unavailable');
    monitor.stop();
  });

  it('distingue API no preparada (503) de dispositivo sin red', async () => {
    const outcomes: ProbeOutcome[] = ['not_ready', 'online'];
    const probe = vi.fn(async () => outcomes.shift() ?? 'online');
    const { monitor } = setup(probe);
    const startedAt = Date.now();
    monitor.start();
    await flush();
    expect(monitor.getSnapshot().status).toBe('server_unavailable');
    expect(monitor.getSnapshot().failure).toBe('not_ready');
    expect(monitor.getSnapshot().lastServerResponseAt).toBe(startedAt);

    await vi.advanceTimersByTimeAsync(1_000);
    await flush();
    expect(monitor.getSnapshot().status).toBe('online');
    monitor.stop();
  });

  it('clasifica resultados del cliente HTTP sin convertir 4xx en desconexión', async () => {
    const probe = vi.fn(async () => 'online' as ProbeOutcome);
    const { monitor } = setup(probe);
    const startedAt = Date.now();
    monitor.start();
    await flush();

    await vi.advanceTimersByTimeAsync(50);
    reportTransportOutcome({ kind: 'response', status: 401 });
    expect(monitor.getSnapshot().status).toBe('online');
    expect(monitor.getSnapshot().lastServerResponseAt).toBe(startedAt + 50);

    reportTransportOutcome({ kind: 'response', status: 403 });
    reportTransportOutcome({ kind: 'response', status: 404 });
    reportTransportOutcome({ kind: 'response', status: 409 });
    reportTransportOutcome({ kind: 'response', status: 429 });
    reportTransportOutcome({ kind: 'cancelled' });
    reportTransportOutcome({ kind: 'invalid_response', status: 200 });
    expect(monitor.getSnapshot().status).toBe('online');
    expect(monitor.getSnapshot().failure).toBeNull();

    reportTransportOutcome({ kind: 'transport' });
    expect(monitor.getSnapshot().status).toBe('server_unavailable');
    expect(monitor.getSnapshot().failure).toBe('unreachable');

    reportTransportOutcome({ kind: 'timeout' });
    expect(monitor.getSnapshot().status).toBe('server_unavailable');
    expect(monitor.getSnapshot().failure).toBe('timeout');

    reportTransportOutcome({ kind: 'response', status: 503 });
    expect(monitor.getSnapshot().failure).toBe('not_ready');
    expect(monitor.getSnapshot().lastServerResponseAt).toBe(startedAt + 50);
    monitor.stop();
  });

  it('suspende las comprobaciones periódicas con la pestaña oculta y las reanuda al volver', async () => {
    const probe = vi.fn(async () => 'online' as ProbeOutcome);
    const { monitor, env } = setup(probe);
    monitor.start();
    await flush();
    expect(probe).toHaveBeenCalledTimes(1);

    env.setVisible(false);
    env.emitVisibility();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(probe).toHaveBeenCalledTimes(1);

    env.setVisible(true);
    env.emitVisibility();
    await flush();
    expect(probe).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(30_000);
    expect(probe).toHaveBeenCalledTimes(3);
    monitor.stop();
  });

  it('ignora resultados tardíos de sondas canceladas y no actualiza tras stop', async () => {
    let resolveFirst: (outcome: ProbeOutcome) => void = () => undefined;
    const first = new Promise<ProbeOutcome>((resolve) => {
      resolveFirst = resolve;
    });
    let calls = 0;
    const probe = vi.fn(async () => {
      calls += 1;
      if (calls === 1) return first;
      return 'online' as ProbeOutcome;
    });
    const { monitor, env } = setup(probe);
    monitor.start();
    env.setOnline(false);
    env.emitOffline();
    // La sonda inicial pertenece a una época anterior a la desconexión.
    resolveFirst('online');
    await flush();
    expect(monitor.getSnapshot().status).toBe('offline');

    env.setOnline(true);
    env.emitOnline();
    await flush();
    expect(monitor.getSnapshot().status).toBe('online');

    // Tras detener el monitor, una sonda en curso no puede cambiar el estado.
    let resolveLate: (outcome: ProbeOutcome) => void = () => undefined;
    const late = new Promise<ProbeOutcome>((resolve) => {
      resolveLate = resolve;
    });
    const lateMonitor = setup(async () => late).monitor;
    lateMonitor.start();
    lateMonitor.stop();
    resolveLate('online');
    await flush();
    expect(lateMonitor.getSnapshot().status).toBe('checking');
    monitor.stop();
  });

  it('no lanza sondas duplicadas simultáneas', async () => {
    let resolve: (outcome: ProbeOutcome) => void = () => undefined;
    const pending = new Promise<ProbeOutcome>((done) => {
      resolve = done;
    });
    const probe = vi.fn(async () => pending);
    const { monitor, env } = setup(probe);
    monitor.start();
    env.emitVisibility();
    env.emitVisibility();
    expect(probe).toHaveBeenCalledTimes(1);
    resolve('online');
    await flush();
    expect(monitor.getSnapshot().status).toBe('online');
    monitor.stop();
  });

  it('no permite que una señal de transporte durante una sonda salte el backoff', async () => {
    let calls = 0;
    let resolveSecond: (outcome: ProbeOutcome) => void = () => undefined;
    const probe = vi.fn(async () => {
      calls += 1;
      if (calls === 1) return 'unreachable' as const;
      if (calls === 2) {
        return await new Promise<ProbeOutcome>((resolve) => {
          resolveSecond = resolve;
        });
      }
      return 'unreachable' as const;
    });
    const { monitor } = setup(probe);
    monitor.start();
    await flush();
    expect(probe).toHaveBeenCalledTimes(1);
    expect(monitor.getSnapshot().status).toBe('server_unavailable');

    await vi.advanceTimersByTimeAsync(1_000);
    expect(probe).toHaveBeenCalledTimes(2);

    // Una respuesta HTTP 401 demuestra que el servidor responde, pero no
    // debe disparar una sonda inmediata en paralelo con la que sigue en curso.
    reportTransportOutcome({ kind: 'response', status: 401 });
    resolveSecond('unreachable');
    await flush();

    expect(probe).toHaveBeenCalledTimes(2);
    expect(monitor.getSnapshot().nextRetryAt).toBe(Date.now() + 2_000);
    await vi.advanceTimersByTimeAsync(1_999);
    expect(probe).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    await flush();
    expect(probe).toHaveBeenCalledTimes(3);
    monitor.stop();
  });

  it('el reintento manual cancela una sonda en curso y comprueba de inmediato', async () => {
    const pending: ((outcome: ProbeOutcome) => void)[] = [];
    const probe = vi.fn(
      () =>
        new Promise<ProbeOutcome>((resolve) => {
          pending.push(resolve);
        }),
    );
    const { monitor } = setup(probe);
    monitor.start();
    expect(probe).toHaveBeenCalledTimes(1);
    monitor.retryNow();
    expect(probe).toHaveBeenCalledTimes(2);
    pending[0]?.('unreachable');
    await flush();
    expect(monitor.getSnapshot().status).toBe('checking');
    pending[1]?.('online');
    await flush();
    expect(monitor.getSnapshot().status).toBe('online');
    monitor.stop();
  });

  it('limpia listeners, timers y suscripción al detenerse', async () => {
    const probe = vi.fn(async () => 'online' as ProbeOutcome);
    const { monitor, env } = setup(probe);
    monitor.start();
    await flush();
    expect(env.listenerCount()).toBe(3);

    monitor.stop();
    expect(env.listenerCount()).toBe(0);
    expect(monitor.isRunning()).toBe(false);

    reportTransportOutcome({ kind: 'transport' });
    expect(monitor.getSnapshot().status).toBe('online');

    await vi.advanceTimersByTimeAsync(300_000);
    expect(probe).toHaveBeenCalledTimes(1);
  });
});
