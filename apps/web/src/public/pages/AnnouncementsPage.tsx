import { useCallback, type JSX } from 'react';
import { ROUTES } from '../../app/routes';
import { ActionLink } from '../../app/components/ActionLink';
import { publicApi, type EditorialEntry } from '../../api/publicApi';
import { useApi } from '../../api/useApi';
import { Badge, Card } from '../../ui';
import {
  Breadcrumbs,
  EmptyBlock,
  ErrorBlock,
  formatContentDate,
  LoadingBlock,
  PageHero,
  Section,
} from '../components/content';

const CATEGORY_LABEL: Record<string, string> = {
  general: 'General',
  servicio: 'Servicio',
  mantenimiento: 'Mantenimiento',
  seguridad: 'Seguridad',
  cuenta: 'Cuenta',
  comunidad: 'Comunidad',
};

const PRIORITY_LABEL: Record<string, string> = {
  normal: 'Informativa',
  important: 'Importante',
  critical: 'Crítica',
};

function priority(entry: EditorialEntry): string {
  const value = entry.metadata['priority'];
  return typeof value === 'string' ? value : 'normal';
}

function expiresAt(entry: EditorialEntry): string | null {
  const value = entry.metadata['expiresAt'];
  return typeof value === 'string' ? value : null;
}

export function AnnouncementsPage(): JSX.Element {
  const load = useCallback(
    (signal: AbortSignal) => publicApi.editorial('announcement', { page: 1, pageSize: 50 }, signal),
    [],
  );
  const feed = useApi(load, []);
  const items = feed.state.status === 'ready' ? feed.state.data.items : [];
  const now = Date.now();
  const current = items.filter((entry) => {
    const until = expiresAt(entry);
    return until === null || new Date(until).getTime() > now;
  });
  const history = items.filter((entry) => {
    const until = expiresAt(entry);
    return until !== null && new Date(until).getTime() <= now;
  });

  return (
    <div className="portal-page">
      <PageHero
        eyebrow="Anuncios oficiales"
        title="Comunicados del equipo"
        lead="Los anuncios no son noticias: informan de servicios, mantenimiento, seguridad y reglas. Cada uno declara prioridad, fecha y vigencia. Los caducados se conservan en el historial."
      />

      {feed.state.status === 'loading' && <LoadingBlock label="Cargando anuncios…" />}
      {feed.state.status === 'error' && (
        <ErrorBlock
          failure={feed.state.failure}
          onRetry={feed.reload}
          title="No se pudieron cargar los anuncios"
        />
      )}

      {feed.state.status === 'ready' && (
        <>
          <Section eyebrow="Vigentes" title="Comunicados activos">
            {current.length === 0 ? (
              <p className="muted">No hay comunicados vigentes en este momento.</p>
            ) : (
              <ul className="announcement-list">
                {current.map((entry) => (
                  <li key={entry.id} id={entry.slug}>
                    <Card className="announcement-card">
                      <div className="feature-card__head">
                        <div>
                          <p className="muted">
                            <time dateTime={entry.publishedAt ?? ''}>
                              {formatContentDate(entry.publishedAt ?? '')}
                            </time>{' '}
                            · {CATEGORY_LABEL[entry.category] ?? entry.category}
                          </p>
                          <h2>{entry.title}</h2>
                        </div>
                        <Badge tone={priority(entry) === 'critical' ? 'danger' : 'warning'}>
                          Prioridad {PRIORITY_LABEL[priority(entry)] ?? priority(entry)}
                        </Badge>
                      </div>
                      <p>{entry.summary}</p>
                      <p className="muted">
                        {expiresAt(entry) === null
                          ? 'Sin fecha de caducidad publicada.'
                          : `Vigente hasta ${formatContentDate(expiresAt(entry) ?? '')}.`}
                      </p>
                      <ActionLink to={`/anuncios/${entry.slug}`}>Leer el comunicado</ActionLink>
                    </Card>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          {history.length > 0 && (
            <Section eyebrow="Historial" title="Comunicados caducados" tone="sunken">
              <ul className="announcement-list">
                {history.map((entry) => (
                  <li key={entry.id} id={entry.slug}>
                    <Card>
                      <p className="muted">
                        {formatContentDate(entry.publishedAt ?? '')} ·{' '}
                        {CATEGORY_LABEL[entry.category] ?? entry.category} · caducado el{' '}
                        {formatContentDate(expiresAt(entry) ?? '')}
                      </p>
                      <h3>{entry.title}</h3>
                      <p>{entry.summary}</p>
                      <ActionLink to={`/anuncios/${entry.slug}`}>Leer el comunicado</ActionLink>
                    </Card>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </>
      )}
    </div>
  );
}

export function AnnouncementDetailPage({ slug }: { readonly slug: string }): JSX.Element {
  const load = useCallback(
    (signal: AbortSignal) => publicApi.editorialEntry('announcement', slug, signal),
    [slug],
  );
  const announcement = useApi(load, [slug]);

  if (announcement.state.status === 'loading') {
    return (
      <div className="portal-page">
        <LoadingBlock label="Cargando el comunicado…" />
      </div>
    );
  }

  if (announcement.state.status === 'error') {
    return (
      <div className="portal-page">
        <Breadcrumbs
          items={[
            { label: 'Inicio', to: ROUTES.home },
            { label: 'Anuncios', to: ROUTES.announcements },
            { label: 'No encontrado' },
          ]}
        />
        <EmptyBlock
          title="Comunicado no encontrado"
          text="El enlace no corresponde a ningún anuncio publicado."
          action={<ActionLink to={ROUTES.announcements}>Ver todos los anuncios</ActionLink>}
        />
      </div>
    );
  }

  const entry = announcement.state.data;
  return (
    <div className="portal-page">
      <Breadcrumbs
        items={[
          { label: 'Inicio', to: ROUTES.home },
          { label: 'Anuncios', to: ROUTES.announcements },
          { label: entry.title },
        ]}
      />
      <article className="article">
        <header className="article__head">
          <Badge tone={priority(entry) === 'critical' ? 'danger' : 'warning'}>
            {PRIORITY_LABEL[priority(entry)] ?? priority(entry)}
          </Badge>
          <h1>{entry.title}</h1>
          <p className="article__lead">{entry.summary}</p>
          <p className="muted">
            <time dateTime={entry.publishedAt ?? ''}>
              {formatContentDate(entry.publishedAt ?? '')}
            </time>{' '}
            · {CATEGORY_LABEL[entry.category] ?? entry.category} · {entry.author}
          </p>
        </header>
        <div className="prose" dangerouslySetInnerHTML={{ __html: entry.bodyHtml }} />
        <p className="muted">
          {expiresAt(entry) === null
            ? 'Sin fecha de caducidad publicada.'
            : `Vigente hasta ${formatContentDate(expiresAt(entry) ?? '')}.`}
        </p>
      </article>
    </div>
  );
}
