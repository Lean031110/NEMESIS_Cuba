import type { JSX } from 'react';
import { Link } from '../../app/router';
import { ROUTES } from '../../app/routes';
import { RELEASES } from '../../content/releases';
import { Badge, Card } from '../../ui';
import { formatContentDate, PageHero, Section } from '../components/content';

export function ReleasesPage(): JSX.Element {
  const ordered = [...RELEASES].sort((a, b) => b.date.localeCompare(a.date));
  return (
    <div className="portal-page">
      <PageHero
        eyebrow="Novedades"
        title="Historial de versiones"
        lead="Cada entrada cita su fuente en el repositorio. Los cambios no verificados aparecen como pendientes, nunca como entregados."
      />

      <Section eyebrow="Versiones" title="Últimos cambios del proyecto">
        <ol className="timeline">
          {ordered.map((release) => (
            <li key={release.version} className="timeline__item">
              <div className="timeline__marker" aria-hidden="true" />
              <Card className="timeline__card">
                <div className="feature-card__head">
                  <div>
                    <p className="muted">
                      <time dateTime={release.date}>{formatContentDate(release.date)}</time>
                    </p>
                    <h2>
                      v{release.version} · {release.title}
                    </h2>
                  </div>
                  <Badge tone={release.version === ordered[0]?.version ? 'success' : 'info'}>
                    {release.version === ordered[0]?.version ? 'Actual' : 'Anterior'}
                  </Badge>
                </div>
                <p>{release.summary}</p>

                <div className="release-columns">
                  <div>
                    <h3>Cambios importantes</h3>
                    <ul>
                      {release.changes.map((change) => (
                        <li key={change}>{change}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h3>Correcciones</h3>
                    {release.fixes.length === 0 ? (
                      <p className="muted">Sin correcciones registradas.</p>
                    ) : (
                      <ul>
                        {release.fixes.map((fix) => (
                          <li key={fix}>{fix}</li>
                        ))}
                      </ul>
                    )}
                    <h3>Pendiente</h3>
                    <ul>
                      {release.pending.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <p className="muted">Fuente: {release.source}</p>
              </Card>
            </li>
          ))}
        </ol>
      </Section>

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
