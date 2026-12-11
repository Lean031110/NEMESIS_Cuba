import { useCallback, type JSX } from 'react';
import { Link } from '../../app/router';
import { ROUTES } from '../../app/routes';
import { publicApi, type EditorialEntry } from '../../api/publicApi';
import { useApi } from '../../api/useApi';
import { EVENTS_POLICY } from '../../content/events';
import { Badge, Card } from '../../ui';
import {
  Breadcrumbs,
  EmptyBlock,
  ErrorBlock,
  formatContentDate,
  formatTimestamp,
  LoadingBlock,
  PageHero,
  Section,
} from '../components/content';

type EventState = 'programado' | 'activo' | 'finalizado';

function metadataDate(entry: EditorialEntry, key: string): Date | null {
  const value = entry.metadata[key];
  if (typeof value !== 'string') return null;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

function stateOf(entry: EditorialEntry, now: number): EventState {
  const start = metadataDate(entry, 'startsAt');
  const end = metadataDate(entry, 'endsAt');
  if (start !== null && start.getTime() > now) return 'programado';
  if (end !== null && end.getTime() < now) return 'finalizado';
  return 'activo';
}

function requirements(entry: EditorialEntry): readonly string[] {
  const value = entry.metadata['requirements'];
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

export function EventsPage(): JSX.Element {
  const load = useCallback(
    (signal: AbortSignal) => publicApi.editorial('event', { page: 1, pageSize: 50 }, signal),
    [],
  );
  const feed = useApi(load, []);
  const items = feed.state.status === 'ready' ? feed.state.data.items : [];
  const now = Date.now();
  const upcoming = items.filter((entry) => stateOf(entry, now) === 'programado');
  const active = items.filter((entry) => stateOf(entry, now) === 'activo');
  const past = items.filter((entry) => stateOf(entry, now) === 'finalizado');

  return (
    <div className="portal-page">
      <PageHero
        eyebrow="Eventos"
        title="Calendario público"
        lead="Eventos con fecha, horario de Cuba, territorio y requisitos verificados. No mostramos eventos de demostración ni inscripciones que no puedan confirmarse."
        actions={<Link to={ROUTES.community}>Participar en la comunidad</Link>}
      />

      {feed.state.status === 'loading' && <LoadingBlock label="Cargando eventos…" />}
      {feed.state.status === 'error' && (
        <ErrorBlock
          failure={feed.state.failure}
          onRetry={feed.reload}
          title="No se pudieron cargar los eventos"
        />
      )}

      {feed.state.status === 'ready' && (
        <>
          <Section eyebrow="Próximos" title="Eventos programados">
            {upcoming.length === 0 ? (
              <EmptyBlock title={EVENTS_POLICY.title} text={EVENTS_POLICY.text} />
            ) : (
              <ul className="event-list">
                {upcoming.map((event) => (
                  <li key={event.id}>
                    <Card>
                      <Badge tone="info">Programado</Badge>
                      <h3>
                        <Link to={`/eventos/${event.slug}`}>{event.title}</Link>
                      </h3>
                      <p>{event.summary}</p>
                      <p className="muted">
                        {formatTimestamp(event.metadata['startsAt'] as string)} · America/Havana
                      </p>
                    </Card>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          {active.length > 0 && (
            <Section eyebrow="Ahora" title="Eventos activos" tone="sunken">
              <ul className="event-list">
                {active.map((event) => (
                  <li key={event.id}>
                    <Card>
                      <Badge tone="success">Activo</Badge>
                      <h3>
                        <Link to={`/eventos/${event.slug}`}>{event.title}</Link>
                      </h3>
                      <p>{event.summary}</p>
                    </Card>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {past.length > 0 && (
            <Section eyebrow="Historial" title="Eventos finalizados">
              <ul className="event-list">
                {past.map((event) => (
                  <li key={event.id}>
                    <Card>
                      <h3>
                        <Link to={`/eventos/${event.slug}`}>{event.title}</Link>
                      </h3>
                      <p>{event.summary}</p>
                      <p className="muted">
                        Finalizado el{' '}
                        {formatContentDate(
                          (event.metadata['endsAt'] as string | undefined) ??
                            event.publishedAt ??
                            '',
                        )}
                      </p>
                    </Card>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </>
      )}

      <Section eyebrow="Requisitos" title="Qué hace falta para publicar un evento" tone="sunken">
        <ul className="plain-list">
          {EVENTS_POLICY.requirements.map((requirement) => (
            <li key={requirement}>{requirement}</li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

export function EventDetailPage({ slug }: { readonly slug: string }): JSX.Element {
  const load = useCallback(
    (signal: AbortSignal) => publicApi.editorialEntry('event', slug, signal),
    [slug],
  );
  const event = useApi(load, [slug]);
  if (event.state.status === 'loading') {
    return (
      <div className="portal-page">
        <LoadingBlock label="Cargando el evento…" />
      </div>
    );
  }
  if (event.state.status === 'error') {
    return (
      <div className="portal-page">
        <Breadcrumbs
          items={[
            { label: 'Inicio', to: ROUTES.home },
            { label: 'Eventos', to: ROUTES.events },
            { label: 'No encontrado' },
          ]}
        />
        <EmptyBlock
          title="Evento no encontrado"
          text="El enlace no corresponde a ningún evento publicado."
          action={<Link to={ROUTES.events}>Ver todos los eventos</Link>}
        />
      </div>
    );
  }
  const entry = event.state.data;
  const start = metadataDate(entry, 'startsAt');
  const end = metadataDate(entry, 'endsAt');
  return (
    <div className="portal-page">
      <Breadcrumbs
        items={[
          { label: 'Inicio', to: ROUTES.home },
          { label: 'Eventos', to: ROUTES.events },
          { label: entry.title },
        ]}
      />
      <article className="article">
        <header className="article__head">
          <Badge tone="info">{entry.category}</Badge>
          <h1>{entry.title}</h1>
          <p className="article__lead">{entry.summary}</p>
          <p className="muted">
            {start === null ? 'Fecha por confirmar' : formatTimestamp(start.toISOString())}
            {end === null ? '' : ` — ${formatTimestamp(end.toISOString())}`} · America/Havana
          </p>
        </header>
        <div className="prose" dangerouslySetInnerHTML={{ __html: entry.bodyHtml }} />
        {requirements(entry).length > 0 && (
          <Section eyebrow="Requisitos" title="Antes de participar">
            <ul className="plain-list">
              {requirements(entry).map((requirement) => (
                <li key={requirement}>{requirement}</li>
              ))}
            </ul>
          </Section>
        )}
        <p className="muted">
          Territorio:{' '}
          {typeof entry.metadata['territory'] === 'string' ? entry.metadata['territory'] : 'Global'}{' '}
          · Participación:{' '}
          {typeof entry.metadata['participation'] === 'string'
            ? entry.metadata['participation']
            : 'Consulta el comunicado.'}
        </p>
      </article>
    </div>
  );
}
