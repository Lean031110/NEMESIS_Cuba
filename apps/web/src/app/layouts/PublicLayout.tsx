import { useEffect, useState, type JSX, type ReactNode } from 'react';
import { Link, useRouter } from '../router';
import { FOOTER_GROUPS, PRIMARY_NAV, ROUTES } from '../routes';
import { useSession } from '../../session/SessionProvider';
import { PROJECT } from '../../content/site';
import { Button, StatusBanner } from '../../ui';
import { ActionLink } from '../components/ActionLink';

function isActive(pathname: string, to: string): boolean {
  return to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`);
}

export function Brand(): JSX.Element {
  return (
    <Link className="site-brand" to={ROUTES.home} aria-label="NÉMESIS CUBA, inicio">
      <span className="site-brand__mark" aria-hidden="true">
        NC
      </span>
      <span className="site-brand__copy">
        <span className="site-brand__name">{PROJECT.name}</span>
        <span className="site-brand__tag">Costumbrismo Pixel Caribeño</span>
      </span>
    </Link>
  );
}

export function PublicLayout({ children }: { readonly children: ReactNode }): JSX.Element {
  const { pathname } = useRouter();
  const { session, signOut, signingOut, signOutError } = useSession();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  const authenticated = session !== null && session !== undefined;

  return (
    <div className="site-shell">
      <a className="skip-link" href="#main-content">
        Saltar al contenido
      </a>

      <header className="site-header">
        <div className="site-header__inner">
          <Brand />

          <button
            type="button"
            className="site-menu-button"
            aria-expanded={menuOpen}
            aria-controls="site-nav"
            onClick={() => setMenuOpen((open) => !open)}
          >
            <span className="site-menu-button__bars" aria-hidden="true" />
            Menú
          </button>

          <div
            className={menuOpen ? 'site-header__nav site-header__nav--open' : 'site-header__nav'}
            id="site-nav"
          >
            <nav aria-label="Navegación principal">
              <ul className="site-nav">
                {PRIMARY_NAV.map((entry) => (
                  <li key={entry.to}>
                    <Link
                      className="site-nav__link"
                      to={entry.to}
                      aria-current={isActive(pathname, entry.to) ? 'page' : undefined}
                    >
                      {entry.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>

            <div className="site-actions">
              {authenticated ? (
                <>
                  <Link className="site-actions__user" to={ROUTES.character}>
                    <span className="site-actions__label">Personaje</span>
                    <span className="site-actions__name">{session.character.name}</span>
                  </Link>
                  <ActionLink size="sm" variant="secondary" to={ROUTES.play}>
                    Jugar
                  </ActionLink>
                  <Button
                    size="sm"
                    variant="quiet"
                    loading={signingOut}
                    onClick={() => void signOut()}
                  >
                    Cerrar sesión
                  </Button>
                </>
              ) : (
                <>
                  <ActionLink size="sm" variant="secondary" to={ROUTES.login}>
                    Iniciar sesión
                  </ActionLink>
                  <ActionLink size="sm" variant="primary" to={ROUTES.register}>
                    Crear cuenta
                  </ActionLink>
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      {signOutError != null && (
        <div className="site-main site-main--notice">
          <StatusBanner tone="danger" title="No se pudo cerrar la sesión">
            {signOutError}
          </StatusBanner>
        </div>
      )}

      <main id="main-content" className="site-main" tabIndex={-1}>
        {children}
      </main>

      <footer className="site-footer">
        <div className="site-footer__inner">
          <div className="site-footer__brand">
            <Brand />
            <p className="site-footer__phase">
              <span className="site-footer__dot" aria-hidden="true" />
              {PROJECT.phase} · {PROJECT.fictionalEconomy}
            </p>
          </div>
          <div className="site-footer__groups">
            {FOOTER_GROUPS.map((group) => (
              <div className="site-footer__group" key={group.title}>
                <h2 className="site-footer__title">{group.title}</h2>
                <ul>
                  {group.links.map((link) => (
                    <li key={link.to}>
                      <Link to={link.to}>{link.label}</Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
        <div className="site-footer__legal">
          <p>© 2026 NÉMESIS CUBA · Proyecto de ficción. Moneda ficticia sin valor real.</p>
          <p>
            <Link to={ROUTES.rules}>Reglas</Link> · <Link to={ROUTES.status}>Estado</Link> ·{' '}
            <Link to={ROUTES.faq}>Preguntas frecuentes</Link>
          </p>
        </div>
      </footer>
    </div>
  );
}
