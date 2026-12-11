// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AuthPanel } from './AuthPanel';
import type { AuthPanelApi, AuthResult, AuthSession, RegisterOutcome } from './authApi';

const session: AuthSession = {
  account: {
    accountId: 'acc-1',
    username: 'lean',
    email: 'lean@example.test',
    emailVerified: true,
  },
  character: { characterId: 'char-1', name: 'lean', worldId: 'nemesis-cuba' },
  expiresAt: '2026-12-10T00:00:00.000Z',
};

type Result<T> = AuthResult<T>;

class FakeAuthApi implements AuthPanelApi {
  calls = {
    login: 0,
    register: 0,
    verifyEmail: 0,
    resendVerification: 0,
    forgotPassword: 0,
    resetPassword: 0,
  };

  loginResult: Result<AuthSession> = { ok: true, data: session };
  registerResult: Result<RegisterOutcome> = {
    ok: true,
    data: { verification: { required: true }, account: { username: 'jugador_uno' } },
  };
  verifyResult: Result<{ verified: true }> = { ok: true, data: { verified: true } };
  resendResult: Result<{ status: string }> = { ok: true, data: { status: 'sent' } };
  forgotResult: Result<{ status: string }> = { ok: true, data: { status: 'sent' } };
  resetResult: Result<{ reset: true }> = { ok: true, data: { reset: true } };
  loginGate: Promise<void> | null = null;

  async login(): Promise<Result<AuthSession>> {
    this.calls.login += 1;
    if (this.loginGate !== null) {
      await this.loginGate;
    }
    return this.loginResult;
  }

  async register(): Promise<Result<RegisterOutcome>> {
    this.calls.register += 1;
    return this.registerResult;
  }

  async verifyEmail(): Promise<Result<{ verified: true }>> {
    this.calls.verifyEmail += 1;
    return this.verifyResult;
  }

  async resendVerification(): Promise<Result<{ status: string }>> {
    this.calls.resendVerification += 1;
    return this.resendResult;
  }

  async forgotPassword(): Promise<Result<{ status: string }>> {
    this.calls.forgotPassword += 1;
    return this.forgotResult;
  }

  async resetPassword(): Promise<Result<{ reset: true }>> {
    this.calls.resetPassword += 1;
    return this.resetResult;
  }
}

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve = (): void => undefined;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function submitForm(testId: string): void {
  const button = screen.getByTestId(testId);
  const form = button.closest('form');
  if (form === null) {
    throw new Error(`no hay formulario para ${testId}`);
  }
  fireEvent.submit(form);
}

function fill(testId: string, value: string): void {
  fireEvent.change(screen.getByTestId(testId), { target: { value } });
}

afterEach(cleanup);

describe('AuthPanel — flujos reales de cuenta', () => {
  it('inicia sesión y entrega la sesión confirmada por la API', async () => {
    const api = new FakeAuthApi();
    const onAuthenticated = vi.fn();
    render(<AuthPanel token={null} onAuthenticated={onAuthenticated} api={api} />);

    fill('identifier', 'lean');
    fill('password', 'clave-de-prueba-2026');
    submitForm('login-submit');

    await waitFor(() => expect(onAuthenticated).toHaveBeenCalledWith(session));
    expect(api.calls.login).toBe(1);
  });

  it('muestra el error del servidor y permite cambiar de pantalla sin arrastrarlo', async () => {
    const api = new FakeAuthApi();
    api.loginResult = { ok: false, status: 401, error: 'invalid_credentials' };
    render(<AuthPanel token={null} onAuthenticated={vi.fn()} api={api} />);

    fill('identifier', 'lean');
    fill('password', 'incorrecta');
    submitForm('login-submit');

    await screen.findByTestId('auth-error');
    expect(screen.getByTestId('auth-error').textContent).toContain(
      'Usuario o contraseña incorrectos.',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Crear una cuenta' }));
    expect(screen.queryByTestId('auth-error')).toBeNull();
    expect(screen.getByTestId('register-submit')).toBeTruthy();
  });

  it('evita enviar dos veces mientras la primera petición está en curso', async () => {
    const api = new FakeAuthApi();
    const gate = deferred();
    api.loginGate = gate.promise;
    render(<AuthPanel token={null} onAuthenticated={vi.fn()} api={api} />);

    fill('identifier', 'lean');
    fill('password', 'clave-de-prueba-2026');
    submitForm('login-submit');
    submitForm('login-submit');

    expect(api.calls.login).toBe(1);
    gate.resolve();
    await waitFor(() => expect(screen.getByTestId('login-submit')).toBeTruthy());
  });

  it('registra, muestra el correo y permite reenviar la verificación', async () => {
    const api = new FakeAuthApi();
    render(<AuthPanel token={null} onAuthenticated={vi.fn()} api={api} />);

    fireEvent.click(screen.getByRole('button', { name: 'Crear una cuenta' }));
    fill('username', 'lean');
    fill('email', 'lean@example.test');
    fill('new-password', 'clave-de-prueba-2026');
    submitForm('register-submit');

    await screen.findByTestId('resend-button');
    expect(screen.getByRole('heading', { name: 'Revisa tu correo' })).toBeTruthy();
    expect(screen.getByText(/lean@example\.test/)).toBeTruthy();
    expect(api.calls.register).toBe(1);

    fireEvent.click(screen.getByTestId('resend-button'));
    await waitFor(() =>
      expect(screen.getByTestId('auth-notice').textContent).toContain('Reenviamos'),
    );
    expect(api.calls.resendVerification).toBe(1);
  });

  it('verifica el correo y consume el token para impedir repetirlo', async () => {
    const api = new FakeAuthApi();
    render(
      <AuthPanel
        token={{ kind: 'verify', value: 'token-123' }}
        onAuthenticated={vi.fn()}
        api={api}
      />,
    );

    expect(screen.getByTestId('auth-notice').textContent).toContain('Verificando');
    fireEvent.click(screen.getByTestId('verify-button'));

    await waitFor(() =>
      expect(screen.getByTestId('auth-notice').textContent).toContain('Correo verificado'),
    );
    expect(api.calls.verifyEmail).toBe(1);
    expect(screen.queryByTestId('verify-button')).toBeNull();
  });

  it('informa un enlace inválido y deja entrar manualmente', async () => {
    const api = new FakeAuthApi();
    api.verifyResult = { ok: false, status: 400, error: 'invalid_token' };
    render(
      <AuthPanel
        token={{ kind: 'verify', value: 'token-roto' }}
        onAuthenticated={vi.fn()}
        api={api}
      />,
    );

    fireEvent.click(screen.getByTestId('verify-button'));

    await screen.findByTestId('auth-error');
    expect(screen.getByTestId('auth-error').textContent).toContain('no es válido');
    expect(screen.getByTestId('login-submit')).toBeTruthy();
  });

  it('envía el enlace de recuperación sin revelar si el correo existe', async () => {
    const api = new FakeAuthApi();
    render(<AuthPanel token={null} onAuthenticated={vi.fn()} api={api} />);

    fireEvent.click(screen.getByRole('button', { name: '¿Olvidaste tu contraseña?' }));
    fill('email', 'lean@example.test');
    submitForm('forgot-submit');

    await screen.findByTestId('auth-notice');
    expect(screen.getByTestId('auth-notice').textContent).toContain('Si el correo existe');
    expect(api.calls.forgotPassword).toBe(1);
  });

  it('restablece la contraseña solo si las dos entradas coinciden', async () => {
    const api = new FakeAuthApi();
    render(
      <AuthPanel
        token={{ kind: 'reset', value: 'reset-123' }}
        onAuthenticated={vi.fn()}
        api={api}
      />,
    );

    fill('new-password', 'clave-de-prueba-2026');
    fill('repeat-password', 'otra-clave-2026');
    submitForm('reset-submit');

    await screen.findByTestId('auth-error');
    expect(screen.getByTestId('auth-error').textContent).toContain('no coinciden');
    expect(api.calls.resetPassword).toBe(0);

    fill('repeat-password', 'clave-de-prueba-2026');
    submitForm('reset-submit');

    await waitFor(() =>
      expect(screen.getByTestId('auth-notice').textContent).toContain('Contraseña actualizada'),
    );
    expect(api.calls.resetPassword).toBe(1);
    expect(screen.getByTestId('login-submit')).toBeTruthy();
  });

  it('respeta la validación nativa de los formularios', () => {
    const api = new FakeAuthApi();
    render(<AuthPanel token={null} onAuthenticated={vi.fn()} api={api} />);

    const loginForm = screen.getByTestId('login-submit').closest('form');
    expect(loginForm?.checkValidity()).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Crear una cuenta' }));
    fill('username', 'ab');
    fill('email', 'no-es-correo');
    fill('new-password', 'corta');
    const registerForm = screen.getByTestId('register-submit').closest('form');
    expect(registerForm?.checkValidity()).toBe(false);
  });
});
