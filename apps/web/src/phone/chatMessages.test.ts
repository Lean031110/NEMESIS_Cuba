import { describe, expect, it } from 'vitest';
import type { ChatMessageView } from '../api/types';
import { mergeMessages, subscribedMessages } from './chatMessages';

function message(seq: number): ChatMessageView {
  return {
    messageId: `m-${seq}`,
    conversationId: 'c-1',
    worldId: 'nemesis-cuba',
    senderId: 'p-1',
    senderKind: 'player',
    senderName: 'Vecina',
    adminId: null,
    seq,
    body: `mensaje ${seq}`,
    createdAt: '2026-01-01T00:00:00.000Z',
    editedAt: null,
    deletedAt: null,
  };
}

describe('subscribedMessages', () => {
  it('recupera el backlog de subscribed y descarta elementos inválidos', () => {
    const messages = subscribedMessages({
      type: 'subscribed',
      messages: [message(1), { seq: 2, body: 'sin tipo' }, null, 'texto', message(3)],
    });
    expect(messages.map((item) => item.seq)).toEqual([1, 2, 3]);
  });

  it('devuelve vacío si no hay backlog', () => {
    expect(subscribedMessages({ type: 'subscribed' })).toEqual([]);
    expect(subscribedMessages({ type: 'subscribed', messages: 'no-es-array' })).toEqual([]);
  });

  it('el backlog se fusiona sin duplicar secuencias ya cargadas por HTTP', () => {
    const merged = mergeMessages(
      [message(1), message(2)],
      subscribedMessages({
        messages: [message(2), message(3)],
      }),
    );
    expect(merged.map((item) => item.seq)).toEqual([1, 2, 3]);
  });
});
