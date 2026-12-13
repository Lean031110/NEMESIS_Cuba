// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PhoneApi } from '../api/phoneApi';
import type { MissionProgressView } from '../api/types';
import { MissionsApp } from './MissionsApp';

const BASE: MissionProgressView = {
  worldId: 'cuba',
  missionId: 'primer-paseo',
  title: 'Primer paseo',
  description: 'Muévete una vez por el barrio.',
  condition: { type: 'movement_count', min: 1 },
  rewardCupMinor: 0,
  active: true,
  version: 1,
  startsAtMs: null,
  expiresAtMs: null,
  current: 0,
  target: 1,
  completed: false,
  availability: 'available',
  available: true,
  claimStatus: 'none',
  journalId: null,
};

function fakeApi(items: MissionProgressView[]): Pick<PhoneApi, 'missions' | 'claimMission'> {
  return {
    missions: vi.fn(async () => ({ items })),
    claimMission: vi.fn(async () => ({
      missionId: 'primer-paseo',
      status: 'paid' as const,
      rewardCupMinor: 0,
      journalId: null,
      balances: null,
      replayed: false,
    })),
  };
}

describe('MissionsApp', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('presenta hora cubana y reintenta una apertura fallida', async () => {
    vi.useFakeTimers();
    const startsAtMs = Date.UTC(2026, 0, 1, 12);
    vi.setSystemTime(startsAtMs - 1000);
    const api = fakeApi([BASE]);
    vi.mocked(api.missions)
      .mockResolvedValueOnce({
        items: [{ ...BASE, availability: 'scheduled', available: false, startsAtMs }],
      })
      .mockRejectedValueOnce(Error('offline'));
    await act(async () => {
      render(<MissionsApp api={api} onChanged={vi.fn()} />);
    });
    expect(screen.getByText(/Disponible desde/).textContent).toMatch(/7:00/);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1200);
    });
    expect(api.missions).toHaveBeenCalledTimes(2);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1100);
    });
    expect(api.missions).toHaveBeenCalledTimes(3);
    expect(screen.queryByText('programada')).toBeNull();
  });
  it('consulta al servidor al abrir y cerrar la ventana sin remontar', async () => {
    vi.useFakeTimers();
    const now = Date.now();
    const api = fakeApi([{ ...BASE, availability: 'expired', available: false }]);
    vi.mocked(api.missions)
      .mockResolvedValueOnce({
        items: [{ ...BASE, availability: 'scheduled', available: false, startsAtMs: now + 1000 }],
      })
      .mockResolvedValueOnce({ items: [{ ...BASE, completed: true, expiresAtMs: now + 2000 }] });
    await act(async () => {
      render(<MissionsApp api={api} onChanged={vi.fn()} />);
    });
    expect(screen.getByText('programada')).toBeTruthy();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1200);
    });
    expect(screen.getByRole('button', { name: 'Reclamar' })).toBeTruthy();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(screen.getByText('caducada')).toBeTruthy();
    expect(api.missions).toHaveBeenCalledTimes(3);
  });

  it('muestra una misión caducada sin permitir reclamarla', async () => {
    render(
      <MissionsApp
        api={fakeApi([{ ...BASE, availability: 'expired', available: false, completed: true }])}
        onChanged={vi.fn()}
      />,
    );

    expect(await screen.findByText('caducada')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Reclamar' })).toBeNull();
  });

  it('reintenta un recibo pendiente aunque haya caducado la ventana', async () => {
    const api = fakeApi([
      {
        ...BASE,
        availability: 'expired',
        available: false,
        completed: true,
        claimStatus: 'pending',
      },
    ]);
    render(<MissionsApp api={api} onChanged={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar cobro' }));
    await waitFor(() => expect(api.claimMission).toHaveBeenCalledWith('primer-paseo'));
  });
  it('muestra una misión programada sin permitir reclamarla', async () => {
    render(
      <MissionsApp
        api={fakeApi([
          {
            ...BASE,
            availability: 'scheduled',
            available: false,
            startsAtMs: Date.UTC(2030, 0, 1),
          },
        ])}
        onChanged={vi.fn()}
      />,
    );

    expect(await screen.findByText('programada')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Reclamar' })).toBeNull();
  });

  it('reclama una misión completada y notifica el cambio', async () => {
    const api = fakeApi([{ ...BASE, current: 1, completed: true }]);
    const onChanged = vi.fn();
    render(<MissionsApp api={api} onChanged={onChanged} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Reclamar' }));

    await waitFor(() => expect(api.claimMission).toHaveBeenCalledWith('primer-paseo'));
    expect(await screen.findByText(/Recompensa pagada/)).toBeTruthy();
    expect(onChanged).toHaveBeenCalled();
  });
});
