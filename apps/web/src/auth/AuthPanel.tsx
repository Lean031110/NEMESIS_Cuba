import { useState, type FormEvent, type JSX } from 'react';
import { Button, Card, Field, Section } from '../../../../packages/design-system';
import { BrandMark } from '../game/assets/BrandMark';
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
    <Section className="auth-panel" data-testid="auth-panel" aria-live="polite">
      <Card className="auth-card">
        <BrandMark />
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
              <Button
                type="button"
                variant="primary"
                onClick={handleVerify}
                disabled={busy}
                data-testid="verify-button"
              >
                Verificar mi correo
              </Button>
            )}
            <form onSubmit={handleLogin} className="auth-form">
              <Field label="Usuario o correo">
                <input
                  className="nc-input"
                  name="identifier"
                  autoComplete="username"
                  required
                  defaultValue={lastEmail}
                  data-testid="identifier"
                />
              </Field>
              <Field label="Contraseña">
                <input
                  className="nc-input"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  data-testid="password"
                />
              </Field>
              <Button type="submit" variant="primary" disabled={busy} data-testid="login-submit">
                {busy ? 'Entrando…' : 'Entrar'}
              </Button>
            </form>
            <div className="auth-links">
              <Button type="button" variant="link" onClick={() => setMode('register')}>
                Crear una cuenta
              </Button>
              <Button type="button" variant="link" onClick={() => setMode('forgot')}>
                ¿Olvidaste tu contraseña?
              </Button>
            </div>
          </>
        )}

        {mode === 'register' && (
          <>
            <form onSubmit={handleRegister} className="auth-form">
              <Field label="Nombre de usuario">
                <input
                  className="nc-input"
                  name="username"
                  autoComplete="username"
                  minLength={3}
                  maxLength={32}
                  pattern="[A-Za-z0-9_]{3,32}"
                  required
                  data-testid="username"
                />
              </Field>
              <Field label="Correo electrónico">
                <input
                  className="nc-input"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  data-testid="email"
                />
              </Field>
              <Field label="Contraseña (mínimo 12 caracteres)">
                <input
                  className="nc-input"
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  minLength={12}
                  maxLength={128}
                  required
                  data-testid="new-password"
                />
              </Field>
              <Button type="submit" variant="primary" disabled={busy} data-testid="register-submit">
                {busy ? 'Creando…' : 'Crear cuenta'}
              </Button>
            </form>
            <div className="auth-links">
              <Button type="button" variant="link" onClick={() => setMode('login')}>
                Ya tengo cuenta
              </Button>
            </div>
          </>
        )}

        {mode === 'forgot' && (
          <>
            <form onSubmit={handleForgot} className="auth-form">
              <Field label="Correo electrónico">
                <input
                  className="nc-input"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  data-testid="email"
                />
              </Field>
              <Button type="submit" variant="primary" disabled={busy} data-testid="forgot-submit">
                Enviar enlace
              </Button>
            </form>
            <div className="auth-links">
              <Button type="button" variant="link" onClick={() => setMode('login')}>
                Volver al inicio de sesión
              </Button>
            </div>
          </>
        )}

        {mode === 'reset' && token?.kind === 'reset' && (
          <form onSubmit={handleReset} className="auth-form">
            <Field label="Contraseña nueva">
              <input
                className="nc-input"
                name="password"
                type="password"
                autoComplete="new-password"
                minLength={12}
                maxLength={128}
                required
                data-testid="new-password"
              />
            </Field>
            <Field label="Repite la contraseña">
              <input
                className="nc-input"
                name="repeat"
                type="password"
                autoComplete="new-password"
                minLength={12}
                maxLength={128}
                required
                data-testid="repeat-password"
              />
            </Field>
            <Button type="submit" variant="primary" disabled={busy} data-testid="reset-submit">
              Cambiar contraseña
            </Button>
          </form>
        )}

        {mode === 'sent' && (
          <div className="auth-form">
            <p>
              Revisa <strong>{lastEmail}</strong>.
              {devMailbox ? ' En este entorno local el correo se captura en el servidor.' : ''}
            </p>
            {devMailbox && devKind === 'verify' && (
              <Button
                type="button"
                disabled={busy}
                data-testid="dev-verify-button"
                onClick={handleDevVerify}
              >
                Verificar automáticamente (bandeja local)
              </Button>
            )}
            <Button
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
            </Button>
            <Button type="button" variant="link" onClick={() => setMode('login')}>
              Volver al inicio de sesión
            </Button>
          </div>
        )}
      </Card>
    </Section>
  );
}
