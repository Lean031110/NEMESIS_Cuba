import { useCallback, useEffect, useState, type JSX } from 'react';
import type { AuthSession } from '../auth/authApi';
import { errorLabel } from '../api/client';
import type { PhoneApi } from '../api/phoneApi';
import type {
  FriendRequestView,
  PlayerSearchResult,
  ProfileView,
  PublicProfileView,
  SocialSummary,
} from '../api/types';
import { relativeTime, shortId } from './format';

export interface SocialAppProps {
  readonly api: PhoneApi;
  readonly session: AuthSession;
  readonly onOpenChat: (targetId: string) => void;
  readonly onCopyId: (id: string) => void;
  readonly onSummary: (summary: SocialSummary) => void;
}

interface FriendRow {
  readonly characterId: string;
  readonly profile: PublicProfileView | null;
}

interface RequestRow {
  readonly request: FriendRequestView;
  readonly profile: PublicProfileView | null;
}

export function SocialApp({
  api,
  session,
  onOpenChat,
  onCopyId,
  onSummary,
}: SocialAppProps): JSX.Element {
  const [profile, setProfile] = useState<ProfileView | null>(null);
  const [friends, setFriends] = useState<FriendRow[]>([]);
  const [incoming, setIncoming] = useState<RequestRow[]>([]);
  const [outgoing, setOutgoing] = useState<RequestRow[]>([]);
  const [summary, setSummary] = useState<SocialSummary | null>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PlayerSearchResult[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'amigos' | 'solicitudes' | 'buscar'>('amigos');

  const load = useCallback(async (): Promise<void> => {
    setError(null);
    try {
      const [nextProfile, nextSummary, nextFriends, nextIncoming, nextOutgoing] = await Promise.all(
        [
          api.profile(),
          api.socialSummary(),
          api.friends(),
          api.friendRequests('incoming'),
          api.friendRequests('outgoing'),
        ],
      );
      const profiles = await Promise.all(
        nextFriends.items.map(async (relationship) => ({
          characterId: relationship.targetId,
          profile: await api.publicProfile(relationship.targetId).catch(() => null),
        })),
      );
      const incomingRows = await Promise.all(
        nextIncoming.items.map(async (request) => ({
          request,
          profile: await api.publicProfile(request.fromId).catch(() => null),
        })),
      );
      const outgoingRows = await Promise.all(
        nextOutgoing.items.map(async (request) => ({
          request,
          profile: await api.publicProfile(request.toId).catch(() => null),
        })),
      );
      setProfile(nextProfile);
      setSummary(nextSummary);
      onSummary(nextSummary);
      setFriends(profiles);
      setIncoming(incomingRows);
      setOutgoing(outgoingRows);
    } catch (caught) {
      setError(errorLabel(caught));
    }
  }, [api, onSummary]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(key: string, action: () => Promise<void>): Promise<void> {
    setBusy(key);
    setError(null);
    try {
      await action();
      await load();
    } catch (caught) {
      setError(errorLabel(caught));
    } finally {
      setBusy(null);
    }
  }

  async function search(): Promise<void> {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      return;
    }
    setBusy('search');
    setError(null);
    try {
      const response = await api.searchPlayers(trimmed);
      setResults(response.items);
      setTab('buscar');
    } catch (caught) {
      setError(errorLabel(caught));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="app-scroll social-app" data-testid="social-app">
      <section className="social-head">
        <div className="avatar">{session.character.name.slice(0, 1).toUpperCase()}</div>
        <div>
          <p className="eyebrow">Red de vecinos</p>
          <h2>{profile?.name ?? session.character.name}</h2>
          <p className="muted small">
            {profile?.city ?? 'La Habana'} · {profile?.occupation ?? 'ciudadano'}
          </p>
        </div>
        <button
          type="button"
          className="text-action align-right"
          onClick={() => onCopyId(session.character.characterId)}
        >
          copiar ID
        </button>
      </section>

      {summary !== null && (
        <div className="social-stats">
          <span>
            <strong>{summary.friendCount}</strong> amigos
          </span>
          <span>
            <strong>{summary.pendingIncoming}</strong> por aceptar
          </span>
          <span>
            <strong>{summary.visitsReceived30d}</strong> visitas
          </span>
        </div>
      )}

      <div className="segmented" role="tablist" aria-label="Secciones sociales">
        {(['amigos', 'solicitudes', 'buscar'] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            className={tab === value ? 'is-active' : ''}
            onClick={() => setTab(value)}
          >
            {value}
            {value === 'solicitudes' && incoming.length > 0 && (
              <span className="badge-count">{incoming.length}</span>
            )}
          </button>
        ))}
      </div>

      {error !== null && <p className="inline-error">{error}</p>}

      {tab === 'amigos' && (
        <section className="list-stack">
          {friends.length === 0 && (
            <div className="empty-state">
              <strong>Aún no tienes amigos aquí.</strong>
              <p>Comparte tu ID o busca a otra persona por su nombre de personaje.</p>
              <button type="button" className="primary" onClick={() => setTab('buscar')}>
                Buscar a alguien
              </button>
            </div>
          )}
          {friends.map(({ characterId, profile: friendProfile }) => (
            <article key={characterId} className="person-card">
              <div className="avatar avatar--small">
                {(friendProfile?.name ?? '?').slice(0, 1).toUpperCase()}
              </div>
              <div className="person-card__body">
                <strong>{friendProfile?.name ?? shortId(characterId)}</strong>
                <small>
                  {friendProfile?.occupation ?? 'vecino'}
                  {friendProfile?.city === undefined ? '' : ` · ${friendProfile.city}`}
                </small>
              </div>
              <div className="person-card__actions">
                <button
                  type="button"
                  className="primary small"
                  onClick={() => onOpenChat(characterId)}
                >
                  Chatear
                </button>
                <button
                  type="button"
                  className="ghost small"
                  onClick={() =>
                    void run(`visit-${characterId}`, async () => {
                      await api.visit(characterId);
                    })
                  }
                  disabled={busy !== null}
                >
                  Visitar
                </button>
              </div>
            </article>
          ))}
        </section>
      )}

      {tab === 'solicitudes' && (
        <section className="list-stack">
          <h3 className="section-title">Te quieren agregar</h3>
          {incoming.length === 0 && <p className="muted">No hay solicitudes pendientes.</p>}
          {incoming.map(({ request, profile: requestProfile }) => (
            <article key={request.requestId} className="person-card">
              <div className="avatar avatar--small">
                {(requestProfile?.name ?? '?').slice(0, 1).toUpperCase()}
              </div>
              <div className="person-card__body">
                <strong>{requestProfile?.name ?? shortId(request.fromId)}</strong>
                <small>
                  {request.message ?? 'quiere ser tu amigo'} · {relativeTime(request.createdAt)}
                </small>
              </div>
              <div className="person-card__actions">
                <button
                  type="button"
                  className="primary small"
                  disabled={busy !== null}
                  onClick={() =>
                    void run(`accept-${request.requestId}`, async () => {
                      await api.respondFriendRequest(request.requestId, 'accept');
                    })
                  }
                >
                  Aceptar
                </button>
                <button
                  type="button"
                  className="ghost small"
                  disabled={busy !== null}
                  onClick={() =>
                    void run(`reject-${request.requestId}`, async () => {
                      await api.respondFriendRequest(request.requestId, 'reject');
                    })
                  }
                >
                  Rechazar
                </button>
              </div>
            </article>
          ))}

          <h3 className="section-title">Enviadas</h3>
          {outgoing.length === 0 && <p className="muted">No tienes solicitudes enviadas.</p>}
          {outgoing.map(({ request, profile: requestProfile }) => (
            <article key={request.requestId} className="person-card person-card--muted">
              <div className="avatar avatar--small">
                {(requestProfile?.name ?? '?').slice(0, 1).toUpperCase()}
              </div>
              <div className="person-card__body">
                <strong>{requestProfile?.name ?? shortId(request.toId)}</strong>
                <small>pendiente · {relativeTime(request.createdAt)}</small>
              </div>
              <button
                type="button"
                className="ghost small"
                disabled={busy !== null}
                onClick={() =>
                  void run(`cancel-${request.requestId}`, async () => {
                    await api.cancelFriendRequest(request.requestId);
                  })
                }
              >
                Cancelar
              </button>
            </article>
          ))}
        </section>
      )}

      {tab === 'buscar' && (
        <section className="list-stack">
          <form
            className="search-row"
            onSubmit={(event) => {
              event.preventDefault();
              void search();
            }}
          >
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Nombre de personaje o usuario"
              minLength={2}
              maxLength={40}
              aria-label="Buscar personas"
            />
            <button type="submit" className="primary" disabled={busy !== null}>
              Buscar
            </button>
          </form>
          {results === null && (
            <p className="muted">
              Busca por el nombre de personaje. También puedes pegar el ID exacto de la otra persona
              si ya lo tienes.
            </p>
          )}
          {results !== null && results.length === 0 && (
            <p className="muted">No aparece nadie con ese nombre.</p>
          )}
          {results?.map((result) => (
            <article key={result.characterId} className="person-card">
              <div className="avatar avatar--small">{result.name.slice(0, 1).toUpperCase()}</div>
              <div className="person-card__body">
                <strong>{result.name}</strong>
                <small>
                  @{result.username}
                  {result.city === undefined ? '' : ` · ${result.city}`}
                </small>
                {result.bio !== undefined && <p className="person-card__bio">{result.bio}</p>}
              </div>
              {result.relationship === 'friend' ? (
                <button
                  type="button"
                  className="primary small"
                  onClick={() => onOpenChat(result.characterId)}
                >
                  Chatear
                </button>
              ) : result.relationship === 'blocked' ? (
                <span className="tag tag--danger">bloqueado</span>
              ) : result.requestPending ? (
                <span className="tag">pendiente</span>
              ) : (
                <button
                  type="button"
                  className="primary small"
                  disabled={busy !== null}
                  onClick={() =>
                    void run(`add-${result.characterId}`, async () => {
                      await api.sendFriendRequest(result.characterId);
                    })
                  }
                >
                  Agregar
                </button>
              )}
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
