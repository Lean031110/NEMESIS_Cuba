import type { JSX, ReactNode } from 'react';
import { Link, useRouter } from '../router';
import { ROUTES } from '../routes';
import { PROJECT } from '../../content/site';
import { Button } from '../../ui';
import { Brand } from './PublicLayout';

export function AuthLayout({ children }: { readonly children: ReactNode }): JSX.Element {
  const { navigate } = useRouter();
  return (
    <div className="auth-shell">
      <a className="skip-link" href="#auth-main">
        Saltar al contenido
      </a>
      <header className="auth-header">
        <Brand />
        <Button
          variant="secondary"
          className="auth-header__back"
          onClick={() => navigate(ROUTES.home)}
        >
          Volver al portal
        </Button>
      </header>

      <main id="auth-main" className="auth-main" aria-label="Contenido de acceso" tabIndex={-1}>
        <div className="auth-form-panel">{children}</div>
        <aside className="auth-aside" aria-label="Sobre el acceso">
          <p className="auth-aside__eyebrow">{PROJECT.phase}</p>
          <p className="auth-aside__title">{PROJECT.tagline}</p>
          <p className="auth-aside__text">{PROJECT.description}</p>
          <ul className="auth-aside__facts">
            <li>La sesión es una cookie HttpOnly: el navegador nunca ve el token.</li>
            <li>El servidor decide posición, saldo, energía y permisos.</li>
            <li>La zona de prueba no es el mapa nacional.</li>
          </ul>
          <p className="auth-aside__links">
            <Link to={ROUTES.help}>¿Necesitas ayuda?</Link> ·{' '}
            <Link to={ROUTES.status}>Estado del servicio</Link>
          </p>
        </aside>
      </main>
    </div>
  );
}
