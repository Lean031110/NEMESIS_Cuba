import type { JSX } from 'react';
import { ANNOUNCEMENTS } from '../../content/announcements';
import { Badge, Card } from '../../ui';
import { formatContentDate, PageHero, Section } from '../components/content';

const CATEGORY_LABEL: Record<string, string> = {
  servicio: 'Servicio',
  mantenimiento: 'Mantenimiento',
  seguridad: 'Seguridad',
  administracion: 'Administración',
  alcance: 'Alcance',
};

export function AnnouncementsPage(): JSX.Element {
  const current = ANNOUNCEMENTS.filter((announcement) => announcement.status === 'vigente');
  const history = ANNOUNCEMENTS.filter((announcement) => announcement.status === 'historico');

  return (
    <div className="portal-page">
      <PageHero
        eyebrow="Anuncios oficiales"
        title="Comunicados del equipo"
        lead="Los anuncios no son noticias: informan de servicios, mantenimiento, seguridad y reglas. Cada uno declara prioridad, fecha y vigencia."
      />

      <Section eyebrow="Vigentes" title="Comunicados activos">
        <ul className="announcement-list">
          {current.map((announcement) => (
            <li key={announcement.id} id={announcement.id}>
              <Card className="announcement-card">
                <div className="feature-card__head">
                  <div>
                    <p className="muted">
                      <time dateTime={announcement.publishedAt}>
                        {formatContentDate(announcement.publishedAt)}
                      </time>{' '}
                      · {CATEGORY_LABEL[announcement.category] ?? announcement.category}
                    </p>
                    <h2>{announcement.title}</h2>
                  </div>
                  <Badge tone={announcement.priority === 'alta' ? 'danger' : 'warning'}>
                    Prioridad {announcement.priority}
                  </Badge>
                </div>
                <p>{announcement.summary}</p>
                {announcement.body.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
                <p className="muted">
                  {announcement.validUntil === null
                    ? 'Sin fecha de caducidad publicada.'
                    : `Vigente hasta ${formatContentDate(announcement.validUntil)}.`}
                </p>
              </Card>
            </li>
          ))}
        </ul>
      </Section>

      {history.length > 0 && (
        <Section eyebrow="Archivo" title="Anuncios anteriores" tone="sunken">
          <ul className="announcement-list">
            {history.map((announcement) => (
              <li key={announcement.id} id={announcement.id}>
                <Card>
                  <h2>{announcement.title}</h2>
                  <p>{announcement.summary}</p>
                  <p className="muted">{formatContentDate(announcement.publishedAt)}</p>
                </Card>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section eyebrow="Política" title="Cómo se publican los anuncios">
        <ul className="plain-list">
          <li>Un anuncio no se convierte en noticia ni al contrario: son superficies distintas.</li>
          <li>Los anuncios caducados se conservan en el archivo cuando corresponde.</li>
          <li>No se anuncian servicios que no estén configurados en el despliegue.</li>
        </ul>
      </Section>
    </div>
  );
}
