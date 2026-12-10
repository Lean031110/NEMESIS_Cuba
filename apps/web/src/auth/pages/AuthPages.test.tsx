// @vitest-environment jsdom
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RouterProvider } from '../../app/router';
import { SessionProvider } from '../../session/SessionProvider';
import type { AuthSession } from '../authApi';

vi.mock('../authApi', () => ({
  login: vi.fn(),
  register: vi.fn(),
  verifyEmail: vi.fn(),
  resendVerification: vi.fn(),
  forgotPassword: vi.fn(),
  resetPassword: vi.fn(),
  getSession: vi.fn(async () => ({ ok: true, data: null })),
  logout: vi.fn(),
  errorMessage: (error: string) => `mensaje:${error}`,
}));

vi.mock('../../character/onboardingApi', () => ({
  onboardingApi: { load: vi.fn(), save: vi.fn() },
}));

import * as authApi from '../authApi';
import { onboardingApi } from '../../character/onboardingApi';
import { LoginPage, RegisterPage, ResetPasswordPage, VerifyEmailPage } from './AuthPages';

const SESSION: AuthSession = {
  account: {
    accountId: 'acc-1',
    username: 'lean',
    email: 'lean@example.test',
    emailVerified: true,
  },
  character: { characterId: 'char-1', name: 'lean', worldId: 'nemesis-cuba' },
  expiresAt: '2026-12-10T00:00:00.000Z',
};

function renderPage(page: React.ReactNode, path: string): void {
  window.history.replaceState({}, '', path);
  render(
    <RouterProvider>
      <SessionProvider>{page}</SessionProvider>
    </RouterProvider>,
  );
}

beforeEach(() => {
  vi.mocked(authApi.getSession).mockResolvedValue({
    ok: false,
    status: 401,
    error: 'unauthenticated',
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.history.replaceState({}, '', '/');
});

describe('registro', () => {
  it('mantiene el envío desactivado hasta cumplir las reglas', () => {
    renderPage(<RegisterPage />, '/registro');
    const submit = screen.getByTestId('register-submit') as HTMLButtonElement;
    expect(submit.disabled).toBe(true);

    fireEvent.change(screen.getByTestId('username'), { target: { value: 'ab' } });
    fireEvent.change(screen.getByTestId('email'), { target: { value: 'no-es-correo' } });
    fireEvent.change(screen.getByTestId('new-password'), { target: { value: 'corta' } });
    fireEvent.change(screen.getByTestId('confirm-password'), { target: { value: 'corta' } });
    fireEvent.click(screen.getByTestId('accept-terms'));
    expect(submit.disabled).toBe(true);

    fireEvent.change(screen.getByTestId('username'), { target: { value: 'lean_cuba' } });
    fireEvent.change(screen.getByTestId('email'), { target: { value: 'lean@example.test' } });
    fireEvent.change(screen.getByTestId('new-password'), {
      target: { value: 'doce-caracteres-ok' },
    });
    fireEvent.change(screen.getByTestId('confirm-password'), {
      target: { value: 'doce-caracteres-ok' },
    });
    expect(submit.disabled).toBe(false);
  });

  it('verifica una sola vez aunque React monte el efecto dos veces', async () => {
    vi.mocked(authApi.verifyEmail).mockResolvedValue({ ok: true, data: { verified: true } });
    window.history.replaceState({}, '', '/verificar-correo?token=token-de-prueba');
    render(
      <StrictMode>
        <RouterProvider>
          <SessionProvider>
            <VerifyEmailPage />
          </SessionProvider>
        </RouterProvider>
      </StrictMode>,
    );

    await waitFor(() => expect(authApi.verifyEmail).toHaveBeenCalledTimes(1));
  });

  it('quita el token de restablecimiento de la URL antes de enviar', async () => {
    vi.mocked(authApi.resetPassword).mockResolvedValue({ ok: true, data: { reset: true } });
    renderPage(<ResetPasswordPage />, '/restablecer?token=token-de-prueba');

    await waitFor(() => expect(window.location.search).toBe(''));
    fireEvent.change(screen.getByLabelText('Contraseña nueva'), {
      target: { value: 'doce-caracteres-ok' },
    });
    fireEvent.change(screen.getByLabelText('Repite la contraseña'), {
      target: { value: 'doce-caracteres-ok' },
    });
    fireEvent.submit(
      screen.getByRole('button', { name: 'Cambiar contraseña' }).closest('form') as HTMLFormElement,
    );

    await waitFor(() =>
      expect(authApi.resetPassword).toHaveBeenCalledWith('token-de-prueba', 'doce-caracteres-ok'),
    );
  });

  it('conserva el resultado de la verificación al recargar la URL', () => {
    renderPage(<VerifyEmailPage />, '/verificar-correo?ok=1');
    expect(screen.getByText('Correo verificado. Ya puedes entrar.')).toBeTruthy();
  });

  it('explica un enlace caducado sin filtrar detalles internos', () => {
    renderPage(<VerifyEmailPage />, '/verificar-correo?error=1');
    expect(screen.getByText(/no es válido o caducó/)).toBeTruthy();
  });

  it('envía el registro y navega a la verificación sin guardar el token', async () => {
    vi.mocked(authApi.register).mockResolvedValue({
      ok: true,
      data: { verification: { required: true }, account: { username: 'jugador_uno' } },
    });
    renderPage(<RegisterPage />, '/registro');

    fireEvent.change(screen.getByTestId('username'), { target: { value: '  lean_cuba  ' } });
    fireEvent.change(screen.getByTestId('email'), { target: { value: ' lean@example.test ' } });
    fireEvent.change(screen.getByTestId('new-password'), {
      target: { value: 'doce-caracteres-ok' },
    });
    fireEvent.change(screen.getByTestId('confirm-password'), {
      target: { value: 'doce-caracteres-ok' },
    });
    fireEvent.click(screen.getByTestId('accept-terms'));
    fireEvent.submit(screen.getByTestId('register-submit').closest('form') as HTMLFormElement);

    await waitFor(() => expect(authApi.register).toHaveBeenCalledTimes(1));
    expect(authApi.register).toHaveBeenCalledWith({
      username: 'lean_cuba',
      email: 'lean@example.test',
      password: 'doce-caracteres-ok',
    });
    await waitFor(() => expect(window.location.pathname).toBe('/verificar-correo'));
    expect(window.location.search).toContain('sent=1');
    expect(window.location.search).not.toContain('token');
  });

  it('muestra el error real del servidor', async () => {
    vi.mocked(authApi.register).mockResolvedValue({
      ok: false,
      status: 409,
      error: 'username_taken',
    });
    renderPage(<RegisterPage />, '/registro');
    fireEvent.change(screen.getByTestId('username'), { target: { value: 'lean_cuba' } });
    fireEvent.change(screen.getByTestId('email'), { target: { value: 'lean@example.test' } });
    fireEvent.change(screen.getByTestId('new-password'), {
      target: { value: 'doce-caracteres-ok' },
    });
    fireEvent.change(screen.getByTestId('confirm-password'), {
      target: { value: 'doce-caracteres-ok' },
    });
    fireEvent.click(screen.getByTestId('accept-terms'));
    fireEvent.submit(screen.getByTestId('register-submit').closest('form') as HTMLFormElement);

    await screen.findByText('mensaje:username_taken');
  });
});

describe('inicio de sesión', () => {
  it('restaura la sesión y entra al juego', async () => {
    vi.mocked(authApi.login).mockResolvedValue({ ok: true, data: SESSION });
    vi.mocked(onboardingApi.load).mockResolvedValue({
      ok: true,
      data: {
        worldId: 'nemesis-cuba',
        characterId: 'char-1',
        displayName: 'lean',
        origin: null,
        appearance: null,
        completed: true,
        completedAt: null,
        version: 1,
      },
    });
    renderPage(<LoginPage />, '/entrar');

    fireEvent.change(screen.getByTestId('identifier'), { target: { value: 'lean' } });
    fireEvent.change(screen.getByTestId('password'), { target: { value: 'secreta-de-12' } });
    fireEvent.submit(screen.getByTestId('login-submit').closest('form') as HTMLFormElement);

    await waitFor(() => expect(authApi.login).toHaveBeenCalledWith('lean', 'secreta-de-12'));
    await waitFor(() => expect(window.location.pathname).toBe('/juego'));
  });

  it('lleva a crear el personaje si falta la configuración inicial', async () => {
    vi.mocked(authApi.login).mockResolvedValue({ ok: true, data: SESSION });
    vi.mocked(onboardingApi.load).mockResolvedValue({
      ok: true,
      data: {
        worldId: 'nemesis-cuba',
        characterId: 'char-1',
        displayName: 'lean',
        origin: null,
        appearance: null,
        completed: false,
        completedAt: null,
        version: 1,
      },
    });
    renderPage(<LoginPage />, '/entrar');
    fireEvent.change(screen.getByTestId('identifier'), { target: { value: 'lean@example.test' } });
    fireEvent.change(screen.getByTestId('password'), { target: { value: 'secreta-de-12' } });
    fireEvent.submit(screen.getByTestId('login-submit').closest('form') as HTMLFormElement);

    await waitFor(() => expect(window.location.pathname).toBe('/crear-personaje'));
  });

  it('muestra credenciales inválidas sin revelar la causa', async () => {
    vi.mocked(authApi.login).mockResolvedValue({
      ok: false,
      status: 401,
      error: 'invalid_credentials',
    });
    renderPage(<LoginPage />, '/entrar');
    fireEvent.change(screen.getByTestId('identifier'), { target: { value: 'lean' } });
    fireEvent.change(screen.getByTestId('password'), { target: { value: 'mala' } });
    fireEvent.submit(screen.getByTestId('login-submit').closest('form') as HTMLFormElement);

    await screen.findByText('mensaje:invalid_credentials');
  });
});
