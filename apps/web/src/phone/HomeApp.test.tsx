// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { PhoneApi } from '../api/phoneApi';
import { session, LIFE, clock, wallet } from './phoneFixtures.test-support';
import { HomeApp } from './HomeApp';

it('presenta la respuesta lenta y solo entonces permite otro sondeo', async () => {
  vi.useFakeTimers();
  let finish!: (value: typeof LIFE) => void;
  const api = new PhoneApi(LIFE);
  const life = vi.spyOn(api, 'life').mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  vi.spyOn(api, 'clock').mockResolvedValue(clock);
  vi.spyOn(api, 'wallet').mockResolvedValue(wallet);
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
    await act(async () => finish({ ...LIFE, energy: 73, hunger: 52 }));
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
  const api = new PhoneApi(LIFE);
  vi.spyOn(api, 'life').mockRejectedValue(Error('indisponible'));
  vi.spyOn(api, 'clock').mockResolvedValue(clock);
  vi.spyOn(api, 'wallet').mockResolvedValue(wallet);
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
    await screen.findByText('tick 123');
    expect(screen.getByTestId('home-energy').textContent).toBe('—');
    expect(screen.queryByRole('progressbar', { name: 'Energía' })).toBeNull();
  } finally {
    view.unmount();
  }
});
