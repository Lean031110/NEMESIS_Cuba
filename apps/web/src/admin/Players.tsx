import { useState, type JSX } from 'react';
import { Badge, Button, Card, Field } from '../../../../packages/design-system';
import { adminApi, type AdminPlayer, type AdminPlayerDetail } from './adminApi';
import {
  Empty,
  ErrorNotice,
  Loading,
  Notice,
  Pager,
  adminErrorMessage,
  formatDate,
} from './adminUi';

export function Players(): JSX.Element {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<readonly AdminPlayer[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queryError, setQueryError] = useState<string | null>(null);
  const [selected, setSelected] = useState<AdminPlayerDetail | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);

  async function search(nextPage = 1): Promise<void> {
    const value = query.trim();
    if (value.length < 2) {
      setQueryError('Escribe al menos dos caracteres del personaje o de la cuenta.');
      return;
    }
    setQueryError(null);
    setLoading(true);
    setError(null);
    setSelected(null);
    setDetailError(null);
    try {
      const result = await adminApi.players(value, nextPage);
      setItems(result.items);
      setHasMore(result.hasMore);
      setPage(result.page);
    } catch (caught) {
      setError(adminErrorMessage(caught));
    } finally {
      setLoading(false);
    }
  }

  async function open(characterId: string): Promise<void> {
    setDetailError(null);
    try {
      setSelected(await adminApi.player(characterId));
    } catch (caught) {
      setDetailError(adminErrorMessage(caught));
    }
  }

  return (
    <div className="admin-stack">
      <div className="admin-toolbar">
        <div>
          <h2>Jugadores</h2>
          <p className="admin-muted">
            Consulta de soporte: presencia, silencios y actividad de moderación. Solo lectura.
          </p>
        </div>
        <Badge tone="info">moderation.read</Badge>
      </div>

      <Card title="Buscar jugador" subtitle="Por nombre de personaje o de cuenta">
        <form
          className="admin-form-grid"
          onSubmit={(event) => {
            event.preventDefault();
            void search(1);
          }}
        >
          <Field id="player-query" label="Nombre o identificador" hint="Mínimo dos caracteres">
            {(control) => (
              <input
                {...control}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            )}
          </Field>
          {queryError !== null && (
            <p className="admin-error" role="alert">
              {queryError}
            </p>
          )}
          <div className="admin-actions">
            <Button type="submit" loading={loading}>
              Buscar
            </Button>
          </div>
        </form>
      </Card>

      {error !== null && <ErrorNotice error={error} onRetry={() => void search(page)} />}
      {loading && items === null && <Loading label="Buscando jugadores…" />}
      {items !== null && items.length === 0 && <Empty title="Sin jugadores para esa búsqueda" />}
      {items !== null && items.length > 0 && (
        <Card title="Resultados" subtitle="Selecciona un personaje para ver su expediente">
          <ul className="admin-list">
            {items.map((player) => (
              <li key={player.characterId}>
                <StatusLine player={player} />
                <p className="admin-muted">
                  {player.username} · {player.online ? 'en línea' : 'desconectado'} ·{' '}
                  {player.openReports} reportes abiertos · {player.moderationActions} acciones
                </p>
                <Button variant="secondary" size="sm" onClick={() => void open(player.characterId)}>
                  Ver expediente
                </Button>
              </li>
            ))}
          </ul>
          <Pager
            page={page}
            hasMore={hasMore}
            busy={loading}
            onPage={(next) => void search(next)}
            label="jugadores"
          />
        </Card>
      )}

      {detailError !== null && <ErrorNotice error={detailError} />}
      {selected !== null && (
        <Card title={`Expediente de ${selected.name}`} subtitle="Datos públicos y moderación">
          <div className="admin-grid">
            <article className="admin-stat">
              <span>Cuenta</span>
              <strong>{selected.username}</strong>
            </article>
            <article className="admin-stat">
              <span>Personaje desde</span>
              <strong>{formatDate(selected.createdAt)}</strong>
            </article>
            <article className="admin-stat">
              <span>Última presencia</span>
              <strong>
                {selected.lastSeenAt === null ? 'sin registro' : formatDate(selected.lastSeenAt)}
              </strong>
            </article>
            <article className="admin-stat">
              <span>Silencio vigente</span>
              <strong>
                {selected.mutedUntil === null ? 'ninguno' : formatDate(selected.mutedUntil)}
              </strong>
            </article>
          </div>
          <h3>Intervenciones recientes</h3>
          {selected.recentModeration.length === 0 ? (
            <Empty title="Sin intervenciones" />
          ) : (
            <ul className="admin-list">
              {selected.recentModeration.map((entry) => (
                <li key={entry.id}>
                  <strong>{entry.action}</strong> · {entry.actor} · {formatDate(entry.createdAt)}
                  <p className="admin-muted">{entry.reason}</p>
                </li>
              ))}
            </ul>
          )}
          <h3>Reportes recibidos</h3>
          {selected.recentReports.length === 0 ? (
            <Empty title="Sin reportes" />
          ) : (
            <ul className="admin-list">
              {selected.recentReports.map((entry) => (
                <li key={entry.id}>
                  <strong>{entry.status}</strong> · {formatDate(entry.createdAt)}
                  <p className="admin-muted">{entry.reason}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
      {detailError === null && selected === null && items !== null && items.length > 0 && (
        <Notice tone="info">
          El expediente es de solo lectura; las acciones se hacen en Moderación.
        </Notice>
      )}
    </div>
  );
}

function StatusLine({ player }: { readonly player: AdminPlayer }): JSX.Element {
  return (
    <span>
      <Badge tone={player.online ? 'success' : 'info'}>
        {player.online ? 'en línea' : 'desconectado'}
      </Badge>{' '}
      <strong>{player.name}</strong>
      {player.mutedUntil === null ? null : <Badge tone="warning">silenciado</Badge>}
    </span>
  );
}
