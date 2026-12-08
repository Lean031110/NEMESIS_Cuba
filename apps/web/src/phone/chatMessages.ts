import type { ChatMessageView } from '../api/types';

export function mergeMessages(
  current: ChatMessageView[],
  incoming: ChatMessageView[],
): ChatMessageView[] {
  const bySeq = new Map<number, ChatMessageView>();
  for (const message of current) bySeq.set(message.seq, message);
  for (const message of incoming) bySeq.set(message.seq, message);
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq);
}

/** Extrae el backlog validado del frame `subscribed`; el resto se ignora. */
export function subscribedMessages(record: Record<string, unknown>): ChatMessageView[] {
  const backlog = record['messages'];
  if (!Array.isArray(backlog)) return [];
  return backlog.filter(
    (item): item is ChatMessageView =>
      typeof item === 'object' &&
      item !== null &&
      Number.isSafeInteger((item as Record<string, unknown>)['seq']),
  );
}
