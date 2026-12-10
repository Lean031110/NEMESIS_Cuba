import { useCallback, type JSX } from 'react';
import { publicApi } from '../../api/publicApi';
import { useApi } from '../../api/useApi';
import { Badge, Button, Card } from '../../ui';
import {
  ErrorBlock,
  formatTimestamp,
  LoadingBlock,
  PageHero,
  Section,
} from '../components/content';

const LABEL: Record<string, string> = {
  operational: 'Operativo',
  degraded: 'Degradado',
  maintenance: 'Mantenimiento',
  incident: 'Incidente',
  unavailable: 'No disponible',
};

function tone(status: string): 'success' | 'warning' | 'danger' | 'info' {
  if (status === 'operational') return 'success';
  if (status === 'degraded' || status === 'maintenance') return 'warning';
  if (status === 'unavailable' || status === 'incident') return 'danger';
  return 'info';
}

export function StatusPage(): JSX.Element {
  const load = useCallback((signal: AbortSignal) => publicApi.status(signal), []);
  const statsLoad = useCallback((signal: AbortSignal) => publicApi.stats(signal), []);
  const status = useApi(load, []);
  const stats = useApi(statsLoad, []);

  return (
    <div className="portal-page">
      <PageHero
        eyebrow="Estado del servicio"
        title="Comprobación real del sistema"
        lead="Este panel consulta la API, la base de datos, el historial de migraciones y los servicios del mundo. No confunde una respuesta HTTP positiva con disponibilidad completa del juego."
        actions={
          <Button
            variant="secondary"
            onClick={() => {
              status.reload();
              stats.reload();
            }}
          >
            Volver a comprobar
          </Button>
        }
      />

      {status.state.status === 'loading' && <LoadingBlock label="Consultando componentes…" />}
      {status.state.status === 'error' && (
        <ErrorBlock
          failure={status.state.failure}
          onRetry={status.reload}
          title="No se pudo consultar el estado"
        />
      )}
      {status.state.status === 'ready' && (
        <Section
          eyebrow="Ahora"
          title="Estado general"
          description={`Última comprobación: ${formatTimestamp(status.state.data.checkedAt)}`}
        >
          <div className="status-hero">
            <Badge tone={tone(status.state.data.status)}>
              {LABEL[status.state.data.status] ?? status.state.data.status}
            </Badge>
            <p>{status.state.data.note}</p>
          </div>
          <ul className="component-cards">
            {status.state.data.components.map((component) => (
              <li key={component.id}>
                <Card>
                  <div className="feature-card__head">
                    <h3>{component.name}</h3>
                    <Badge tone={tone(component.status)}>
                      {LABEL[component.status] ?? component.status}
                    </Badge>
                  </div>
                  <p className="muted">{component.detail ?? 'Sin detalle adicional.'}</p>
                </Card>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section
        eyebrow="Mantenimiento e incidentes"
        title="Sin registro público todavía"
        description="La API devuelve listas vacías porque no existe un registro de incidentes públicos en este despliegue. No inventamos un historial."
        tone="sunken"
      >
        <div className="two-column">
          <Card>
            <h3>Mantenimiento programado</h3>
            <p className="muted">No hay ventanas de mantenimiento publicadas.</p>
          </Card>
          <Card>
            <h3>Incidentes</h3>
            <p className="muted">
              No hay incidentes registrados en esta superficie. Cuando exista un registro dedicado,
              aparecerán aquí con fecha, impacto y resolución.
            </p>
          </Card>
        </div>
      </Section>

      <Section eyebrow="Actividad" title="Indicadores agregados">
        {stats.state.status === 'loading' && <LoadingBlock label="Cargando indicadores…" />}
        {stats.state.status === 'error' && (
          <ErrorBlock failure={stats.state.failure} onRetry={stats.reload} />
        )}
        {stats.state.status === 'ready' && (
          <>
            <dl className="stat-grid">
              <div>
                <dt>Sesiones activas</dt>
                <dd>{stats.state.data.sessionsActive}</dd>
              </div>
              <div>
                <dt>En línea (5 min)</dt>
                <dd>{stats.state.data.onlineNow}</dd>
              </div>
              <div>
                <dt>Activos 24 h</dt>
                <dd>{stats.state.data.active24h}</dd>
              </div>
              <div>
                <dt>Activos 7 días</dt>
                <dd>{stats.state.data.active7d}</dd>
              </div>
              <div>
                <dt>Debates</dt>
                <dd>{stats.state.data.threads}</dd>
              </div>
              <div>
                <dt>Respuestas</dt>
                <dd>{stats.state.data.replies}</dd>
              </div>
            </dl>
            <p className="muted">{stats.state.data.presenceRule}</p>
            <p className="muted">Actualizado: {formatTimestamp(stats.state.data.updatedAt)}</p>
          </>
        )}
      </Section>
    </div>
  );
}
