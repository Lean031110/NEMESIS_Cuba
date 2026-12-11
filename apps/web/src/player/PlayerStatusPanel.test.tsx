// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { PlayerStatusPanel } from './PlayerStatusPanel';
import type { PlayerStatusApi, PlayerStatusLoad } from './playerStatusApi';

const life = {
  worldId: 'nemesis-cuba',
  characterId: 'char-1',
  energy: 65,
  hunger: 92,
  mood: 'bien',
  siesta: null,
  timeOffsetMs: 0,
  siestaWorldStartMs: null,
  version: 3,
  updatedAtMs: 1_796_737_000_000,
  worldTimeMs: 1_796_737_000_000,
};

const wallet = {
  worldId: 'nemesis-cuba',
  characterId: 'char-1',
  balances: { CUP: 12_600, NEM: 500, 'CUP-R': 0 },
};

const clock = {
  worldId: 'nemesis-cuba',
  worldTimeMs: 1_796_737_000_000,
  tick: 42,
  tickMs: 1_000,
  paused: false,
  pausedAtMs: null,
  pauseReason: null,
  version: 1,
};

const success: PlayerStatusLoad = {
  life: { ok: true, data: life },
  wallet: { ok: true, data: wallet },
  clock: { ok: true, data: clock },
};

class FakeStatusApi implements PlayerStatusApi {
  calls = 0;

  constructor(private readonly responses: Array<PlayerStatusLoad>) {}

  async load(): Promise<PlayerStatusLoad> {
    const index = Math.min(this.calls, this.responses.length - 1);
    this.calls += 1;
    const response = this.responses[index];
    if (response === undefined) {
      throw new Error('sin respuesta de prueba');
    }
    return response;
  }
}

afterEach(cleanup);

describe('PlayerStatusPanel', () => {
  it('muestra carga y después los datos confirmados del servidor', async () => {
    const api = new FakeStatusApi([success]);
    render(<PlayerStatusPanel api={api} worldId="nemesis-cuba" />);

    expect(screen.getByTestId('player-status-loading')).toBeTruthy();

    const content = await screen.findByTestId('player-status-content');
    expect(content.textContent).toContain('Ánimo: Bien');
    expect(screen.getByTestId('balance-cup').textContent).toContain('126,00 CUP');

    const energy = within(screen.getByTestId('meter-energy')).getByRole('progressbar');
    expect(energy.getAttribute('aria-valuenow')).toBe('65');
    expect(screen.getByTestId('world-clock').textContent).not.toBe('');
  });

  it('permite reintentar una sección caída sin ocultar las demás', async () => {
    const first: PlayerStatusLoad = {
      ...success,
      life: { ok: false, status: 503, error: 'world_not_bootstrapped' },
    };
    const api = new FakeStatusApi([first, success]);
    render(<PlayerStatusPanel api={api} worldId="nemesis-cuba" />);

    await screen.findByText('No se pudo cargar necesidades');
    expect(screen.getByTestId('balance-cup')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));

    await waitFor(() => expect(api.calls).toBe(2));
    await screen.findByTestId('meter-energy');
    expect(screen.queryByText('No se pudo cargar necesidades')).toBeNull();
  });

  it('notifica la sesión caducada al contenedor', async () => {
    const onUnauthorized = vi.fn();
    const api = new FakeStatusApi([
      {
        ...success,
        life: { ok: false, status: 401, error: 'unauthenticated' },
      },
    ]);
    render(<PlayerStatusPanel api={api} worldId="nemesis-cuba" onUnauthorized={onUnauthorized} />);

    await waitFor(() => expect(onUnauthorized).toHaveBeenCalledTimes(1));
    await screen.findByText('Tu sesión ha caducado. Entra de nuevo.');
  });

  it('si todo falla, muestra un error único y ninguna cifra inventada', async () => {
    const failure = { ok: false, status: 0, error: 'transport' } as const;
    const api = new FakeStatusApi([{ life: failure, wallet: failure, clock: failure }]);
    render(<PlayerStatusPanel api={api} worldId="nemesis-cuba" />);

    await screen.findByText('No se pudo cargar tu estado');
    expect(screen.queryByTestId('player-status-content')).toBeNull();
    expect(screen.queryByTestId('balance-cup')).toBeNull();
  });
});
