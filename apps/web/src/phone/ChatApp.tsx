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
  readonly onUnread: (count: number) => void;
  readonly onSessionRevoked: () => void;
}

interface ThreadState {
  readonly messages: ChatMessageView[];
  readonly hasMore: boolean;
  readonly draft: string;
  readonly busy: boolean;
  readonly error: string | null;
}

const EMPTY_THREAD: ThreadState = {
  messages: [],
  hasMore: false,
  draft: '',
  busy: false,
  error: null,
};

function conversationLabel(conversation: ChatConversationView): string {
  if (conversation.kind === 'country') return conversation.title ?? 'Avisos nacionales';
  if (conversation.kind === 'private') return conversation.title ?? 'Chat privado';
  return conversation.title ?? conversation.scopeId;
}

function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

export function ChatApp({
  api,
  session,
  targetId,
  onTargetConsumed,
  onUnread,
  onSessionRevoked,
}: ChatAppProps): JSX.Element {
  const [conversations, setConversations] = useState<ChatConversationView[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [threads, setThreads] = useState<Record<string, ThreadState>>({});
  const [listError, setListError] = useState<string | null>(null);
  const [status, setStatus] = useState<ChatSocketStatus>('offline');
  const activeRef = useRef<string | null>(null);
  activeRef.current = activeId;
  const conversationsRef = useRef<ChatConversationView[]>([]);
  conversationsRef.current = conversations;
  const threadsRef = useRef<Record<string, ThreadState>>({});
  threadsRef.current = threads;
  const statusRef = useRef<ChatSocketStatus>('offline');
  statusRef.current = status;
  const pendingSendsRef = useRef(new Map<string, { body: string; key: string }>());
  const loadRequestRef = useRef(0);
  const targetRequestRef = useRef(0);

  const active = useMemo(
    () => conversations.find((conversation) => conversation.conversationId === activeId) ?? null,
    [activeId, conversations],
  );
  const thread = activeId === null ? undefined : threads[activeId];
  const messages = thread?.messages ?? EMPTY_THREAD.messages;
  const hasMore = thread?.hasMore ?? false;
  const draft = thread?.draft ?? '';
  const busy = thread?.busy ?? false;
  const error = thread?.error ?? listError;

  const updateThread = useCallback(
    (conversationId: string, update: (current: ThreadState) => ThreadState): void => {
      setThreads((current) => {
        const previous = current[conversationId] ?? EMPTY_THREAD;
        const next = update(previous);
        if (next === previous) return current;
        return { ...current, [conversationId]: next };
      });
    },
    [],
  );

  const markRead = useCallback(
    async (conversationId: string, seq: number): Promise<void> => {
      try {
        await api.markRead(conversationId, seq);
      } catch (caught) {
        if (isUnauthorized(caught)) onSessionRevoked();
      }
    },
    [api, onSessionRevoked],
  );

  const loadConversations = useCallback(async (): Promise<ChatConversationView[]> => {
    try {
      const response = await api.conversations();
      setConversations(response.items);
      onUnread(response.items.reduce((total, item) => total + item.unreadCount, 0));
      setListError(null);
      return response.items;
    } catch (caught) {
      if (isUnauthorized(caught)) onSessionRevoked();
      else setListError(errorLabel(caught));
      throw caught;
    }
  }, [api, onUnread, onSessionRevoked]);

  const loadActive = useCallback(
    async (conversation: ChatConversationView): Promise<void> => {
      const conversationId = conversation.conversationId;
      const requestId = ++loadRequestRef.current;
      updateThread(conversationId, (current) => ({ ...current, error: null }));
      try {
        const page = await api.messages(conversationId, {
          beforeSeq: conversation.lastSeq + 1,
          limit: 50,
        });
        if (requestId !== loadRequestRef.current || activeRef.current !== conversationId) {
          return;
        }
        const relevant = page.items.filter((message) => message.conversationId === conversationId);
        updateThread(conversationId, (current) => ({
          ...current,
          messages: mergeMessages(current.messages, relevant),
          hasMore: page.hasMore,
          error: null,
        }));
        const last = relevant.at(-1)?.seq ?? conversation.lastSeq;
        if (last > conversation.lastReadSeq) {
          await markRead(conversationId, last);
          if (requestId !== loadRequestRef.current || activeRef.current !== conversationId) {
            return;
          }
          setConversations((current) =>
            current.map((item) =>
              item.conversationId === conversationId
                ? { ...item, lastReadSeq: last, unreadCount: 0 }
                : item,
            ),
          );
          await loadConversations();
        }
      } catch (caught) {
        if (requestId === loadRequestRef.current) {
          updateThread(conversationId, (current) => ({
            ...current,
            error: errorLabel(caught),
          }));
        }
        if (isUnauthorized(caught)) onSessionRevoked();
      }
    },
    [api, loadConversations, markRead, onSessionRevoked, updateThread],
  );

  useEffect(() => {
    void loadConversations().catch(() => undefined);
  }, [loadConversations]);

  useEffect(() => {
    if (targetId === null) return;
    const requestId = ++targetRequestRef.current;
    let cancelled = false;
    void api
      .openPrivateChat(targetId)
      .then(async (conversation) => {
        if (cancelled || requestId !== targetRequestRef.current) return;
        await loadConversations();
        if (cancelled || requestId !== targetRequestRef.current) return;
        setActiveId(conversation.conversationId);
        onTargetConsumed();
      })
      .catch((caught) => {
        if (cancelled || requestId !== targetRequestRef.current) return;
        if (isUnauthorized(caught)) onSessionRevoked();
        else setListError(errorLabel(caught));
      });
    return () => {
      cancelled = true;
      targetRequestRef.current += 1;
    };
  }, [api, loadConversations, onSessionRevoked, onTargetConsumed, targetId]);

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
    void loadActive(conversation);
  }, [activeId, loadActive]);

  useEffect(() => {
    if (activeId === null) return undefined;
    let cancelled = false;
    const sync = async (): Promise<void> => {
      if (document.visibilityState !== 'visible') return;
      const conversationId = activeId;
      const conversation = conversationsRef.current.find(
        (item) => item.conversationId === conversationId,
      );
      if (conversation === undefined) return;
      const cached = threadsRef.current[conversationId]?.messages ?? [];
      let cursor =
        cached.filter((message) => message.conversationId === conversationId).at(-1)?.seq ?? 0;
      let fetched = false;
      try {
        for (let pageNumber = 0; pageNumber < 20; pageNumber += 1) {
          const page = await api.messages(conversationId, { afterSeq: cursor, limit: 100 });
          if (cancelled || activeRef.current !== conversationId) return;
          const relevant = page.items.filter(
            (message) => message.conversationId === conversationId,
          );
          if (relevant.length === 0) break;
          updateThread(conversationId, (current) => ({
            ...current,
            messages: mergeMessages(current.messages, relevant),
          }));
          const next = Math.max(cursor, ...relevant.map((message) => message.seq));
          if (next <= cursor) break;
          cursor = next;
          fetched = true;
          if (!page.hasMore) break;
        }
        if (!fetched || cancelled || activeRef.current !== conversationId) return;
        if (cursor > conversation.lastReadSeq) {
          await markRead(conversationId, cursor);
        }
        if (cancelled || activeRef.current !== conversationId) return;
        await loadConversations();
      } catch (caught) {
        if (isUnauthorized(caught)) onSessionRevoked();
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
  }, [activeId, api, loadConversations, markRead, onSessionRevoked, updateThread]);

  const applyIncoming = useCallback(
    (incoming: readonly ChatMessageView[]): void => {
      const byConversation = new Map<string, ChatMessageView[]>();
      for (const message of incoming) {
        if (
          typeof message.conversationId !== 'string' ||
          message.conversationId.length === 0 ||
          !Number.isSafeInteger(message.seq)
        ) {
          continue;
        }
        const current = byConversation.get(message.conversationId) ?? [];
        current.push(message);
        byConversation.set(message.conversationId, current);
      }
      if (byConversation.size === 0) return;
      for (const [conversationId, batch] of byConversation) {
        updateThread(conversationId, (current) => ({
          ...current,
          messages: mergeMessages(current.messages, batch),
        }));
      }
      const currentId = activeRef.current;
      const currentBatch = currentId === null ? undefined : byConversation.get(currentId);
      if (currentId !== null && currentBatch !== undefined) {
        const last = Math.max(...currentBatch.map((message) => message.seq));
        void markRead(currentId, last);
      }
      void loadConversations().catch(() => undefined);
    },
    [loadConversations, markRead, updateThread],
  );
  const liveMessage = useCallback(
    (message: ChatMessageView): void => applyIncoming([message]),
    [applyIncoming],
  );
  const liveMessages = useCallback(
    (messages: readonly ChatMessageView[]): void => applyIncoming(messages),
    [applyIncoming],
  );
  const onBacklogError = useCallback(
    (code: string): void => {
      const currentId = activeRef.current;
      if (currentId !== null) {
        updateThread(currentId, (current) => ({
          ...current,
          error: `No se pudo completar el historial (${code}).`,
        }));
      }
    },
    [updateThread],
  );

  useChatSocket({
    worldId: session.character.worldId,
    conversationId: activeId,
    onMessage: liveMessage,
    onMessages: liveMessages,
    onStatus: setStatus,
    onBacklogError,
    onRevoked: onSessionRevoked,
    afterSeq: messages.at(-1)?.seq ?? 0,
  });

  async function send(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (active === null || draft.trim() === '' || busy) return;
    const conversationId = active.conversationId;
    const body = draft.trim();
    const pending = pendingSendsRef.current.get(conversationId);
    const key = pending?.body === body ? pending.key : newIdempotencyKey();
    pendingSendsRef.current.set(conversationId, { body, key });
    updateThread(conversationId, (current) => ({ ...current, busy: true, error: null }));
    try {
      const sent = await api.sendMessage(conversationId, body, key);
      pendingSendsRef.current.delete(conversationId);
      if (sent.conversationId !== conversationId) {
        throw new Error('El servidor devolvió un mensaje de otra conversación.');
      }
      updateThread(conversationId, (current) => ({
        ...current,
        messages: mergeMessages(current.messages, [sent]),
        draft: '',
      }));
      await loadConversations();
    } catch (caught) {
      if (!(caught instanceof ApiError) || caught.status !== 0) {
        pendingSendsRef.current.delete(conversationId);
      }
      updateThread(conversationId, (current) => ({
        ...current,
        error: errorLabel(caught),
      }));
      if (isUnauthorized(caught)) onSessionRevoked();
      if (caught instanceof ApiError && (caught.status === 403 || caught.status === 409)) {
        await loadConversations().catch(() => undefined);
      }
    } finally {
      updateThread(conversationId, (current) => ({ ...current, busy: false }));
    }
  }

  async function older(): Promise<void> {
    if (active === null || messages.length === 0 || busy) return;
    const conversationId = active.conversationId;
    const first = messages[0]!;
    updateThread(conversationId, (current) => ({ ...current, busy: true, error: null }));
    try {
      const page = await api.messages(conversationId, {
        beforeSeq: first.seq,
        limit: 50,
      });
      const relevant = page.items.filter((message) => message.conversationId === conversationId);
      updateThread(conversationId, (current) => ({
        ...current,
        messages: mergeMessages(relevant, current.messages),
        hasMore: page.hasMore,
      }));
    } catch (caught) {
      updateThread(conversationId, (current) => ({
        ...current,
        error: errorLabel(caught),
      }));
      if (isUnauthorized(caught)) onSessionRevoked();
    } finally {
      updateThread(conversationId, (current) => ({ ...current, busy: false }));
    }
  }

  const updateDraft = (value: string): void => {
    const currentId = activeRef.current;
    if (currentId === null) return;
    updateThread(currentId, (current) => ({ ...current, draft: value }));
  };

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
            {error !== null && <p className="inline-error">{error}</p>}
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
                onChange={(event) => updateDraft(event.target.value)}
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
