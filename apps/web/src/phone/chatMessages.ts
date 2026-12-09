import type { ChatMessageView } from '../api/types';

function isMessage(value: unknown): value is ChatMessageView {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item['messageId'] === 'string' &&
    item['messageId'].length > 0 &&
    typeof item['conversationId'] === 'string' &&
    item['conversationId'].length > 0 &&
    Number.isSafeInteger(item['seq']) &&
    (item['seq'] as number) >= 0
  );
}

function messageKey(message: ChatMessageView): string {
  // `seq` es único dentro de la conversación; `messageId` no sustituye al
  // cursor porque un duplicado HTTP/WS debe actualizar la misma entrada.
  return `${message.conversationId}\u0000${message.seq}`;
}

/**
 * Fusiona mensajes de una o varias conversaciones. La secuencia es local a
 * cada conversación, por eso la clave incluye `conversationId`.
 */
export function mergeMessages(
  current: readonly ChatMessageView[],
  incoming: readonly ChatMessageView[],
): ChatMessageView[] {
  const byKey = new Map<string, ChatMessageView>();
  for (const message of current) byKey.set(messageKey(message), message);
  for (const message of incoming) byKey.set(messageKey(message), message);
  return [...byKey.values()].sort(
    (a, b) => a.conversationId.localeCompare(b.conversationId) || a.seq - b.seq,
  );
}

/** Extrae el backlog validado del frame `subscribed`; el resto se ignora. */
export function subscribedMessages(
  record: Record<string, unknown>,
  conversationId?: string,
): ChatMessageView[] {
  if (record['type'] !== undefined && record['type'] !== 'subscribed') return [];
  if (conversationId !== undefined && record['conversationId'] !== conversationId) return [];
  const backlog = record['messages'];
  if (!Array.isArray(backlog)) return [];
  return backlog.filter(
    (item): item is ChatMessageView =>
      isMessage(item) && (conversationId === undefined || item.conversationId === conversationId),
  );
}

/** `hasMore` solo se acepta como booleano explícito. */
export function subscribedHasMore(record: Record<string, unknown>): boolean {
  return record['type'] === 'subscribed' && record['hasMore'] === true;
}
