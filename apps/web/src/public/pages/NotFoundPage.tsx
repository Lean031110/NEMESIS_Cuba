import type { JSX } from 'react';
import { ActionLink } from '../../app/components/ActionLink';
import { ROUTES } from '../../app/routes';
import { Link } from '../../app/router';
import { PageHero } from '../components/content';

export function NotFoundPage(): JSX.Element {
  return (
    <div className="portal-page">
      <PageHero
        eyebrow="Error 404"
        title="Esta calle no existe"
        lead="La dirección no corresponde a ninguna página del portal. Puede que el enlace esté mal escrito o que el contenido se haya movido."
        actions={
          <>
            <ActionLink variant="primary" to={ROUTES.home}>
              Volver al inicio
            </ActionLink>
            <ActionLink to={ROUTES.help}>Buscar en la ayuda</ActionLink>
          </>
        }
      />
      <p className="muted">
        También puedes revisar <Link to={ROUTES.world}>el mundo</Link>,{' '}
        <Link to={ROUTES.news}>las noticias</Link> o el{' '}
        <Link to={ROUTES.status}>estado del servicio</Link>.
      </p>
    </div>
  );
}
