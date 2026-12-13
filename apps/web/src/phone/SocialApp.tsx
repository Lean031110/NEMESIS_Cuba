import { useCallback, useEffect, useRef, useState, type JSX } from 'react';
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
  readonly sessionSignal?: AbortSignal | undefined;
  readonly session: AuthSession;
  readonly initialTab?: 'amigos' | 'solicitudes' | 'buscar';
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
  sessionSignal,
  session,
  initialTab = 'amigos',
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
  const [tab, setTab] = useState<'amigos' | 'solicitudes' | 'buscar'>(initialTab);
  const mountedRef = useRef(true);
  const loadRequestRef = useRef(0);
  const searchRequestRef = useRef(0);
  const runRequestRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const load = useCallback(async (): Promise<void> => {
    const requestId = ++loadRequestRef.current;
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
      if (!mountedRef.current || requestId !== loadRequestRef.current) return;
      setProfile(nextProfile);
      setSummary(nextSummary);
      onSummary(nextSummary);
      setFriends(profiles);
      setIncoming(incomingRows);
      setOutgoing(outgoingRows);
    } catch (caught) {
      if (mountedRef.current && requestId === loadRequestRef.current) {
        setError(errorLabel(caught));
      }
    }
  }, [api, onSummary]);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (sessionSignal?.aborted) return;
    void load();
    const timer = setInterval(() => void load(), 15_000);
    return () => clearInterval(timer);
  }, [load, tab, sessionSignal]);

  async function run(key: string, action: () => Promise<void>): Promise<void> {
    const requestId = ++runRequestRef.current;
    setBusy(key);
    setError(null);
    try {
      await action();
      if (!mountedRef.current || requestId !== runRequestRef.current) return;
      await load();
      if (!mountedRef.current || requestId !== runRequestRef.current) return;
      if (tab === 'buscar' && query.trim().length >= 2) {
        const searchId = ++searchRequestRef.current;
        const response = await api.searchPlayers(query.trim());
        if (
          mountedRef.current &&
          requestId === runRequestRef.current &&
          searchId === searchRequestRef.current
        ) {
          setResults(response.items);
        }
      }
    } catch (caught) {
      if (mountedRef.current && requestId === runRequestRef.current) {
        setError(errorLabel(caught));
      }
    } finally {
      if (mountedRef.current && requestId === runRequestRef.current) setBusy(null);
    }
  }

  async function search(): Promise<void> {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      searchRequestRef.current += 1;
      setResults([]);
      return;
    }
    const requestId = ++searchRequestRef.current;
    setBusy('search');
    setError(null);
    try {
      const response = await api.searchPlayers(trimmed);
      if (!mountedRef.current || requestId !== searchRequestRef.current) return;
      setResults(response.items);
      setTab('buscar');
    } catch (caught) {
      if (mountedRef.current && requestId === searchRequestRef.current) {
        setError(errorLabel(caught));
      }
    } finally {
      if (mountedRef.current && requestId === searchRequestRef.current) setBusy(null);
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
            data-testid={`social-tab-${value}`}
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
            <article
              key={characterId}
              className="person-card"
              data-testid={`friend-${characterId}`}
            >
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
                  data-testid={`chat-${characterId}`}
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
                <button
                  type="button"
                  className="ghost small danger"
                  data-testid={`block-${characterId}`}
                  disabled={busy !== null}
                  onClick={() =>
                    void run(`block-${characterId}`, async () => {
                      await api.setRelationship(characterId, 'blocked');
                    })
                  }
                >
                  Bloquear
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
            <article
              key={request.requestId}
              className="person-card"
              data-testid={`incoming-${request.requestId}`}
            >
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
                  data-testid={`accept-${request.requestId}`}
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
                  data-testid={`reject-${request.requestId}`}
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
              data-testid="social-search"
            />
            <button
              type="submit"
              className="primary"
              disabled={busy !== null}
              data-testid="social-search-submit"
            >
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
            <article
              key={result.characterId}
              className="person-card"
              data-testid={`search-result-${result.characterId}`}
            >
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
                  data-testid={`search-chat-${result.characterId}`}
                  onClick={() => onOpenChat(result.characterId)}
                >
                  Chatear
                </button>
              ) : result.relationship === 'blocked' ? (
                <button
                  type="button"
                  className="ghost small"
                  data-testid={`unblock-${result.characterId}`}
                  disabled={busy !== null}
                  onClick={() =>
                    void run(`unblock-${result.characterId}`, async () => {
                      await api.removeRelationship(result.characterId, 'blocked');
                    })
                  }
                >
                  Desbloquear
                </button>
              ) : result.requestPending ? (
                <span className="tag">pendiente</span>
              ) : (
                <button
                  type="button"
                  className="primary small"
                  data-testid={`add-${result.characterId}`}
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
