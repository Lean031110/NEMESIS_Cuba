import { useCallback, useEffect, useState, type JSX } from 'react';
import { Button, Card } from '../../../../packages/design-system';
import { adminApi, type AdminWorldStatus } from './adminApi';
import { Empty, ErrorNotice, Loading, StatusBadge, adminErrorMessage, formatDate } from './adminUi';

function money(minor: number): string {
  return new Intl.NumberFormat('es-ES', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(minor / 100);
}

function Metric({
  label,
  value,
  hint,
}: {
  readonly label: string;
  readonly value: string | number;
  readonly hint?: string;
}): JSX.Element {
  return (
    <article className="admin-stat">
      <span>{label}</span>
      <strong>{value}</strong>
      {hint === undefined ? null : <span className="admin-muted">{hint}</span>}
    </article>
  );
}

export function WorldStatus(): JSX.Element {
  const [data, setData] = useState<AdminWorldStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback((): void => {
    setLoading(true);
    setError(null);
    void adminApi
      .worldStatus()
      .then((value) => setData(value))
      .catch((caught) => setError(adminErrorMessage(caught)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);

  if (loading && data === null) return <Loading label="Consultando estado del mundo…" />;
  if (error !== null && data === null) return <ErrorNotice error={error} onRetry={load} />;
  if (data === null) return <Empty title="Sin datos de estado" />;

  const kernel = data.readiness.kernel;
  return (
    <div className="admin-stack">
      <div className="admin-toolbar">
        <div>
          <h2>Estado del mundo</h2>
          <p className="admin-muted">
            Vista de solo lectura · actualizada {formatDate(data.updatedAt)}
          </p>
        </div>
        <Button variant="quiet" size="sm" loading={loading} onClick={load}>
          Refrescar
        </Button>
      </div>
      {error !== null && <ErrorNotice error={error} onRetry={load} />}

      <Card title="Servicio" subtitle="Proceso y disponibilidad verificada">
        <div className="admin-grid">
          <Metric label="API" value={data.api.status} hint={`versión ${data.api.version}`} />
          <Metric
            label="Tiempo activo"
            value={`${Math.floor(data.api.uptimeSeconds / 3600)} h`}
            hint={`${data.api.uptimeSeconds} s`}
          />
          <Metric
            label="PostgreSQL"
            value={data.readiness.database === 'ok' ? 'conectado' : 'sin conexión'}
            hint={`consulta ${data.database.probeLatencyMs} ms`}
          />
          <Metric
            label="Migraciones"
            value={data.readiness.migrations}
            hint={`${data.readiness.applied} de ${data.readiness.expected} aplicadas`}
          />
          <Metric
            label="Kernel"
            value={kernel?.state ?? 'no configurado'}
            hint={
              kernel === null
                ? 'Sin snapshot del kernel'
                : `${kernel.modules - kernel.notReady.length} de ${kernel.modules} módulos listos`
            }
          />
        </div>
      </Card>

      <Card title="Componentes publicados" subtitle="Los mismos datos que sirve /public/status">
        <ul className="admin-list">
          {data.services.map((service) => (
            <li key={service.id}>
              <StatusBadge status={service.status} /> <strong>{service.name}</strong>
              <p className="admin-muted">{service.detail}</p>
            </li>
          ))}
        </ul>
      </Card>

      <Card title="Módulos del kernel" subtitle="Estado real reportado por cada módulo">
        {data.modules.length === 0 ? (
          <Empty title="El kernel no está configurado en este proceso" />
        ) : (
          <ul className="admin-list">
            {data.modules.map((module) => (
              <li key={module.id}>
                <StatusBadge status={module.status} /> <strong>{module.id}</strong>
                <span className="admin-muted">
                  {' '}
                  · {module.kind} · v{module.version}
                  {module.health === null ? '' : ` · salud ${module.health}`}
                </span>
                {module.detail === null ? null : <p className="admin-muted">{module.detail}</p>}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="admin-chat-columns">
        <Card title="Población" subtitle="Cuentas, personajes y presencia">
          <div className="admin-grid">
            <Metric label="Cuentas" value={data.population.accounts} />
            <Metric label="Personajes" value={data.population.characters} />
            <Metric label="Sesiones activas" value={data.population.sessionsActive} />
            <Metric label="En línea" value={data.population.playersOnline} />
            <Metric label="Activos 24 h" value={data.population.active24h} />
            <Metric label="Activos 7 días" value={data.population.active7d} />
          </div>
        </Card>
        <Card title="Comunidad" subtitle="Foro, reportes y sugerencias">
          <div className="admin-grid">
            <Metric label="Debates" value={data.community.threads} />
            <Metric label="Respuestas" value={data.community.replies} />
            <Metric label="Reportes abiertos" value={data.community.reportsOpen} />
            <Metric label="Sugerencias en revisión" value={data.community.suggestionsInReview} />
            <Metric label="Debates ocultos" value={data.community.hiddenThreads} />
          </div>
        </Card>
      </div>

      <Card title="Economía" subtitle="Ledger y mercados del mundo">
        {data.economy === null ? (
          <Empty title="La economía no está expuesta en este despliegue" />
        ) : (
          <div className="admin-stack">
            <div className="admin-grid">
              {Object.entries(data.economy.moneySupply ?? {}).map(([currency, amount]) => (
                <Metric key={currency} label={`Masa monetaria ${currency}`} value={money(amount)} />
              ))}
              {data.economy.treasury === undefined ? null : (
                <>
                  <Metric
                    label="Tesorería (efectivo)"
                    value={money(data.economy.treasury.cashMinor)}
                  />
                  <Metric
                    label="Ingresos por impuestos"
                    value={money(data.economy.treasury.taxIncomeMinor)}
                  />
                </>
              )}
              {data.economy.stateMarket === undefined ? null : (
                <>
                  <Metric label="Productos del mercado" value={data.economy.stateMarket.products} />
                  <Metric label="Unidades en stock" value={data.economy.stateMarket.stockUnits} />
                </>
              )}
              {data.economy.revolico === undefined ? null : (
                <Metric label="Anuncios activos" value={data.economy.revolico.activeListings} />
              )}
              {data.economy.cadeca === undefined ? null : (
                <>
                  <Metric label="Tasa activa" value={data.economy.cadeca.activeRateVersion} />
                  <Metric label="Conversiones" value={data.economy.cadeca.conversionsTotal} />
                </>
              )}
              {data.economy.journals === undefined ? null : (
                <>
                  <Metric label="Asientos contables" value={data.economy.journals.total} />
                  <Metric label="Cuentas con desvío" value={data.economy.journals.driftAccounts} />
                </>
              )}
            </div>
            {data.economy.suspicious !== undefined && data.economy.suspicious.length > 0 && (
              <div>
                <h3>Operaciones marcadas</h3>
                <ul className="admin-list">
                  {data.economy.suspicious.map((entry) => (
                    <li key={entry.journalId}>
                      <strong>{entry.operation}</strong> · {money(entry.amountMinor)} ·{' '}
                      {formatDate(entry.createdAt)}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Card>

      <Card title="Chat" subtitle="Agregados del mundo">
        {data.chat === null ? (
          <Empty title="El chat no está expuesto en este despliegue" />
        ) : (
          <div className="admin-grid">
            <Metric label="Conversaciones" value={data.chat.conversations} />
            <Metric label="Privados" value={data.chat.privateConversations} />
            <Metric label="Mensajes 24 h" value={data.chat.messages24h} />
            <Metric label="Reportes abiertos" value={data.chat.openReports} />
            <Metric label="Silenciados" value={data.chat.mutedMembers} />
          </div>
        )}
      </Card>

      <Card title="Últimas actuaciones administrativas" subtitle="Auditoría persistida">
        {data.recentAdminActions.length === 0 ? (
          <Empty title="Sin acciones registradas" />
        ) : (
          <ul className="admin-list">
            {data.recentAdminActions.map((entry) => (
              <li key={entry.id}>
                <strong>{entry.action}</strong> · {entry.actorRole} / {entry.actorId} ·{' '}
                {entry.targetType} / {entry.targetId}
                <span className="admin-muted"> · {formatDate(entry.createdAt)}</span>
                {entry.reason === null ? null : <p className="admin-muted">{entry.reason}</p>}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Todavía no expuesto" subtitle="Sin fuente real en la API">
        <ul className="admin-list">
          {data.unavailable.map((entry) => (
            <li key={entry.id}>
              <strong>{entry.label}</strong>
              <p className="admin-muted">{entry.reason}</p>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
