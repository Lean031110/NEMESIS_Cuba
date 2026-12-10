import { useEffect, useRef, useState, type FormEvent, type JSX, type ReactNode } from 'react';
import { Link, useQuery, useRouter } from '../../app/router';
import { ROUTES } from '../../app/routes';
import {
  errorMessage,
  forgotPassword,
  login,
  register,
  resendVerification,
  resetPassword,
  verifyEmail,
  type AuthError,
} from '../authApi';
import { onboardingApi } from '../../character/onboardingApi';
import { useSession } from '../../session/SessionProvider';
import { Button, Card, Field, StatusBanner } from '../../ui';

function safeNext(value: string | null): string | null {
  if (value === null || !value.startsWith('/') || value.startsWith('//')) return null;
  return value;
}

function PasswordInput({
  id,
  name,
  autoComplete,
  minLength,
  maxLength,
  value,
  onChange,
  testId,
}: {
  readonly id: string;
  readonly name: string;
  readonly autoComplete: string;
  readonly minLength?: number;
  readonly maxLength?: number;
  readonly value?: string;
  readonly onChange?: (value: string) => void;
  readonly testId?: string;
}): JSX.Element {
  const [visible, setVisible] = useState(false);
  return (
    <div className="password-input">
      <input
        id={id}
        name={name}
        type={visible ? 'text' : 'password'}
        autoComplete={autoComplete}
        required
        {...(minLength === undefined ? {} : { minLength })}
        {...(maxLength === undefined ? {} : { maxLength })}
        {...(value === undefined
          ? {}
          : { value, onChange: (event) => onChange?.(event.target.value) })}
        {...(testId === undefined ? {} : { 'data-testid': testId })}
      />
      <button
        type="button"
        className="password-input__toggle"
        aria-pressed={visible}
        onClick={() => setVisible((current) => !current)}
      >
        {visible ? 'Ocultar' : 'Mostrar'}
      </button>
    </div>
  );
}

function AuthCard({
  title,
  subtitle,
  children,
}: {
  readonly title: string;
  readonly subtitle?: string;
  readonly children: ReactNode;
}): JSX.Element {
  return (
    <Card variant="raised" className="auth-form-card">
      <h1 className="auth-form-card__title">{title}</h1>
      {subtitle !== undefined && <p className="auth-form-card__subtitle">{subtitle}</p>}
      {children}
    </Card>
  );
}

export function LoginPage(): JSX.Element {
  const { navigate } = useRouter();
  const query = useQuery();
  const { setSession } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const notice = query.get('reset') === '1' ? 'Contraseña actualizada. Entra con la nueva.' : null;
  const next = safeNext(query.get('next'));

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    const result = await login(
      String(form.get('identifier') ?? ''),
      String(form.get('password') ?? ''),
    );
    if (!result.ok) {
      setBusy(false);
      setError(errorMessage(result.error as AuthError));
      return;
    }
    setSession(result.data);
    const onboarding = await onboardingApi.load(result.data.character.worldId);
    setBusy(false);
    if (onboarding.ok && !onboarding.data.completed) {
      navigate(ROUTES.onboarding, { replace: true });
      return;
    }
    navigate(next ?? ROUTES.play, { replace: true });
  }

  return (
    <AuthCard
      title="Entrar en NÉMESIS CUBA"
      subtitle="Tu vida. Tu barrio. Tu historia. Recupera tu personaje y tu posición desde el servidor."
    >
      {notice !== null && <StatusBanner tone="success">{notice}</StatusBanner>}
      {error !== null && <StatusBanner tone="danger">{error}</StatusBanner>}
      <form className="auth-form-fields" onSubmit={(event) => void submit(event)}>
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
          {() => (
            <PasswordInput
              id="login-password"
              name="password"
              autoComplete="current-password"
              testId="password"
            />
          )}
        </Field>
        <Button type="submit" variant="primary" block loading={busy} data-testid="login-submit">
          {busy ? 'Entrando…' : 'Entrar'}
        </Button>
      </form>
      <div className="auth-form-links">
        <Link to={ROUTES.forgot}>¿Olvidaste tu contraseña?</Link>
        <Link to={ROUTES.register}>Crear una cuenta</Link>
      </div>
    </AuthCard>
  );
}

const USERNAME_PATTERN = /^[A-Za-z0-9_]{3,32}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function RegisterPage(): JSX.Element {
  const { navigate } = useRouter();
  const { setSession } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [accepted, setAccepted] = useState(false);

  const usernameOk = USERNAME_PATTERN.test(username.trim());
  const emailOk = EMAIL_PATTERN.test(email.trim());
  const passwordOk = password.length >= 12 && password.length <= 128;
  const confirmOk = confirm !== '' && confirm === password;
  const canSubmit = usernameOk && emailOk && passwordOk && confirmOk && accepted;

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy || !canSubmit) return;
    setBusy(true);
    setError(null);
    const result = await register({ username: username.trim(), email: email.trim(), password });
    setBusy(false);
    if (!result.ok) {
      setError(errorMessage(result.error as AuthError));
      return;
    }
    if (!('session' in result.data)) {
      navigate(`${ROUTES.verify}?sent=1`, { replace: true });
      return;
    }
    setSession(result.data.session);
    const onboarding = await onboardingApi.load(result.data.session.character.worldId);
    navigate(onboarding.ok && !onboarding.data.completed ? ROUTES.onboarding : ROUTES.play, {
      replace: true,
    });
  }

  return (
    <AuthCard
      title="Crear cuenta"
      subtitle="Solo usuario, correo y contraseña. No pedimos nombre legal, teléfono, dirección ni datos bancarios."
    >
      {error !== null && <StatusBanner tone="danger">{error}</StatusBanner>}
      <form className="auth-form-fields" onSubmit={(event) => void submit(event)} noValidate>
        <Field
          id="register-username"
          label="Nombre de usuario"
          hint={
            username === ''
              ? '3-32 caracteres: letras, números o guion bajo.'
              : usernameOk
                ? 'Nombre de usuario válido.'
                : 'Debe tener 3-32 caracteres: letras, números o guion bajo.'
          }
          error={username !== '' && !usernameOk ? 'Nombre de usuario no válido.' : undefined}
        >
          {(control) => (
            <input
              {...control}
              name="username"
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              aria-invalid={username !== '' && !usernameOk}
              data-testid="username"
            />
          )}
        </Field>
        <Field
          id="register-email"
          label="Correo electrónico"
          hint="No se publicará en tu perfil."
          error={email !== '' && !emailOk ? 'Correo no válido.' : undefined}
        >
          {(control) => (
            <input
              {...control}
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-invalid={email !== '' && !emailOk}
              data-testid="email"
            />
          )}
        </Field>
        <Field
          id="register-password"
          label="Contraseña"
          hint="Entre 12 y 128 caracteres."
          error={
            password !== '' && !passwordOk
              ? 'La contraseña debe tener entre 12 y 128 caracteres.'
              : undefined
          }
        >
          {() => (
            <PasswordInput
              id="register-password"
              name="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              value={password}
              onChange={setPassword}
              testId="new-password"
            />
          )}
        </Field>
        <ul className="password-rules" aria-label="Requisitos de contraseña">
          <li className={passwordOk ? 'is-ok' : ''}>
            <span aria-hidden="true">{passwordOk ? '✓' : '·'}</span> Entre 12 y 128 caracteres
          </li>
          <li className={confirmOk ? 'is-ok' : ''}>
            <span aria-hidden="true">{confirmOk ? '✓' : '·'}</span> Las dos contraseñas coinciden
          </li>
        </ul>
        <Field
          id="register-confirm"
          label="Confirmar contraseña"
          error={confirm !== '' && !confirmOk ? 'Las contraseñas no coinciden.' : undefined}
        >
          {() => (
            <PasswordInput
              id="register-confirm"
              name="confirm"
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              value={confirm}
              onChange={setConfirm}
              testId="confirm-password"
            />
          )}
        </Field>
        <label className="checkbox-field">
          <input
            type="checkbox"
            checked={accepted}
            onChange={(event) => setAccepted(event.target.checked)}
            data-testid="accept-terms"
          />
          <span>
            Acepto las <Link to={ROUTES.rules}>reglas comunitarias</Link> y la política de
            privacidad descrita en la ayuda.
          </span>
        </label>
        <Button
          type="submit"
          variant="primary"
          block
          loading={busy}
          disabled={!canSubmit}
          data-testid="register-submit"
        >
          {busy ? 'Creando…' : 'Crear cuenta'}
        </Button>
      </form>
      <div className="auth-form-links">
        <Link to={ROUTES.login}>Ya tengo cuenta</Link>
      </div>
    </AuthCard>
  );
}

export function VerifyEmailPage(): JSX.Element {
  const query = useQuery();
  const { navigate } = useRouter();
  const [token] = useState(query.get('token'));
  const sent = query.get('sent') === '1';
  const ok = query.get('ok') === '1';
  const failed = query.get('error') === '1';
  const email = query.get('email') ?? '';
  const [status, setStatus] = useState<'idle' | 'busy' | 'ok' | 'error'>(
    ok ? 'ok' : failed ? 'error' : 'idle',
  );
  const attempted = useRef(false);
  const [message, setMessage] = useState<string | null>(
    ok
      ? 'Correo verificado. Ya puedes entrar.'
      : failed
        ? 'El enlace no es válido o caducó. Solicita uno nuevo.'
        : sent
          ? 'Te enviamos un enlace de verificación. Ábrelo para activar la cuenta.'
          : null,
  );
  const [resendEmail, setResendEmail] = useState(email);
  const [resendNotice, setResendNotice] = useState<string | null>(null);

  useEffect(() => {
    if (query.get('token') !== null) navigate(ROUTES.verify, { replace: true });
  }, [query, navigate]);

  useEffect(() => {
    if (token === null || token === '' || status !== 'idle' || attempted.current) return;
    attempted.current = true;
    setStatus('busy');
    void verifyEmail(token).then((result) => {
      if (result.ok) {
        setStatus('ok');
        setMessage('Correo verificado. Ya puedes entrar.');
        navigate(`${ROUTES.verify}?ok=1`, { replace: true });
      } else {
        setStatus('error');
        setMessage(errorMessage(result.error as AuthError));
        navigate(`${ROUTES.verify}?error=1`, { replace: true });
      }
    });
  }, [token, status, navigate]);

  async function resend(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const result = await resendVerification(resendEmail.trim());
    setResendNotice(
      result.ok
        ? 'Si la cuenta existe y no está verificada, reenviamos el enlace.'
        : errorMessage(result.error as AuthError),
    );
  }

  return (
    <AuthCard
      title="Verificar correo"
      subtitle="La verificación es obligatoria antes de entrar. El enlace caduca y solo se usa una vez."
    >
      {message !== null && (
        <StatusBanner tone={status === 'error' ? 'danger' : status === 'ok' ? 'success' : 'info'}>
          {message}
        </StatusBanner>
      )}
      {status === 'busy' && <StatusBanner tone="info">Verificando tu correo…</StatusBanner>}
      {resendNotice !== null && <StatusBanner tone="info">{resendNotice}</StatusBanner>}
      <form className="auth-form-fields" onSubmit={(event) => void resend(event)}>
        <Field id="resend-email" label="Correo electrónico">
          {(control) => (
            <input
              {...control}
              type="email"
              autoComplete="email"
              required
              value={resendEmail}
              onChange={(event) => setResendEmail(event.target.value)}
            />
          )}
        </Field>
        <Button type="submit" variant="secondary" block>
          Reenviar verificación
        </Button>
      </form>
      <div className="auth-form-links">
        <Link to={ROUTES.login}>Ir a entrar</Link>
        <Link to={ROUTES.help}>¿Necesitas ayuda?</Link>
      </div>
    </AuthCard>
  );
}

export function ForgotPasswordPage(): JSX.Element {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    const result = await forgotPassword(String(form.get('email') ?? '').trim());
    setBusy(false);
    if (result.ok) {
      setMessage('Si el correo existe, recibirás un enlace para restablecer la contraseña.');
    } else {
      setError(errorMessage(result.error as AuthError));
    }
  }

  return (
    <AuthCard
      title="Recuperar contraseña"
      subtitle="Enviaremos un enlace de un solo uso. No confirmamos si un correo está registrado."
    >
      {message !== null && <StatusBanner tone="info">{message}</StatusBanner>}
      {error !== null && <StatusBanner tone="danger">{error}</StatusBanner>}
      <form className="auth-form-fields" onSubmit={(event) => void submit(event)}>
        <Field id="forgot-email" label="Correo electrónico">
          {(control) => (
            <input
              {...control}
              name="email"
              type="email"
              autoComplete="email"
              required
              data-testid="forgot-email"
            />
          )}
        </Field>
        <Button type="submit" variant="primary" block loading={busy} data-testid="forgot-submit">
          Enviar enlace
        </Button>
      </form>
      <div className="auth-form-links">
        <Link to={ROUTES.login}>Volver al inicio de sesión</Link>
      </div>
    </AuthCard>
  );
}

export function ResetPasswordPage(): JSX.Element {
  const query = useQuery();
  const { navigate } = useRouter();
  const { setSession } = useSession();
  const [token] = useState(query.get('token'));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');

  useEffect(() => {
    if (query.get('token') !== null) navigate(ROUTES.reset, { replace: true });
  }, [query, navigate]);

  const valid = password.length >= 12 && password.length <= 128 && password === confirm;

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy || !valid || token === null) return;
    setBusy(true);
    setError(null);
    const result = await resetPassword(token, password);
    setBusy(false);
    if (result.ok) {
      setSession(null);
      navigate(`${ROUTES.login}?reset=1`, { replace: true });
    } else {
      setError(errorMessage(result.error as AuthError));
    }
  }

  if (token === null || token === '') {
    return (
      <AuthCard title="Restablecer contraseña" subtitle="El enlace no contiene un token válido.">
        <StatusBanner tone="danger">
          Abre el enlace completo del correo de recuperación. Si caducó, solicita uno nuevo.
        </StatusBanner>
        <div className="auth-form-links">
          <Link to={ROUTES.forgot}>Solicitar otro enlace</Link>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Nueva contraseña"
      subtitle="El enlace es de un solo uso. Al cambiarla se revocan todas tus sesiones."
    >
      {error !== null && <StatusBanner tone="danger">{error}</StatusBanner>}
      <form className="auth-form-fields" onSubmit={(event) => void submit(event)}>
        <Field id="reset-password" label="Contraseña nueva" hint="Entre 12 y 128 caracteres.">
          {() => (
            <PasswordInput
              id="reset-password"
              name="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              value={password}
              onChange={setPassword}
              testId="reset-password"
            />
          )}
        </Field>
        <Field
          id="reset-confirm"
          label="Repite la contraseña"
          error={
            confirm !== '' && password !== confirm ? 'Las contraseñas no coinciden.' : undefined
          }
        >
          {() => (
            <PasswordInput
              id="reset-confirm"
              name="confirm"
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              value={confirm}
              onChange={setConfirm}
              testId="reset-confirm"
            />
          )}
        </Field>
        <Button
          type="submit"
          variant="primary"
          block
          loading={busy}
          disabled={!valid}
          data-testid="reset-submit"
        >
          Cambiar contraseña
        </Button>
      </form>
    </AuthCard>
  );
}
