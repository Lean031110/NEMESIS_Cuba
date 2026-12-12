// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { HttpMovementApi } from '../game/httpMovementApi';
import { SessionProvider, useSession } from './SessionProvider';
import { logout } from '../auth/authApi';

vi.mock('../auth/authApi', async (original) => ({
  ...(await original<typeof import('../auth/authApi')>()),
  getSession: async () => ({ ok: true, data: { character: { worldId: 'barrio' } } }),
  logout: vi.fn(),
}));
vi.mock('./presenceClient', () => ({ startPresence: () => ({ stop() {} }) }));
afterEach(cleanup);

it('cancela posición antes de revocar la cookie, incluye montajes tardíos y recupera el transporte tras 403', async () => {
  const fetchImpl = vi
    .fn<typeof fetch>()
    .mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) =>
          init!.signal!.addEventListener('abort', () => reject(new Error('abort')), { once: true }),
        ),
    );
  let latest!: AbortSignal;
  function Probe() {
    const { movementSignal, signOut, signingOut } = useSession();
    latest = movementSignal;
    return <button onClick={() => void signOut()}>{signingOut ? 'cerrando' : 'cerrar'}</button>;
  }
  render(
    <SessionProvider>
      <Probe />
    </SessionProvider>,
  );
  const initial = latest;
  const client = new HttpMovementApi({ worldId: 'barrio', sessionSignal: initial, fetchImpl });
  const reading = client.getState();
  let finish!: () => void;
  vi.mocked(logout).mockImplementationOnce(() => {
    expect(initial.aborted).toBe(true);
    return new Promise((resolve) => {
      finish = () => resolve({ ok: false, status: 403, error: 'invalid_csrf' });
    });
  });
  fireEvent.click(screen.getByRole('button', { name: 'cerrar' }));
  await screen.findByRole('button', { name: 'cerrando' });
  expect(await reading).toMatchObject({ kind: 'transport' });
  expect(await client.getState()).toMatchObject({ kind: 'transport' });
  expect(
    await client.move({
      direction: 'north',
      sequence: 1,
      expectedVersion: 1,
      idempotencyKey: 'old',
      signal: new AbortController().signal,
    }),
  ).toMatchObject({ kind: 'transport' });
  expect(fetchImpl).toHaveBeenCalledTimes(1);
  await act(async () => finish());
  await waitFor(() => expect(latest).not.toBe(initial));
  expect(latest.aborted).toBe(false);
  fetchImpl.mockResolvedValueOnce(Response.json({ worldId: 'barrio', version: 2 }));
  expect(
    await new HttpMovementApi({ worldId: 'barrio', sessionSignal: latest, fetchImpl }).getState(),
  ).toMatchObject({ version: 2 });
});
