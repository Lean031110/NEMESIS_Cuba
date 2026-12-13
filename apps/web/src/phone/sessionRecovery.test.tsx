// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { PhoneApi } from '../api/phoneApi';
import type { AuthSession } from '../auth/authApi';
import { EconomyApp } from './EconomyApp';
import { MissionsApp } from './MissionsApp';
import { ProfileApp } from './ProfileApp';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it.each(['economy', 'missions', 'profile'])(
  'recupera la lectura de %s después de una cancelación sin recrear el teléfono',
  async (app) => {
    const old = new AbortController();
    const read = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((_, reject) =>
            old.signal.addEventListener('abort', () => reject(Error('cancelada'))),
          ),
      )
      .mockResolvedValue(
        app === 'economy'
          ? { balances: { CUP: 500, NEM: 0, 'CUP-R': 0 } }
          : app === 'missions'
            ? {
                items: [
                  {
                    missionId: 'm',
                    title: 'Misión recuperada',
                    description: 'x',
                    current: 0,
                    target: 1,
                    rewardCupMinor: 10,
                  },
                ],
              }
            : { name: 'Perfil recuperado', visibility: {} },
      );
    const api = {
      wallet: read,
      cadecaRate: async () => ({ rateVersion: 3 }),
      economyCompanies: vi.fn(async () => []),
      economyVacancies: vi.fn(async () => []),
      products: async () => [],
      revolicoListings: async () => [],
      missions: read,
      profile: read,
    } as unknown as PhoneApi;
    vi.stubGlobal('fetch', async () => Response.json({ emailVerified: true }));
    const session = {
      character: { name: 'Ana', characterId: 'a' },
      account: { username: 'ana' },
    } as AuthSession;
    const page = (sessionSignal: AbortSignal) =>
      app === 'economy' ? (
        <EconomyApp api={api} onChanged={() => {}} sessionSignal={sessionSignal} />
      ) : app === 'missions' ? (
        <MissionsApp api={api} onChanged={() => {}} sessionSignal={sessionSignal} />
      ) : (
        <ProfileApp api={api} session={session} onCopyId={() => {}} sessionSignal={sessionSignal} />
      );
    const view = render(page(old.signal));
    old.abort();
    view.rerender(page(new AbortController().signal));
    await screen.findByText(
      app === 'economy'
        ? 'tasa v3'
        : app === 'missions'
          ? 'Misión recuperada'
          : 'Perfil recuperado',
    );
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    if (app === 'economy') {
      expect(api.economyCompanies).toHaveBeenCalledTimes(2);
      expect(api.economyVacancies).toHaveBeenCalledTimes(2);
    }
    expect(view.container.querySelector('.inline-error')).toBeNull();
  },
);
