import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type JSX } from 'react';
import type { AuthSession } from '../auth/authApi';
import { errorLabel } from '../api/client';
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
  readonly onUnread: (count: number) => void;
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
  onUnread,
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
      setError(null);
      setMessages([]);
      const page = await api.messages(conversation.conversationId, {
        beforeSeq: conversation.lastSeq + 1,
        limit: 50,
      });
      setMessages(page.items);
      setHasMore(page.hasMore);
      const last = page.items.at(-1)?.seq ?? conversation.lastSeq;
      if (last > conversation.lastReadSeq) {
        await api.markRead(conversation.conversationId, last).catch(() => undefined);
        setConversations((current) =>
          current.map((item) =>
            item.conversationId === conversation.conversationId
              ? { ...item, lastReadSeq: last, unreadCount: 0 }
              : item,
          ),
        );
      }
    },
    [api],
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

  const liveMessage = useCallback(
    (message: ChatMessageView): void => {
      setMessages((current) => {
        if (message.conversationId !== activeRef.current) return current;
        return mergeMessages(current, [message]);
      });
      if (message.conversationId === activeRef.current) {
        void api.markRead(message.conversationId, message.seq).catch(() => undefined);
      }
      void loadConversations().catch(() => undefined);
    },
    [api, loadConversations],
  );

  useChatSocket({
    worldId: session.character.worldId,
    conversationId: activeId,
    onMessage: liveMessage,
    onStatus: setStatus,
  });

  async function send(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (active === null || draft.trim() === '' || busy) return;
    setBusy(true);
    setError(null);
    try {
      const sent = await api.sendMessage(active.conversationId, draft.trim());
      setMessages((current) => mergeMessages(current, [sent]));
      setDraft('');
      await loadConversations();
    } catch (caught) {
      setError(errorLabel(caught));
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
    <div className="chat-app">
      <aside className="chat-list">
        <div className="chat-list__head">
          <h2>Mensajes</h2>
          <span className={`socket-dot socket-dot--${status}`} title={status} />
        </div>
        {conversations.length === 0 && <p className="muted small">Aún no hay conversaciones.</p>}
        {conversations.map((conversation) => (
          <button
            key={conversation.conversationId}
            type="button"
            className={`conversation ${conversation.conversationId === activeId ? 'is-active' : ''}`}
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
                <h3>{conversationLabel(active)}</h3>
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
            <div className="chat-messages">
              {messages.map((message) => {
                const own =
                  message.senderKind === 'player' &&
                  message.senderId === session.character.characterId;
                return (
                  <article
                    key={message.messageId}
                    className={`bubble ${own ? 'bubble--own' : ''} ${message.senderKind === 'admin' ? 'bubble--admin' : ''}`}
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
              />
              <button
                type="submit"
                className="primary"
                disabled={active.status === 'read_only' || busy || draft.trim() === ''}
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
