// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { PhoneApi } from '../api/phoneApi';
import type { AuthSession } from '../auth/authApi';
import { HomeApp } from './HomeApp';

it('presenta la respuesta lenta y solo entonces permite otro sondeo', async () => {
  vi.useFakeTimers();
  let finish!: (value: unknown) => void;
  const life = vi.fn(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const api = { life, clock: async () => null, wallet: async () => null } as unknown as PhoneApi;
  const session = { character: { name: 'Ana', characterId: 'a' } } as AuthSession;
  const view = render(
    <HomeApp
      api={api}
      session={session}
      summary={null}
      onNavigate={() => {}}
      onCopyId={() => {}}
    />,
  );
  try {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(31000);
    });
    expect(life).toHaveBeenCalledTimes(1);
    await act(async () => finish({ energy: 73, hunger: 52 }));
    expect(screen.getByTestId('home-energy').textContent).toBe('73%');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15000);
    });
    expect(life).toHaveBeenCalledTimes(2);
  } finally {
    view.unmount();
    vi.useRealTimers();
  }
});

it('muestra el reloj con vida no disponible sin presentar cero energía', async () => {
  const api = {
    life: async () => {
      throw Error('indisponible');
    },
    clock: async () => ({ tick: 123, worldTimeMs: 1234 }),
    wallet: async () => ({ balances: { CUP: 240 } }),
  } as unknown as PhoneApi;
  const view = render(
    <HomeApp
      api={api}
      session={{ character: { name: 'Ana', characterId: 'a' } } as AuthSession}
      summary={null}
      onNavigate={() => {}}
      onCopyId={() => {}}
    />,
  );
  try {
    await screen.findByText('tick 123');
    expect(screen.getByTestId('home-energy').textContent).toBe('—');
    expect(screen.queryByRole('progressbar', { name: 'Energía' })).toBeNull();
  } finally {
    view.unmount();
  }
});
