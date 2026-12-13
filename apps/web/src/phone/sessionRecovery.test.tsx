// @vitest-environment jsdom
import { act, fireEvent, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PhoneApi } from '../api/phoneApi';
import { session, wallet } from './phoneFixtures.test-support';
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
    const api = new PhoneApi(session.character);
    const cancelled = () =>
      new Promise<never>((_, reject) =>
        old.signal.addEventListener('abort', () => reject(Error('cancelada')), { once: true }),
      );
    const read =
      app === 'economy'
        ? vi.spyOn(api, 'wallet').mockImplementationOnce(cancelled).mockResolvedValue(wallet)
        : app === 'missions'
          ? vi
              .spyOn(api, 'missions')
              .mockImplementationOnce(cancelled)
              .mockResolvedValue({
                items: [
                  {
                    worldId: api.worldId,
                    missionId: 'm',
                    title: 'Misión recuperada',
                    description: 'x',
                    condition: { type: 'movement_count', min: 1 },
                    rewardCupMinor: 10,
                    active: true,
                    version: 1,
                    current: 0,
                    target: 1,
                    completed: false,
                    startsAtMs: null,
                    expiresAtMs: null,
                    availability: 'available',
                    available: true,
                    claimStatus: 'none',
                    journalId: null,
                  },
                ],
              })
          : vi
              .spyOn(api, 'profile')
              .mockImplementationOnce(cancelled)
              .mockResolvedValue({
                worldId: api.worldId,
                characterId: api.characterId,
                name: 'Perfil recuperado',
                bio: null,
                city: null,
                province: null,
                occupation: null,
                avatarKey: null,
                visibility: {
                  bio: false,
                  city: false,
                  province: false,
                  occupation: false,
                  avatar: false,
                },
                version: 1,
                updatedAt: null,
              });
    vi.spyOn(api, 'cadecaRate').mockResolvedValue({
      rateVersion: 3,
      rateMinor: 100,
      spreadBp: 0,
      minNem: 1,
      maxNem: 10,
      dailyCapNem: 100,
      quoteTtlMs: 60000,
    });
    vi.spyOn(api, 'products').mockResolvedValue([]);
    vi.spyOn(api, 'revolicoListings').mockResolvedValue([]);
    vi.spyOn(api, 'economyCompanies').mockResolvedValue([]);
    vi.spyOn(api, 'economyVacancies').mockResolvedValue([]);
    vi.stubGlobal('fetch', async () => Response.json({ emailVerified: true }));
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

it('un borrador conserva la versión editada al recuperar la sesión', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ emailVerified: true }));
  const api = new PhoneApi(session.character);
  const first = {
    worldId: api.worldId,
    characterId: api.characterId,
    name: 'Perfil recuperado',
    bio: null,
    city: null,
    province: null,
    occupation: null,
    avatarKey: null,
    visibility: {
      bio: false,
      city: false,
      province: false,
      occupation: false,
      avatar: false,
    },
    version: 1,
    updatedAt: null,
  };
  const read = vi
    .spyOn(api, 'profile')
    .mockResolvedValueOnce(first)
    .mockResolvedValue({ ...first, version: 2, city: 'Cambio remoto' });
  const save = vi.spyOn(api, 'updateProfile').mockRejectedValue(Error('conflicto'));
  const page = () => (
    <ProfileApp
      api={api}
      session={session}
      onCopyId={() => {}}
      sessionSignal={new AbortController().signal}
    />
  );
  const view = render(page());
  await screen.findByText('Perfil recuperado');
  const field = view.container.querySelector('input[name=city]')!;
  fireEvent.change(field, { target: { value: 'Borrador' } });
  await act(async () => view.rerender(page()));
  expect(read).toHaveBeenCalledTimes(2);
  let rejectSave!: (reason: Error) => void;
  save.mockImplementationOnce(
    () =>
      new Promise((_, reject) => {
        rejectSave = reject;
      }),
  );
  fireEvent.submit(field.closest('form')!);
  expect(field.matches(':disabled')).toBe(true);
  expect(view.container.querySelector('input[name=showCity]')!.matches(':disabled')).toBe(true);
  await act(async () => rejectSave(Error('respuesta perdida')));
  expect(field.matches(':disabled')).toBe(false);
  expect(save).toHaveBeenCalledWith(
    expect.objectContaining({ expectedVersion: 1, city: 'Borrador' }),
  );
  const reload = screen.getByRole('button', { name: /Descartar cambios/ });
  read.mockRejectedValueOnce(Error('sin conexión'));
  await act(async () => {
    fireEvent.click(reload);
  });
  expect((field as HTMLInputElement).value).toBe('Borrador');
  await act(async () => {
    fireEvent.click(reload);
  });
  const remote = view.container.querySelector<HTMLInputElement>('input[name=city]')!;
  expect(remote.value).toBe('Cambio remoto');
  fireEvent.change(remote, { target: { value: 'Nueva edición' } });
  await act(async () => {
    fireEvent.submit(remote.closest('form')!);
  });
  expect(save).toHaveBeenLastCalledWith(
    expect.objectContaining({ expectedVersion: 2, city: 'Nueva edición' }),
  );
});
