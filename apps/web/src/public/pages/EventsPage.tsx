import type { JSX } from 'react';
import { ActionLink } from '../../app/components/ActionLink';
import { ROUTES } from '../../app/routes';
import { EVENTS_POLICY, PUBLIC_EVENTS } from '../../content/events';
import { Card } from '../../ui';
import { EmptyBlock, PageHero, Section } from '../components/content';

export function EventsPage(): JSX.Element {
  const upcoming = PUBLIC_EVENTS.filter((event) => event.status === 'programado');
  const active = PUBLIC_EVENTS.filter((event) => event.status === 'activo');
  const past = PUBLIC_EVENTS.filter((event) => event.status === 'finalizado');

  return (
    <div className="portal-page">
      <PageHero
        eyebrow="Eventos"
        title="Calendario público"
        lead="Eventos con fecha, horario de Cuba, territorio y requisitos verificados. No mostramos eventos de demostración ni inscripciones que no puedan confirmarse."
        actions={<ActionLink to={ROUTES.community}>Participar en la comunidad</ActionLink>}
      />

      <Section eyebrow="Próximos" title="Eventos programados">
        {upcoming.length === 0 ? (
          <EmptyBlock title={EVENTS_POLICY.title} text={EVENTS_POLICY.text} />
        ) : (
          <ul className="event-list">
            {upcoming.map((event) => (
              <li key={event.id}>
                <Card>
                  <h3>{event.title}</h3>
                  <p>{event.summary}</p>
                  <p className="muted">
                    {event.startsAt} · {event.timezone}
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
                  <h3>{event.title}</h3>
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
                  <h3>{event.title}</h3>
                  <p>{event.summary}</p>
                </Card>
              </li>
            ))}
          </ul>
        </Section>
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
