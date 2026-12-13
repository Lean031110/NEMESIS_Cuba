// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { GameViewProps } from '../game/GameView';
import { WorldApp } from './WorldApp';
import type { AuthSession } from '../auth/authApi';
import type { PhoneApi } from '../api/phoneApi';
vi.mock('../game/GameView', () => ({
  GameView: ({ onConfirmedPosition }: GameViewProps) => (
    <button
      onClick={() =>
        onConfirmedPosition?.({
          worldId: 'world',
          playerId: 'actor',
          x: 9000,
          y: 8000,
          version: 2,
          sequence: 1,
          facing: 'south',
          updatedAtMs: 2,
        })
      }
    >
      Movimiento confirmado
    </button>
  ),
}));
it('una carga inicial lenta no hace retroceder el reloj ya confirmado por el sondeo', async () => {
  vi.useFakeTimers();
  try {
    let done!: () => void;
    const delay = new Promise<void>((r) => {
      done = r;
    });
    let finishRest!: () => void;
    const resting = new Promise<void>((resolve) => {
      finishRest = resolve;
    });
    const latest = Date.UTC(2026, 0, 1, 12, 0, 5);
    const api = {
      clock: vi
        .fn()
        .mockResolvedValueOnce({ worldTimeMs: latest - 5000, version: 1 })
        .mockResolvedValue({ worldTimeMs: latest, version: 1 }),
      life: vi.fn().mockResolvedValue({ energy: 92, hunger: 75, version: 3, siesta: null }),
      rest: () => resting.then(() => ({ energy: 40, hunger: 12, version: 2, siesta: null })),
      position: () =>
        delay.then(() => ({
          worldId: 'world',
          playerId: 'actor',
          x: 1000,
          y: 1000,
          version: 1,
          sequence: 0,
        })),
      neighborhood: async () => null,
      events: async () => ({ items: [] }),
      npcs: async () => ({ items: [] }),
    } as unknown as PhoneApi;
    render(
      <WorldApp
        api={api}
        active
        session={{ character: { worldId: 'world', name: 'Prueba' } } as AuthSession}
        onUnauthorized={() => {}}
        onNavigate={() => {}}
      />,
    );
    await act(async () => {
      screen.getByRole('button', { name: 'Descansar' }).click();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    const value = new Date(latest).toLocaleTimeString('es-CU');
    expect(screen.getByText(value)).toBeTruthy();
    await act(async () => {
      screen.getByRole('button', { name: 'Movimiento confirmado' }).click();
    });
    expect(screen.getByText('9, 8')).toBeTruthy();
    await act(async () => {
      done();
      await delay;
    });
    expect(screen.getByText(value)).toBeTruthy();
    expect(screen.getByText('9, 8')).toBeTruthy();
    expect(screen.getByText('92 / 75')).toBeTruthy();
    await act(async () => {
      finishRest();
      await resting;
    });
    expect(screen.getByText(/Siesta iniciada/)).toBeTruthy();
    expect(screen.getByText('92 / 75')).toBeTruthy();
  } finally {
    cleanup();
    vi.useRealTimers();
  }
});
