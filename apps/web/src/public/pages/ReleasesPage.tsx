import { useCallback, type JSX } from 'react';
import { Link } from '../../app/router';
import { ROUTES } from '../../app/routes';
import { publicApi, type EditorialEntry } from '../../api/publicApi';
import { useApi } from '../../api/useApi';
import { Badge, Card } from '../../ui';
import {
  ErrorBlock,
  formatContentDate,
  LoadingBlock,
  PageHero,
  Section,
} from '../components/content';

function list(entry: EditorialEntry, key: string): readonly string[] {
  const value = entry.metadata[key];
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

function version(entry: EditorialEntry): string {
  const value = entry.metadata['version'];
  return typeof value === 'string' ? value : entry.slug.replace(/^version-/, '').replace(/-/g, '.');
}

export function ReleasesPage(): JSX.Element {
  const load = useCallback(
    (signal: AbortSignal) => publicApi.editorial('release', { page: 1, pageSize: 50 }, signal),
    [],
  );
  const feed = useApi(load, []);
  const ordered = feed.state.status === 'ready' ? feed.state.data.items : [];

  return (
    <div className="portal-page">
      <PageHero
        eyebrow="Novedades"
        title="Historial de versiones"
        lead="Cada entrada cita su fuente en el repositorio. Los cambios no verificados aparecen como pendientes, nunca como entregados."
      />

      {feed.state.status === 'loading' && <LoadingBlock label="Cargando novedades…" />}
      {feed.state.status === 'error' && (
        <ErrorBlock
          failure={feed.state.failure}
          onRetry={feed.reload}
          title="No se pudieron cargar las novedades"
        />
      )}

      {feed.state.status === 'ready' && (
        <Section eyebrow="Versiones" title="Últimos cambios del proyecto">
          <ol className="timeline">
            {ordered.map((release, index) => (
              <li key={release.id} className="timeline__item">
                <div className="timeline__marker" aria-hidden="true" />
                <Card className="timeline__card">
                  <div className="feature-card__head">
                    <div>
                      <p className="muted">
                        <time dateTime={release.publishedAt ?? ''}>
                          {formatContentDate(release.publishedAt ?? '')}
                        </time>
                      </p>
                      <h2>v{version(release)}</h2>
                    </div>
                    <Badge tone={index === 0 ? 'success' : 'info'}>
                      {index === 0 ? 'Actual' : 'Anterior'}
                    </Badge>
                  </div>
                  <p>{release.summary}</p>

                  <div className="release-columns">
                    <div>
                      <h3>Cambios importantes</h3>
                      <ul>
                        {list(release, 'features').map((change) => (
                          <li key={change}>{change}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <h3>Correcciones</h3>
                      {list(release, 'fixes').length === 0 ? (
                        <p className="muted">Sin correcciones registradas.</p>
                      ) : (
                        <ul>
                          {list(release, 'fixes').map((fix) => (
                            <li key={fix}>{fix}</li>
                          ))}
                        </ul>
                      )}
                      <h3>Pendiente</h3>
                      <ul>
                        {list(release, 'known').map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <p className="muted">Fuente: CMS editorial de NÉMESIS CUBA.</p>
                </Card>
              </li>
            ))}
          </ol>
        </Section>
      )}

      <Section eyebrow="Seguimiento" title="Dónde consultar más" tone="sunken">
        <ul className="link-grid">
          <li>
            <Link to={ROUTES.news}>
              <strong>Noticias</strong>
              <span>Contexto editorial de las entregas más relevantes.</span>
            </Link>
          </li>
          <li>
            <Link to={ROUTES.announcements}>
              <strong>Anuncios oficiales</strong>
              <span>Cambios de servicio, mantenimiento y alcance.</span>
            </Link>
          </li>
          <li>
            <Link to={ROUTES.status}>
              <strong>Estado del servicio</strong>
              <span>Disponibilidad real de API, base de datos y migraciones.</span>
            </Link>
          </li>
        </ul>
      </Section>
    </div>
  );
}
