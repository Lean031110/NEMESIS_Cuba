// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionProvider, useSession } from '../session/SessionProvider';
import { ConnectivityProvider } from './ConnectivityProvider';
import { useConnectivity } from './ConnectivityContext';
import { ConnectivityMonitor, type MonitorEnvironment, type ProbeOutcome } from './index';

function createEnv(initialOnline = true) {
  let online = initialOnline;
  const listeners = {
    online: new Set<() => void>(),
    offline: new Set<() => void>(),
    visibility: new Set<() => void>(),
  };
  const env: MonitorEnvironment = {
    isOnline: () => online,
    isVisible: () => true,
    onOnline: (listener) => {
      listeners.online.add(listener);
      return () => listeners.online.delete(listener);
    },
    onOffline: (listener) => {
      listeners.offline.add(listener);
      return () => listeners.offline.delete(listener);
    },
    onVisibility: (listener) => {
      listeners.visibility.add(listener);
      return () => listeners.visibility.delete(listener);
    },
  };
  return {
    env,
    setOnline: (value: boolean) => {
      online = value;
    },
    emitOffline: () => {
      for (const listener of [...listeners.offline]) listener();
    },
    emitOnline: () => {
      for (const listener of [...listeners.online]) listener();
    },
  };
}

function setupMonitor(
  probe: (signal: AbortSignal) => Promise<ProbeOutcome> = async () => 'online' as const,
  online = true,
) {
  const environment = createEnv(online);
  const monitor = new ConnectivityMonitor({
    probe,
    environment: environment.env,
    jitter: () => 0,
    subscribeTransport: false,
  });
  return { monitor, probe, environment };
}

function Consumer({ label }: { readonly label: string }) {
  const { state, isOnline, isDegraded, retry, dismissRecovery } = useConnectivity();
  return (
    <div
      data-testid={`consumer-${label}`}
      data-status={state.status}
      data-online={String(isOnline)}
      data-degraded={String(isDegraded)}
    >
      <span>{state.status}</span>
      <button type="button" onClick={retry}>
        reintentar-{label}
      </button>
      <button type="button" onClick={dismissRecovery}>
        cerrar-aviso-{label}
      </button>
    </div>
  );
}

beforeEach(() => {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, value: true });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('connectivity — integración React', () => {
  it('monta el proveedor, expone el hook y actualiza a todos los consumidores', async () => {
    const { monitor } = setupMonitor();
    render(
      <ConnectivityProvider monitor={monitor}>
        <Consumer label="a" />
        <Consumer label="b" />
      </ConnectivityProvider>,
    );

    await waitFor(() =>
      expect(screen.getByTestId('consumer-a').getAttribute('data-status')).toBe('online'),
    );
    expect(screen.getByTestId('consumer-b').getAttribute('data-status')).toBe('online');
    expect(screen.queryByTestId('connectivity-banner')).toBeNull();
  });

  it('muestra el aviso de desconexión y el de recuperación una sola vez', async () => {
    const { monitor, environment } = setupMonitor();
    render(
      <ConnectivityProvider monitor={monitor}>
        <Consumer label="a" />
        <Consumer label="b" />
      </ConnectivityProvider>,
    );
    await waitFor(() =>
      expect(screen.getByTestId('consumer-a').getAttribute('data-status')).toBe('online'),
    );

    act(() => {
      environment.setOnline(false);
      environment.emitOffline();
    });
    expect(screen.getByTestId('connectivity-banner').getAttribute('data-status')).toBe('offline');
    expect(screen.getByTestId('connectivity-banner').getAttribute('data-failure')).toBe('offline');
    expect(screen.getByText('Sin conexión a Internet')).toBeTruthy();
    expect(screen.getByTestId('consumer-a').getAttribute('data-degraded')).toBe('true');
    expect(screen.getByTestId('consumer-b').getAttribute('data-status')).toBe('offline');
    // El texto distingue la última respuesta real del servidor de la sincronización de datos.
    expect(screen.getByText(/Última respuesta real del servidor/)).toBeTruthy();
    expect(screen.getByText(/última sincronización de cada módulo/)).toBeTruthy();

    act(() => {
      environment.setOnline(true);
      environment.emitOnline();
    });
    expect(screen.getByTestId('consumer-a').getAttribute('data-status')).toBe('reconnecting');

    await waitFor(() =>
      expect(screen.getByTestId('consumer-a').getAttribute('data-status')).toBe('online'),
    );
    expect(screen.getByText('Conexión recuperada')).toBeTruthy();
    expect(screen.getByTestId('connectivity-banner').getAttribute('data-status')).toBe('online');

    fireEvent.click(screen.getByRole('button', { name: 'Entendido' }));
    expect(screen.queryByTestId('connectivity-banner')).toBeNull();
  });

  it('el botón Reintentar del aviso vuelve a consultar la API', async () => {
    const probe = vi.fn(async () => 'online' as const);
    const { monitor, environment } = setupMonitor(probe);
    render(
      <ConnectivityProvider monitor={monitor}>
        <Consumer label="a" />
      </ConnectivityProvider>,
    );
    await waitFor(() =>
      expect(screen.getByTestId('consumer-a').getAttribute('data-status')).toBe('online'),
    );
    act(() => {
      environment.setOnline(false);
      environment.emitOffline();
    });
    const before = probe.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(probe.mock.calls.length).toBeGreaterThan(before));
  });

  it('informa de servidor no disponible sin afirmar que falte Internet en el dispositivo', async () => {
    const probe = vi.fn(async () => 'not_ready' as const);
    const { monitor } = setupMonitor(probe);
    render(
      <ConnectivityProvider monitor={monitor}>
        <Consumer label="a" />
      </ConnectivityProvider>,
    );
    await waitFor(() =>
      expect(screen.getByTestId('consumer-a').getAttribute('data-status')).toBe(
        'server_unavailable',
      ),
    );
    expect(screen.getByText('Servicios de NÉMESIS CUBA no disponibles')).toBeTruthy();
    expect(screen.getByText(/El problema está en los servicios/)).toBeTruthy();
    expect(screen.getByTestId('consumer-a').getAttribute('data-online')).toBe('false');
  });

  it('el servidor no disponible muestra reintento y recupera cuando la API responde', async () => {
    const outcomes: ('not_ready' | 'online')[] = ['not_ready', 'online'];
    const probe = vi.fn(async () => outcomes.shift() ?? 'online');
    const { monitor } = setupMonitor(probe);
    render(
      <ConnectivityProvider monitor={monitor}>
        <Consumer label="a" />
      </ConnectivityProvider>,
    );
    await waitFor(() =>
      expect(screen.getByTestId('consumer-a').getAttribute('data-status')).toBe(
        'server_unavailable',
      ),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() =>
      expect(screen.getByTestId('consumer-a').getAttribute('data-status')).toBe('online'),
    );
    expect(screen.getByText('Conexión recuperada')).toBeTruthy();
  });

  it('funciona en el portal público sin sesión autenticada', async () => {
    const { monitor } = setupMonitor();
    render(
      <ConnectivityProvider monitor={monitor}>
        <main>
          <h1>Portal público</h1>
        </main>
      </ConnectivityProvider>,
    );
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Portal público' })).toBeTruthy(),
    );
    expect(screen.queryByTestId('connectivity-banner')).toBeNull();
  });

  it('funciona en áreas protegidas con sesión restaurada', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/auth/session')) {
        return new Response(
          JSON.stringify({
            account: {
              accountId: 'acc-1',
              username: 'vecina',
              email: 'vecina@example.test',
              emailVerified: true,
            },
            character: {
              characterId: 'char-1',
              name: 'Vecina',
              worldId: 'world-1',
              originTerritoryId: null,
            },
            expiresAt: '2026-12-31T00:00:00.000Z',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ status: 'ready' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    const { monitor } = setupMonitor();

    function Protected() {
      const { session } = useSession();
      const { state } = useConnectivity();
      return (
        <div data-testid="protected" data-session={session?.account.username ?? 'none'}>
          {state.status}
        </div>
      );
    }

    render(
      <ConnectivityProvider monitor={monitor}>
        <SessionProvider>
          <Protected />
        </SessionProvider>
      </ConnectivityProvider>,
    );
    await waitFor(() =>
      expect(screen.getByTestId('protected').getAttribute('data-session')).toBe('vecina'),
    );
    await waitFor(() => expect(screen.getByTestId('protected').textContent).toContain('online'));
  });

  it('exige el proveedor para usar el hook', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<Consumer label="x" />)).toThrow(/ConnectivityProvider/);
    consoleError.mockRestore();
  });
});
