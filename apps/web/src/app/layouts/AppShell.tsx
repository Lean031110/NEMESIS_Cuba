import { useEffect, type JSX, type ReactNode } from 'react';
import { Link, useRouter } from '../router';
import { ROUTES } from '../routes';
import { useSession } from '../../session/SessionProvider';
import { Button, Spinner, StatusBanner } from '../../ui';
import { Brand } from './PublicLayout';

export function SessionLoading(): JSX.Element {
  return (
    <div className="session-loading" role="status" aria-live="polite">
      <Spinner label="Recuperando sesión" />
      <p>Recuperando tu sesión y tu personaje…</p>
    </div>
  );
}

export function ProtectedLayout({ children }: { readonly children: ReactNode }): JSX.Element {
  const { pathname } = useRouter();
  const { session, signOut, signingOut, signOutError } = useSession();

  if (session === undefined) {
    return (
      <div className="app-shell">
        <SessionLoading />
      </div>
    );
  }

  if (session === null) {
    return <RedirectToLogin />;
  }

  const nav = [
    { to: ROUTES.play, label: 'Jugar' },
    { to: ROUTES.character, label: 'Mi personaje' },
    { to: ROUTES.onboarding, label: 'Crear personaje' },
  ] as const;

  return (
    <div className="app-shell">
      <a className="skip-link" href="#game-main">
        Saltar al contenido
      </a>
      <header className="app-header">
        <Brand />
        <nav className="app-nav" aria-label="Secciones del juego">
          {nav.map((entry) => (
            <Link
              key={entry.to}
              to={entry.to}
              className="app-nav__link"
              aria-current={pathname === entry.to ? 'page' : undefined}
            >
              {entry.label}
            </Link>
          ))}
          <Link to={ROUTES.home} className="app-nav__link">
            Portal
          </Link>
        </nav>
        <div className="session-bar">
          <span data-testid="session-user">
            {session.account.username} · personaje {session.character.name}
          </span>
          <Button
            size="sm"
            variant="secondary"
            loading={signingOut}
            onClick={() => void signOut()}
            data-testid="logout-button"
          >
            Cerrar sesión
          </Button>
        </div>
      </header>
      {signOutError != null && (
        <div className="app-main app-main--notice">
          <StatusBanner tone="danger" title="No se pudo cerrar la sesión">
            {signOutError}
          </StatusBanner>
        </div>
      )}
      <main id="game-main" className="app-main" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}

function RedirectToLogin(): JSX.Element {
  const { pathname, navigate } = useRouter();
  useEffect(() => {
    navigate(`${ROUTES.login}?next=${encodeURIComponent(pathname)}`, { replace: true });
  }, [navigate, pathname]);
  return (
    <div className="app-shell">
      <div className="guard-message" role="status" aria-live="polite">
        <h1>Necesitas iniciar sesión</h1>
        <p>Te llevamos a la pantalla de acceso…</p>
        <Link
          className="nc-button nc-button--primary nc-button--link"
          to={`${ROUTES.login}?next=${encodeURIComponent(pathname)}`}
        >
          Entrar
        </Link>
      </div>
    </div>
  );
}
