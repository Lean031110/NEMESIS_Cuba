import { describe, expect, it } from 'vitest';
import type { ChatMessageView } from '../api/types';
import { mergeMessages, subscribedHasMore, subscribedMessages } from './chatMessages';

function message(conversationId: string, seq: number, body = `mensaje ${seq}`): ChatMessageView {
  return {
    messageId: `${conversationId}-m-${seq}`,
    conversationId,
    worldId: 'nemesis-cuba',
    senderId: 'p-1',
    senderKind: 'player',
    senderName: 'Vecina',
    adminId: null,
    seq,
    body,
    createdAt: '2026-01-01T00:00:00.000Z',
    editedAt: null,
    deletedAt: null,
  };
}

describe('subscribedMessages', () => {
  it('recupera el backlog de subscribed y descarta elementos inválidos', () => {
    const messages = subscribedMessages({
      type: 'subscribed',
      conversationId: 'c-1',
      messages: [
        message('c-1', 1),
        { seq: 2, body: 'sin identidad' },
        null,
        'texto',
        message('c-1', 3),
      ],
    });
    expect(messages.map((item) => item.seq)).toEqual([1, 3]);
  });

  it('filtra el backlog de otra conversación', () => {
    const messages = subscribedMessages(
      {
        type: 'subscribed',
        conversationId: 'c-1',
        messages: [message('c-1', 1), message('c-2', 1)],
      },
      'c-1',
    );
    expect(messages.map((item) => item.conversationId)).toEqual(['c-1']);
  });

  it('devuelve vacío si no hay backlog', () => {
    expect(subscribedMessages({ type: 'subscribed' })).toEqual([]);
    expect(subscribedMessages({ type: 'subscribed', messages: 'no-es-array' })).toEqual([]);
  });

  it('solo acepta hasMore booleano verdadero', () => {
    expect(subscribedHasMore({ type: 'subscribed', hasMore: true })).toBe(true);
    expect(subscribedHasMore({ type: 'subscribed', hasMore: 'true' })).toBe(false);
    expect(subscribedHasMore({ type: 'message', hasMore: true })).toBe(false);
  });
});

describe('mergeMessages', () => {
  it('no elimina mensajes de otra conversación con la misma secuencia', () => {
    const merged = mergeMessages(
      [message('a', 1), message('a', 2), message('a', 3)],
      [message('b', 1), message('b', 2), message('b', 3)],
    );
    expect(merged).toHaveLength(6);
    expect(merged.map((item) => `${item.conversationId}:${item.seq}`)).toEqual([
      'a:1',
      'a:2',
      'a:3',
      'b:1',
      'b:2',
      'b:3',
    ]);
  });

  it('deduplica por conversación y mensaje, no solo por secuencia', () => {
    const merged = mergeMessages(
      [message('a', 1, 'original'), message('b', 1, 'otra')],
      [message('a', 1, 'editado'), message('a', 2)],
    );
    expect(merged).toHaveLength(3);
    expect(merged.find((item) => item.conversationId === 'a' && item.seq === 1)?.body).toBe(
      'editado',
    );
    expect(merged.find((item) => item.conversationId === 'b' && item.seq === 1)?.body).toBe('otra');
  });

  it('una respuesta diferida de A no altera el hilo ni el borrador de B', async () => {
    const threads = {
      a: { messages: [message('a', 1)], draft: 'borrador A' },
      b: { messages: [message('b', 1)], draft: 'borrador B' },
    };
    let resolveSend: (value: ChatMessageView) => void = () => {};
    const sendResult = new Promise<ChatMessageView>((resolve) => {
      resolveSend = resolve;
    });
    const lateSend = sendResult.then((sent) => {
      threads.a = {
        ...threads.a,
        messages: mergeMessages(threads.a.messages, [sent]),
        draft: '',
      };
    });
    threads.b = {
      ...threads.b,
      messages: mergeMessages(threads.b.messages, [message('b', 2)]),
    };
    resolveSend(message('a', 2, 'respuesta tardía'));
    await lateSend;
    expect(threads.b.messages.map((item) => `${item.conversationId}:${item.seq}`)).toEqual([
      'b:1',
      'b:2',
    ]);
    expect(threads.b.draft).toBe('borrador B');
    expect(threads.a.messages.map((item) => item.body)).toContain('respuesta tardía');
  });

  it('una página anterior diferida de A no se inserta en B', async () => {
    const threads = {
      a: { messages: [message('a', 10)], draft: '' },
      b: { messages: [message('b', 1)], draft: '' },
    };
    let resolveOlder: (value: ChatMessageView[]) => void = () => {};
    const olderResult = new Promise<ChatMessageView[]>((resolve) => {
      resolveOlder = resolve;
    });
    const lateOlder = olderResult.then((page) => {
      threads.a = {
        ...threads.a,
        messages: mergeMessages(page, threads.a.messages),
      };
    });
    resolveOlder([message('a', 8), message('a', 9)]);
    await lateOlder;
    expect(threads.b.messages.map((item) => item.seq)).toEqual([1]);
    expect(threads.a.messages.map((item) => item.seq)).toEqual([8, 9, 10]);
  });

  it('fusiona un backlog que repite secuencias ya cargadas por HTTP', () => {
    const merged = mergeMessages(
      [message('a', 1), message('a', 2)],
      subscribedMessages({
        type: 'subscribed',
        conversationId: 'a',
        messages: [message('a', 2), message('a', 3)],
      }),
    );
    expect(merged.map((item) => item.seq)).toEqual([1, 2, 3]);
  });
});
