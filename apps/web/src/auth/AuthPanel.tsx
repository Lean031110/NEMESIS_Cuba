import { useState, type FormEvent, type JSX } from 'react';
import {
  errorMessage,
  fetchDevMailbox,
  forgotPassword,
  login,
  register,
  resendVerification,
  resetPassword,
  verifyEmail,
  type AuthSession,
  type AuthError,
} from './authApi';

type Mode = 'login' | 'register' | 'forgot' | 'sent' | 'reset';

export interface AuthPanelProps {
  readonly token: { readonly kind: 'verify' | 'reset'; readonly value: string } | null;
  readonly onAuthenticated: (session: AuthSession) => void;
}

export function AuthPanel({ token, onAuthenticated }: AuthPanelProps): JSX.Element {
  const [mode, setMode] = useState<Mode>(token?.kind === 'reset' ? 'reset' : 'login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(
    token?.kind === 'verify' ? 'Verificando tu correo…' : null,
  );
  const [lastEmail, setLastEmail] = useState('');
  const [devKind, setDevKind] = useState<'verify' | 'reset' | null>(null);
  const devMailbox = import.meta.env.DEV;

  async function wrap(action: () => Promise<void>): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  }

  function handleLogin(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const identifier = String(data.get('identifier') ?? '');
    const password = String(data.get('password') ?? '');
    void wrap(async () => {
      const result = await login(identifier, password);
      if (result.ok) {
        onAuthenticated(result.data);
      } else {
        setError(errorMessage(result.error));
      }
    });
  }

  function handleRegister(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const username = String(data.get('username') ?? '');
    const email = String(data.get('email') ?? '');
    const password = String(data.get('password') ?? '');
    void wrap(async () => {
      const result = await register({ username, email, password });
      if (result.ok) {
        setLastEmail(email);
        setDevKind('verify');
        setMode('sent');
        setNotice('Te enviamos un enlace de verificación. Ábrelo para activar la cuenta.');
      } else {
        setError(errorMessage(result.error));
      }
    });
  }

  function handleForgot(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const email = String(data.get('email') ?? '');
    void wrap(async () => {
      const result = await forgotPassword(email);
      if (result.ok) {
        setLastEmail(email);
        setDevKind('reset');
        setMode('sent');
        setNotice('Si el correo existe, recibirás un enlace para restablecer la contraseña.');
      } else {
        setError(errorMessage(result.error));
      }
    });
  }

  function handleReset(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (token === null) {
      return;
    }
    const data = new FormData(event.currentTarget);
    const password = String(data.get('password') ?? '');
    const repeat = String(data.get('repeat') ?? '');
    if (password !== repeat) {
      setError('Las contraseñas no coinciden.');
      return;
    }
    void wrap(async () => {
      const result = await resetPassword(token.value, password);
      if (result.ok) {
        setNotice('Contraseña actualizada. Entra con la nueva contraseña.');
        setMode('login');
      } else {
        setError(errorMessage(result.error));
      }
    });
  }

  function handleDevVerify(): void {
    if (devKind !== 'verify' || lastEmail === '') {
      return;
    }
    void wrap(async () => {
      const mailbox = await fetchDevMailbox();
      if (!mailbox.ok) {
        setError('La bandeja local no está disponible en este entorno.');
        return;
      }
      const message = mailbox.data.messages
        .filter(
          (candidate) =>
            candidate.to.toLowerCase() === lastEmail.toLowerCase() &&
            candidate.text.includes('verify='),
        )
        .at(-1);
      if (message === undefined) {
        setError('No encuentro el correo de verificación en la bandeja local.');
        return;
      }
      const match = /[?&]verify=([^&\s]+)/.exec(message.text);
      if (match === null) {
        setError('El correo no contiene un enlace de verificación válido.');
        return;
      }
      const result = await verifyEmail(decodeURIComponent(match[1]!));
      if (result.ok) {
        setNotice('Correo verificado. Entra con tu contraseña.');
        setMode('login');
      } else {
        setError(errorMessage(result.error));
      }
    });
  }

  function handleVerify(): void {
    if (token === null) {
      return;
    }
    void wrap(async () => {
      const result = await verifyEmail(token.value);
      if (result.ok) {
        setNotice('Correo verificado. Ya puedes entrar.');
        setMode('login');
      } else {
        setError(errorMessage(result.error as AuthError));
        setMode('login');
      }
    });
  }

  return (
    <section className="auth-panel" data-testid="auth-panel" aria-live="polite">
      <div className="auth-card">
        <h2>
          {mode === 'register'
            ? 'Crear cuenta'
            : mode === 'forgot'
              ? 'Recuperar contraseña'
              : 'Entrar en NÉMESIS CUBA'}
        </h2>
        {notice !== null && (
          <p className="auth-notice" data-testid="auth-notice">
            {notice}
          </p>
        )}
        {error !== null && (
          <p className="auth-error" role="alert" data-testid="auth-error">
            {error}
          </p>
        )}

        {mode === 'login' && (
          <>
            {token?.kind === 'verify' && (
              <button
                type="button"
                onClick={handleVerify}
                disabled={busy}
                data-testid="verify-button"
              >
                Verificar mi correo
              </button>
            )}
            <form onSubmit={handleLogin} className="auth-form">
              <label>
                Usuario o correo
                <input
                  name="identifier"
                  autoComplete="username"
                  required
                  defaultValue={lastEmail}
                  data-testid="identifier"
                />
              </label>
              <label>
                Contraseña
                <input
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  data-testid="password"
                />
              </label>
              <button type="submit" disabled={busy} data-testid="login-submit">
                {busy ? 'Entrando…' : 'Entrar'}
              </button>
            </form>
            <div className="auth-links">
              <button type="button" className="link" onClick={() => setMode('register')}>
                Crear una cuenta
              </button>
              <button type="button" className="link" onClick={() => setMode('forgot')}>
                ¿Olvidaste tu contraseña?
              </button>
            </div>
          </>
        )}

        {mode === 'register' && (
          <>
            <form onSubmit={handleRegister} className="auth-form">
              <label>
                Nombre de usuario
                <input
                  name="username"
                  autoComplete="username"
                  minLength={3}
                  maxLength={32}
                  pattern="[A-Za-z0-9_]{3,32}"
                  required
                  data-testid="username"
                />
              </label>
              <label>
                Correo electrónico
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  data-testid="email"
                />
              </label>
              <label>
                Contraseña (mínimo 12 caracteres)
                <input
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  minLength={12}
                  maxLength={128}
                  required
                  data-testid="new-password"
                />
              </label>
              <button type="submit" disabled={busy} data-testid="register-submit">
                {busy ? 'Creando…' : 'Crear cuenta'}
              </button>
            </form>
            <div className="auth-links">
              <button type="button" className="link" onClick={() => setMode('login')}>
                Ya tengo cuenta
              </button>
            </div>
          </>
        )}

        {mode === 'forgot' && (
          <>
            <form onSubmit={handleForgot} className="auth-form">
              <label>
                Correo electrónico
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  data-testid="email"
                />
              </label>
              <button type="submit" disabled={busy} data-testid="forgot-submit">
                Enviar enlace
              </button>
            </form>
            <div className="auth-links">
              <button type="button" className="link" onClick={() => setMode('login')}>
                Volver al inicio de sesión
              </button>
            </div>
          </>
        )}

        {mode === 'reset' && token?.kind === 'reset' && (
          <form onSubmit={handleReset} className="auth-form">
            <label>
              Contraseña nueva
              <input
                name="password"
                type="password"
                autoComplete="new-password"
                minLength={12}
                maxLength={128}
                required
                data-testid="new-password"
              />
            </label>
            <label>
              Repite la contraseña
              <input
                name="repeat"
                type="password"
                autoComplete="new-password"
                minLength={12}
                maxLength={128}
                required
                data-testid="repeat-password"
              />
            </label>
            <button type="submit" disabled={busy} data-testid="reset-submit">
              Cambiar contraseña
            </button>
          </form>
        )}

        {mode === 'sent' && (
          <div className="auth-form">
            <p>
              Revisa <strong>{lastEmail}</strong>.
              {devMailbox ? ' En este entorno local el correo se captura en el servidor.' : ''}
            </p>
            {devMailbox && devKind === 'verify' && (
              <button
                type="button"
                disabled={busy}
                data-testid="dev-verify-button"
                onClick={handleDevVerify}
              >
                Verificar automáticamente (bandeja local)
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              data-testid="resend-button"
              onClick={() => {
                void wrap(async () => {
                  const result = await resendVerification(lastEmail);
                  setNotice(
                    result.ok
                      ? 'Reenviamos el enlace de verificación.'
                      : errorMessage(result.error),
                  );
                });
              }}
            >
              Reenviar verificación
            </button>
            <button type="button" className="link" onClick={() => setMode('login')}>
              Volver al inicio de sesión
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
