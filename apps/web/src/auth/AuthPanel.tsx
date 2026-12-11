import { useEffect, useState, type FormEvent, type JSX } from 'react';
import { authPanelApi, errorMessage, type AuthPanelApi, type AuthSession } from './authApi';
import { Button, Card, Field, StatusBanner } from '../ui';

type Mode = 'login' | 'register' | 'forgot' | 'sent' | 'reset';

export interface AuthPanelProps {
  readonly token: { readonly kind: 'verify' | 'reset'; readonly value: string } | null;
  readonly onAuthenticated: (session: AuthSession) => void;
  readonly api?: AuthPanelApi;
}

export function AuthPanel({
  token,
  onAuthenticated,
  api = authPanelApi,
}: AuthPanelProps): JSX.Element {
  const [mode, setMode] = useState<Mode>(token?.kind === 'reset' ? 'reset' : 'login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(
    token?.kind === 'verify' ? 'Verificando tu correo…' : null,
  );
  const [lastEmail, setLastEmail] = useState('');
  const [tokenConsumed, setTokenConsumed] = useState(false);

  useEffect(() => {
    setTokenConsumed(false);
  }, [token]);

  async function wrap(action: () => Promise<void>): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  }

  function goTo(next: Mode): void {
    setMode(next);
    setError(null);
    setNotice(null);
  }

  function handleLogin(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const identifier = String(data.get('identifier') ?? '');
    const password = String(data.get('password') ?? '');
    void wrap(async () => {
      const result = await api.login(identifier, password);
      if (result.ok) {
        onAuthenticated(result.data);
      } else {
        setError(errorMessage(result.error));
      }
    });
  }

  function handleRegister(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const username = String(data.get('username') ?? '');
    const email = String(data.get('email') ?? '');
    const password = String(data.get('password') ?? '');
    void wrap(async () => {
      const result = await api.register({ username, email, password });
      if (result.ok) {
        setLastEmail(email);
        setMode('sent');
        setNotice('Te enviamos un enlace de verificación. Ábrelo para activar la cuenta.');
      } else {
        setError(errorMessage(result.error));
      }
    });
  }

  function handleForgot(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const email = String(data.get('email') ?? '');
    void wrap(async () => {
      const result = await api.forgotPassword(email);
      if (result.ok) {
        setLastEmail(email);
        setMode('sent');
        setNotice('Si el correo existe, recibirás un enlace para restablecer la contraseña.');
      } else {
        setError(errorMessage(result.error));
      }
    });
  }

  function handleReset(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (busy) return;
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
      const result = await api.resetPassword(token.value, password);
      if (result.ok) {
        setNotice('Contraseña actualizada. Entra con la nueva contraseña.');
        setMode('login');
      } else {
        setError(errorMessage(result.error));
      }
    });
  }

  function handleVerify(): void {
    if (busy) return;
    if (token === null) {
      return;
    }
    void wrap(async () => {
      const result = await api.verifyEmail(token.value);
      if (result.ok) {
        setTokenConsumed(true);
        setNotice('Correo verificado. Ya puedes entrar.');
        setMode('login');
      } else {
        setError(errorMessage(result.error));
        setMode('login');
      }
    });
  }

  const title =
    mode === 'register'
      ? 'Crear cuenta'
      : mode === 'forgot'
        ? 'Recuperar contraseña'
        : mode === 'sent'
          ? 'Revisa tu correo'
          : mode === 'reset'
            ? 'Nueva contraseña'
            : 'Entrar en NÉMESIS CUBA';

  return (
    <section className="auth-panel" data-testid="auth-panel">
      <div className="auth-panel__intro">
        <p className="auth-panel__eyebrow">Prototipo jugable</p>
        <h2 className="auth-panel__title">Tu vida. Tu barrio. Tu historia.</h2>
        <p className="auth-panel__text">
          Simulador de vida persistente inspirado en Cuba contemporánea. Entra con tu cuenta para
          recuperar tu personaje y tu posición desde el servidor.
        </p>
        <ul className="auth-panel__facts">
          <li>La sesión es una cookie HttpOnly; el navegador nunca ve el token.</li>
          <li>El servidor decide posición, saldo, energía y permisos.</li>
          <li>Esta build usa una zona de prueba, no el mapa nacional.</li>
        </ul>
      </div>

      <Card className="auth-card" variant="raised" labelledBy="auth-title">
        <h2 className="nc-card__title auth-card__title" id="auth-title">
          {title}
        </h2>

        {notice !== null && (
          <StatusBanner tone="success" testId="auth-notice">
            {notice}
          </StatusBanner>
        )}
        {error !== null && (
          <StatusBanner tone="danger" testId="auth-error">
            {error}
          </StatusBanner>
        )}

        {mode === 'login' && (
          <>
            {token?.kind === 'verify' && !tokenConsumed && (
              <Button
                variant="secondary"
                block
                onClick={handleVerify}
                loading={busy}
                data-testid="verify-button"
              >
                Verificar mi correo
              </Button>
            )}
            <form onSubmit={handleLogin} className="auth-form">
              <Field id="login-identifier" label="Usuario o correo">
                {(control) => (
                  <input
                    {...control}
                    name="identifier"
                    autoComplete="username"
                    required
                    data-testid="identifier"
                  />
                )}
              </Field>
              <Field id="login-password" label="Contraseña">
                {(control) => (
                  <input
                    {...control}
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    required
                    data-testid="password"
                  />
                )}
              </Field>
              <Button
                type="submit"
                variant="primary"
                block
                loading={busy}
                data-testid="login-submit"
              >
                {busy ? 'Entrando…' : 'Entrar'}
              </Button>
            </form>
            <div className="auth-links">
              <Button variant="quiet" onClick={() => goTo('register')}>
                Crear una cuenta
              </Button>
              <Button variant="quiet" onClick={() => goTo('forgot')}>
                ¿Olvidaste tu contraseña?
              </Button>
            </div>
          </>
        )}

        {mode === 'register' && (
          <>
            <form onSubmit={handleRegister} className="auth-form">
              <Field
                id="register-username"
                label="Nombre de usuario"
                hint="3-32 caracteres: letras, números o guion bajo."
              >
                {(control) => (
                  <input
                    {...control}
                    name="username"
                    autoComplete="username"
                    minLength={3}
                    maxLength={32}
                    pattern="[A-Za-z0-9_]{3,32}"
                    required
                    data-testid="username"
                  />
                )}
              </Field>
              <Field id="register-email" label="Correo electrónico">
                {(control) => (
                  <input
                    {...control}
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    data-testid="email"
                  />
                )}
              </Field>
              <Field id="register-password" label="Contraseña" hint="Mínimo 12 caracteres.">
                {(control) => (
                  <input
                    {...control}
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    minLength={12}
                    maxLength={128}
                    required
                    data-testid="new-password"
                  />
                )}
              </Field>
              <Button
                type="submit"
                variant="primary"
                block
                loading={busy}
                data-testid="register-submit"
              >
                {busy ? 'Creando…' : 'Crear cuenta'}
              </Button>
            </form>
            <div className="auth-links">
              <Button variant="quiet" onClick={() => goTo('login')}>
                Ya tengo cuenta
              </Button>
            </div>
          </>
        )}

        {mode === 'forgot' && (
          <>
            <form onSubmit={handleForgot} className="auth-form">
              <Field id="forgot-email" label="Correo electrónico">
                {(control) => (
                  <input
                    {...control}
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    data-testid="email"
                  />
                )}
              </Field>
              <Button
                type="submit"
                variant="primary"
                block
                loading={busy}
                data-testid="forgot-submit"
              >
                Enviar enlace
              </Button>
            </form>
            <div className="auth-links">
              <Button variant="quiet" onClick={() => goTo('login')}>
                Volver al inicio de sesión
              </Button>
            </div>
          </>
        )}

        {mode === 'reset' && token?.kind === 'reset' && (
          <form onSubmit={handleReset} className="auth-form">
            <Field id="reset-password" label="Contraseña nueva" hint="Mínimo 12 caracteres.">
              {(control) => (
                <input
                  {...control}
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  minLength={12}
                  maxLength={128}
                  required
                  data-testid="new-password"
                />
              )}
            </Field>
            <Field id="reset-repeat" label="Repite la contraseña">
              {(control) => (
                <input
                  {...control}
                  name="repeat"
                  type="password"
                  autoComplete="new-password"
                  minLength={12}
                  maxLength={128}
                  required
                  data-testid="repeat-password"
                />
              )}
            </Field>
            <Button type="submit" variant="primary" block loading={busy} data-testid="reset-submit">
              Cambiar contraseña
            </Button>
          </form>
        )}

        {mode === 'sent' && (
          <div className="auth-form">
            <p>
              Revisa <strong>{lastEmail}</strong>. En este entorno de pruebas el correo se captura
              en el servidor.
            </p>
            <Button
              variant="secondary"
              block
              loading={busy}
              data-testid="resend-button"
              onClick={() => {
                void wrap(async () => {
                  const result = await api.resendVerification(lastEmail);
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
            <Button variant="quiet" onClick={() => goTo('login')}>
              Volver al inicio de sesión
            </Button>
          </div>
        )}
      </Card>
    </section>
  );
}
