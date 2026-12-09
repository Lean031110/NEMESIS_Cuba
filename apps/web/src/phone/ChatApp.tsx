import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type JSX } from 'react';
import type { AuthSession } from '../auth/authApi';
import { ApiError, errorLabel, newIdempotencyKey } from '../api/client';
import type { PhoneApi } from '../api/phoneApi';
import type { ChatConversationView, ChatMessageView } from '../api/types';
import { mergeMessages } from './chatMessages';
import { relativeTime } from './format';
import { useChatSocket, type ChatSocketStatus } from './useChatSocket';

export interface ChatAppProps {
  readonly api: PhoneApi;
  readonly session: AuthSession;
  readonly targetId: string | null;
  readonly onTargetConsumed: () => void;
  readonly conversationTarget: {
    readonly conversationId: string;
    readonly messageId: string | null;
  } | null;
  readonly onConversationConsumed: () => void;
  readonly onUnread: (count: number) => void;
  readonly onSessionRevoked: () => void;
}

function conversationLabel(conversation: ChatConversationView): string {
  if (conversation.kind === 'country') return conversation.title ?? 'Avisos nacionales';
  if (conversation.kind === 'private') return conversation.title ?? 'Chat privado';
  return conversation.title ?? conversation.scopeId;
}

export function ChatApp({
  api,
  session,
  targetId,
  onTargetConsumed,
  conversationTarget,
  onConversationConsumed,
  onUnread,
  onSessionRevoked,
}: ChatAppProps): JSX.Element {
  const [conversations, setConversations] = useState<ChatConversationView[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageView[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<ChatSocketStatus>('offline');
  const activeRef = useRef<string | null>(null);
  activeRef.current = activeId;
  const conversationsRef = useRef<ChatConversationView[]>([]);
  conversationsRef.current = conversations;
  const messagesRef = useRef<ChatMessageView[]>([]);
  messagesRef.current = messages;
  const statusRef = useRef<ChatSocketStatus>('offline');
  statusRef.current = status;
  const pendingSendRef = useRef<{ body: string; key: string } | null>(null);
  const loadRequestRef = useRef(0);

  const loadConversations = useCallback(async (): Promise<ChatConversationView[]> => {
    const response = await api.conversations();
    setConversations(response.items);
    onUnread(response.items.reduce((total, item) => total + item.unreadCount, 0));
    return response.items;
  }, [api, onUnread]);

  const active = useMemo(
    () => conversations.find((conversation) => conversation.conversationId === activeId) ?? null,
    [activeId, conversations],
  );

  const loadActive = useCallback(
    async (conversation: ChatConversationView): Promise<void> => {
      const requestId = ++loadRequestRef.current;
      setError(null);
      setMessages([]);
      const page = await api.messages(conversation.conversationId, {
        beforeSeq: conversation.lastSeq + 1,
        limit: 50,
      });
      if (
        requestId !== loadRequestRef.current ||
        activeRef.current !== conversation.conversationId
      ) {
        return;
      }
      setMessages(page.items);
      setHasMore(page.hasMore);
      const last = page.items.at(-1)?.seq ?? conversation.lastSeq;
      if (last > conversation.lastReadSeq) {
        await api.markRead(conversation.conversationId, last).catch(() => undefined);
        if (
          requestId !== loadRequestRef.current ||
          activeRef.current !== conversation.conversationId
        ) {
          return;
        }
        setConversations((current) =>
          current.map((item) =>
            item.conversationId === conversation.conversationId
              ? { ...item, lastReadSeq: last, unreadCount: 0 }
              : item,
          ),
        );
        await loadConversations();
      }
    },
    [api, loadConversations],
  );

  useEffect(() => {
    void loadConversations().catch((caught) => setError(errorLabel(caught)));
  }, [loadConversations]);

  useEffect(() => {
    if (targetId === null) return;
    let active = true;
    void api
      .openPrivateChat(targetId)
      .then(async (conversation) => {
        if (!active) return;
        await loadConversations();
        setActiveId(conversation.conversationId);
        onTargetConsumed();
      })
      .catch((caught) => {
        if (active) setError(errorLabel(caught));
      });
    return () => {
      active = false;
    };
  }, [api, targetId, loadConversations, onTargetConsumed]);

  useEffect(() => {
    if (conversationTarget === null) return;
    let active = true;
    void loadConversations()
      .then((items) => {
        if (!active) return;
        if (!items.some((item) => item.conversationId === conversationTarget.conversationId)) {
          setError('La conversación de origen ya no está disponible para este personaje.');
          onConversationConsumed();
          return;
        }
        setActiveId(conversationTarget.conversationId);
        onConversationConsumed();
      })
      .catch((caught) => {
        if (active) setError(errorLabel(caught));
      });
    return () => {
      active = false;
    };
  }, [conversationTarget, loadConversations, onConversationConsumed]);

  useEffect(() => {
    const timer = setInterval(() => void loadConversations().catch(() => undefined), 10_000);
    return () => clearInterval(timer);
  }, [loadConversations]);

  useEffect(() => {
    if (
      activeId !== null &&
      conversations.length > 0 &&
      !conversations.some((item) => item.conversationId === activeId)
    ) {
      setActiveId(null);
      setMessages([]);
    }
  }, [activeId, conversations]);

  useEffect(() => {
    if (activeId === null && conversations.length > 0) {
      setActiveId(conversations[0]!.conversationId);
    }
  }, [activeId, conversations]);

  useEffect(() => {
    if (activeId === null) return;
    const conversation = conversationsRef.current.find((item) => item.conversationId === activeId);
    if (conversation === undefined) return;
    void loadActive(conversation).catch((caught) => setError(errorLabel(caught)));
  }, [activeId, loadActive]);

  useEffect(() => {
    if (activeId === null) return undefined;
    let cancelled = false;
    const sync = async (): Promise<void> => {
      if (document.visibilityState !== 'visible') return;
      const conversation = conversationsRef.current.find(
        (item) => item.conversationId === activeId,
      );
      if (conversation === undefined) return;
      const lastSeq = messagesRef.current.at(-1)?.seq ?? 0;
      try {
        const page = await api.messages(activeId, { afterSeq: lastSeq, limit: 50 });
        if (cancelled || page.items.length === 0) return;
        setMessages((current) => mergeMessages(current, page.items));
        const last = page.items.at(-1)?.seq ?? lastSeq;
        if (last > conversation.lastReadSeq) {
          await api.markRead(activeId, last).catch(() => undefined);
        }
        await loadConversations();
      } catch {
        // La próxima consulta o el WebSocket reconciliarán el historial.
      }
    };
    const timer = setInterval(() => {
      if (statusRef.current !== 'live') void sync();
    }, 4_000);
    const onVisibility = (): void => {
      if (document.visibilityState === 'visible') void sync();
    };
    const onOnline = (): void => void sync();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
    };
  }, [activeId, api, loadConversations]);

  const applyIncoming = useCallback(
    (incoming: readonly ChatMessageView[]): void => {
      const currentId = activeRef.current;
      const relevant = incoming.filter((message) => message.conversationId === currentId);
      if (relevant.length > 0) {
        setMessages((current) => mergeMessages(current, relevant));
        const last = Math.max(...relevant.map((message) => message.seq));
        void api.markRead(currentId!, last).catch(() => undefined);
      }
      void loadConversations().catch(() => undefined);
    },
    [api, loadConversations],
  );
  const liveMessage = useCallback(
    (message: ChatMessageView): void => applyIncoming([message]),
    [applyIncoming],
  );
  const liveMessages = useCallback(
    (messages: readonly ChatMessageView[]): void => applyIncoming(messages),
    [applyIncoming],
  );

  useChatSocket({
    worldId: session.character.worldId,
    conversationId: activeId,
    onMessage: liveMessage,
    onMessages: liveMessages,
    onStatus: setStatus,
    onRevoked: onSessionRevoked,
    afterSeq: messages.at(-1)?.seq ?? 0,
  });

  async function send(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (active === null || draft.trim() === '' || busy) return;
    const body = draft.trim();
    const key =
      pendingSendRef.current?.body === body ? pendingSendRef.current.key : newIdempotencyKey();
    pendingSendRef.current = { body, key };
    setBusy(true);
    setError(null);
    try {
      const sent = await api.sendMessage(active.conversationId, body, key);
      pendingSendRef.current = null;
      setMessages((current) => mergeMessages(current, [sent]));
      setDraft('');
      await loadConversations();
    } catch (caught) {
      if (!(caught instanceof ApiError) || caught.status !== 0) {
        pendingSendRef.current = null;
      }
      setError(errorLabel(caught));
      if (caught instanceof ApiError && (caught.status === 403 || caught.status === 409)) {
        await loadConversations().catch(() => undefined);
      }
    } finally {
      setBusy(false);
    }
  }

  async function older(): Promise<void> {
    if (active === null || messages.length === 0) return;
    setBusy(true);
    try {
      const page = await api.messages(active.conversationId, {
        beforeSeq: messages[0]!.seq,
        limit: 50,
      });
      setMessages((current) => mergeMessages(page.items, current));
      setHasMore(page.hasMore);
    } catch (caught) {
      setError(errorLabel(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="chat-app" data-testid="chat-app">
      <aside className="chat-list">
        <div className="chat-list__head">
          <h2>Mensajes</h2>
          <span
            className={`socket-dot socket-dot--${status}`}
            title={status}
            data-testid="chat-socket-status"
            data-status={status}
          />
        </div>
        {conversations.length === 0 && <p className="muted small">Aún no hay conversaciones.</p>}
        {conversations.map((conversation) => (
          <button
            key={conversation.conversationId}
            type="button"
            className={`conversation ${conversation.conversationId === activeId ? 'is-active' : ''}`}
            data-testid={`conversation-${conversation.conversationId}`}
            onClick={() => setActiveId(conversation.conversationId)}
          >
            <span className="conversation__icon">
              {conversation.kind === 'country' ? '📣' : conversation.kind === 'private' ? '✉' : '⌂'}
            </span>
            <span className="conversation__body">
              <strong>{conversationLabel(conversation)}</strong>
              <small>
                {conversation.status === 'read_only'
                  ? 'solo lectura'
                  : conversation.unreadCount > 0
                    ? `${conversation.unreadCount} sin leer`
                    : 'al día'}
              </small>
            </span>
            {conversation.unreadCount > 0 && (
              <span className="badge-count">{conversation.unreadCount}</span>
            )}
          </button>
        ))}
      </aside>

      <section className="chat-thread">
        {active === null ? (
          <div className="empty-state">
            <strong>Elige una conversación.</strong>
            <p>Abre un amigo desde Gente o entra al canal de avisos.</p>
          </div>
        ) : (
          <>
            <header className="chat-thread__head">
              <div>
                <h3 data-testid="chat-thread-title">{conversationLabel(active)}</h3>
                <small>
                  {active.status === 'read_only' ? 'canal de solo lectura' : 'privado con amistad'}
                </small>
              </div>
              {hasMore && (
                <button
                  type="button"
                  className="ghost small"
                  onClick={() => void older()}
                  disabled={busy}
                >
                  Cargar anteriores
                </button>
              )}
            </header>
            <div className="chat-messages" data-testid="chat-messages">
              {messages.map((message) => {
                const own =
                  message.senderKind === 'player' &&
                  message.senderId === session.character.characterId;
                return (
                  <article
                    key={message.messageId}
                    className={`bubble ${own ? 'bubble--own' : ''} ${message.senderKind === 'admin' ? 'bubble--admin' : ''}`}
                    data-testid={`message-${message.messageId}`}
                    data-seq={message.seq}
                    data-sender-kind={message.senderKind}
                  >
                    {!own && (
                      <small className="bubble__sender">
                        {message.senderKind === 'admin' ? 'Administración' : message.senderName}
                      </small>
                    )}
                    <p>{message.body}</p>
                    <time>{relativeTime(message.createdAt)}</time>
                  </article>
                );
              })}
              {messages.length === 0 && <p className="muted">Todavía no hay mensajes.</p>}
            </div>
            {error !== null && <p className="inline-error">{error}</p>}
            <form className="composer" onSubmit={(event) => void send(event)}>
              <input
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder={
                  active.status === 'read_only' ? 'Canal de solo lectura' : 'Escribe un mensaje'
                }
                disabled={active.status === 'read_only' || busy}
                maxLength={1000}
                aria-label="Mensaje"
                data-testid="chat-input"
              />
              <button
                type="submit"
                className="primary"
                disabled={active.status === 'read_only' || busy || draft.trim() === ''}
                data-testid="chat-send"
              >
                Enviar
              </button>
            </form>
          </>
        )}
      </section>
    </div>
  );
}
