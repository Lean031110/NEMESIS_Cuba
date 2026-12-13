import type { ChatConversationView, ChatMessageView } from '../api/types';

export type SocketErrorAction = 'revoke' | 'fatal' | 'retry';

const REVOKE_CODES = new Set(['unauthenticated', 'session_revoked', 'forbidden']);
const RETRY_CODES = new Set(['internal', 'timeout', 'unavailable', 'rate_limited']);
const FATAL_CODES = new Set([
  'invalid_json',
  'unsupported',
  'invalid_conversation',
  'too_many_subscriptions',
  'chat_disabled',
  'conversation_forbidden',
  'conversation_not_found',
  'conversation_disabled',
  'chat_blocked',
  'friendship_required',
  'invalid',
]);

export function classifySocketError(code: string): SocketErrorAction {
  if (REVOKE_CODES.has(code)) return 'revoke';
  if (RETRY_CODES.has(code)) return 'retry';
  if (FATAL_CODES.has(code)) return 'fatal';
  return 'fatal';
}

/**
 * Aplica un lote recibido por WebSocket sin recargar todas las conversaciones.
 * Solo incrementa no leídos para secuencias nuevas; un duplicado no suma.
 */
export function applyIncomingToConversations(
  current: readonly ChatConversationView[],
  batches: ReadonlyMap<string, readonly ChatMessageView[]>,
  activeId: string | null,
  selfCharacterId: string,
): ChatConversationView[] {
  if (batches.size === 0) return [...current];
  let changed = false;
  const next = current.map((conversation) => {
    const batch = batches.get(conversation.conversationId);
    if (batch === undefined || batch.length === 0) return conversation;
    let lastSeq = conversation.lastSeq;
    let unread = conversation.unreadCount;
    const seen = new Set<number>();
    for (const message of batch) {
      if (message.seq <= conversation.lastSeq || seen.has(message.seq)) continue;
      seen.add(message.seq);
      lastSeq = Math.max(lastSeq, message.seq);
      if (
        conversation.conversationId !== activeId &&
        message.senderId !== selfCharacterId &&
        message.seq > conversation.lastReadSeq
      ) {
        unread += 1;
      }
    }
    if (lastSeq === conversation.lastSeq && unread === conversation.unreadCount)
      return conversation;
    changed = true;
    return {
      ...conversation,
      lastSeq,
      unreadCount: conversation.conversationId === activeId ? 0 : unread,
    };
  });
  return changed ? next : [...current];
}

export function applyReadToConversations(
  current: readonly ChatConversationView[],
  conversationId: string,
  readSeq: number,
): ChatConversationView[] {
  return current.map((conversation) =>
    conversation.conversationId === conversationId
      ? {
          ...conversation,
          lastReadSeq: Math.max(conversation.lastReadSeq, readSeq),
          unreadCount: 0,
        }
      : conversation,
  );
}

export function replaceConversation(
  current: readonly ChatConversationView[],
  updated: ChatConversationView,
): ChatConversationView[] {
  let found = false;
  const next = current.map((conversation) => {
    if (conversation.conversationId !== updated.conversationId) return conversation;
    found = true;
    return updated;
  });
  return found ? next : [...current, updated];
}

export function totalUnread(conversations: readonly ChatConversationView[]): number {
  return conversations.reduce((total, conversation) => total + conversation.unreadCount, 0);
}
