// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { WorldApp } from './WorldApp';
import type { AuthSession } from '../auth/authApi';
import type { PhoneApi } from '../api/phoneApi';
vi.mock('../game/GameView', () => ({ GameView: () => null }));
it('una carga inicial lenta no hace retroceder el reloj ya confirmado por el sondeo', async () => {
  vi.useFakeTimers();
  try {
    let done!: () => void;
    const delay = new Promise<void>((r) => {
      done = r;
    });
    const latest = Date.UTC(2026, 0, 1, 12, 0, 5);
    const api = {
      clock: vi
        .fn()
        .mockResolvedValueOnce({ worldTimeMs: latest - 5000, version: 1 })
        .mockResolvedValue({ worldTimeMs: latest, version: 1 }),
      life: vi.fn().mockResolvedValue({ energy: 100, hunger: 100, version: 1, siesta: null }),
      position: () => delay.then(() => null),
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
      await vi.advanceTimersByTimeAsync(5000);
    });
    const value = new Date(latest).toLocaleTimeString('es-CU');
    expect(screen.getByText(value)).toBeTruthy();
    await act(async () => {
      done();
      await delay;
    });
    expect(screen.getByText(value)).toBeTruthy();
  } finally {
    cleanup();
    vi.useRealTimers();
  }
});
