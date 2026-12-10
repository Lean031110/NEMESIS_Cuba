// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RouterProvider } from '../../app/router';

vi.mock('../../session/SessionProvider', () => ({
  useSession: () => ({
    session: {
      account: {
        accountId: 'acc-1',
        username: 'lean',
        email: 'lean@example.test',
        emailVerified: true,
      },
      character: { characterId: 'char-1', name: 'lean', worldId: 'nemesis-cuba' },
      expiresAt: '2026-12-10T00:00:00.000Z',
    },
    setSession: vi.fn(),
    refresh: vi.fn(),
    signOut: vi.fn(),
    signingOut: false,
  }),
}));

vi.mock('../onboardingApi', () => ({
  onboardingApi: { load: vi.fn(), save: vi.fn() },
  onboardingErrorMessage: (error: string) => `error:${error}`,
}));

import { onboardingApi } from '../onboardingApi';
import { CharacterOnboardingPage } from './CharacterOnboardingPage';

const VIEW = {
  worldId: 'nemesis-cuba',
  characterId: 'char-1',
  displayName: 'lean',
  origin: null,
  appearance: null,
  completed: false,
  completedAt: null,
  version: 1,
};

function renderPage(): void {
  window.history.replaceState({}, '', '/crear-personaje');
  render(
    <RouterProvider>
      <CharacterOnboardingPage />
    </RouterProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('configuración inicial del personaje', () => {
  it('recorre los pasos y guarda el cuerpo real en el servidor', async () => {
    vi.mocked(onboardingApi.load).mockResolvedValue({ ok: true, data: VIEW });
    vi.mocked(onboardingApi.save).mockResolvedValue({
      ok: true,
      data: {
        onboarding: {
          ...VIEW,
          completed: true,
          origin: {
            provinceId: 'cu-la-habana',
            municipalityId: 'cu-la-habana-playa',
            provinceName: 'La Habana',
            municipalityName: 'Playa',
            label: 'Playa, La Habana',
            catalogVersion: '1.0.0',
          },
        },
        replayed: false,
      },
    });
    renderPage();

    await screen.findByText(/Paso 1 · Presentación/);
    fireEvent.click(screen.getByText('Continuar'));

    await screen.findByText(/Paso 2 · Identidad/);
    fireEvent.change(screen.getByLabelText('Nombre visible'), {
      target: { value: 'Lean del Caribe' },
    });
    fireEvent.click(screen.getByText('Continuar'));

    await screen.findByText(/Paso 3 · Apariencia/);
    fireEvent.click(screen.getByRole('button', { name: /Gorra/ }));
    fireEvent.click(screen.getByText('Continuar'));

    await screen.findByText(/Paso 4 · Origen/);
    fireEvent.change(screen.getByLabelText('Provincia o municipio especial'), {
      target: { value: 'cu-la-habana' },
    });
    fireEvent.change(await screen.findByLabelText('Municipio'), {
      target: { value: 'cu-la-habana-playa' },
    });
    fireEvent.click(screen.getByText('Continuar'));

    await screen.findByText(/Paso 5 · Resumen/);
    expect(screen.getAllByText(/Playa/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByText('Continuar'));

    await screen.findByText(/Paso 6 · Confirmación/);
    fireEvent.click(screen.getByText('Confirmar y guardar'));

    await waitFor(() => expect(onboardingApi.save).toHaveBeenCalledTimes(1));
    expect(onboardingApi.save).toHaveBeenCalledWith('nemesis-cuba', {
      displayName: 'Lean del Caribe',
      origin: { provinceId: 'cu-la-habana', municipalityId: 'cu-la-habana-playa' },
      appearance: expect.objectContaining({
        skin: 'skin-canela',
        accessory: 'accessory-gorra',
      }),
    });
    await screen.findByText(/Tu historia empieza en Playa, La Habana/);
  });

  it('bloquea el nombre inválido antes de avanzar', async () => {
    vi.mocked(onboardingApi.load).mockResolvedValue({ ok: true, data: VIEW });
    renderPage();
    await screen.findByText(/Paso 1 · Presentación/);
    fireEvent.click(screen.getByText('Continuar'));
    fireEvent.change(screen.getByLabelText('Nombre visible'), { target: { value: 'x' } });
    expect((screen.getByText('Continuar') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('El nombre no es válido.')).toBeTruthy();
  });

  it('no permite guardar sin municipio cuando la provincia los tiene', async () => {
    vi.mocked(onboardingApi.load).mockResolvedValue({ ok: true, data: VIEW });
    renderPage();
    await screen.findByText(/Paso 1 · Presentación/);
    fireEvent.click(screen.getByText('Continuar'));
    fireEvent.change(screen.getByLabelText('Nombre visible'), { target: { value: 'Lean' } });
    fireEvent.click(screen.getByText('Continuar'));
    fireEvent.click(screen.getByText('Continuar'));
    fireEvent.change(screen.getByLabelText('Provincia o municipio especial'), {
      target: { value: 'cu-la-habana' },
    });
    expect((screen.getByText('Continuar') as HTMLButtonElement).disabled).toBe(true);
  });

  it('muestra el resumen bloqueado si ya está configurado', async () => {
    vi.mocked(onboardingApi.load).mockResolvedValue({
      ok: true,
      data: {
        ...VIEW,
        completed: true,
        completedAt: '2026-12-10T00:00:00.000Z',
        origin: {
          provinceId: 'cu-la-habana',
          municipalityId: 'cu-la-habana-playa',
          provinceName: 'La Habana',
          municipalityName: 'Playa',
          label: 'Playa, La Habana',
          catalogVersion: '1.0.0',
        },
      },
    });
    renderPage();
    await screen.findByText('Personaje configurado');
    expect(screen.getByText(/La configuración inicial ya está confirmada/)).toBeTruthy();
  });

  it('informa del bloqueo devuelto por el servidor', async () => {
    vi.mocked(onboardingApi.load).mockResolvedValue({ ok: true, data: VIEW });
    vi.mocked(onboardingApi.save).mockResolvedValue({
      ok: false,
      status: 409,
      error: 'onboarding_locked',
    });
    renderPage();
    await screen.findByText(/Paso 1 · Presentación/);
    fireEvent.click(screen.getByText('Continuar'));
    fireEvent.change(screen.getByLabelText('Nombre visible'), { target: { value: 'Lean' } });
    fireEvent.click(screen.getByText('Continuar'));
    fireEvent.click(screen.getByText('Continuar'));
    fireEvent.change(screen.getByLabelText('Provincia o municipio especial'), {
      target: { value: 'cu-isla-de-la-juventud' },
    });
    fireEvent.click(screen.getByText('Continuar'));
    fireEvent.click(screen.getByText('Continuar'));
    fireEvent.click(screen.getByText('Confirmar y guardar'));
    await screen.findByText('error:onboarding_locked');
  });
});
