import { describe, expect, it } from 'vitest';
import { ChatHub } from './chat.js';

function subscriber(conversationId: string, received: unknown[]) {
  return {
    characterId: 'character-1',
    worldId: 'world-1',
    conversationId,
    send(data: string) {
      received.push(JSON.parse(data) as unknown);
    },
    close() {},
  };
}

describe('services/api — hub de chat', () => {
  it('publica solo a los suscriptores de la conversación', () => {
    const hub = new ChatHub();
    const one: unknown[] = [];
    const two: unknown[] = [];
    const a = subscriber('conversation-a', one);
    const b = subscriber('conversation-b', two);
    hub.subscribe(a);
    hub.subscribe(b);

    hub.publish('conversation-a', { type: 'message', body: 'hola' });

    expect(one).toEqual([{ type: 'message', body: 'hola' }]);
    expect(two).toEqual([]);
    expect(hub.connectionCount('conversation-a')).toBe(1);
  });

  it('desuscribe y elimina suscriptores que fallan al enviar', () => {
    const hub = new ChatHub();
    const received: unknown[] = [];
    const healthy = subscriber('conversation-a', received);
    const broken = {
      ...subscriber('conversation-a', []),
      send() {
        throw new Error('socket closed');
      },
    };
    hub.subscribe(healthy);
    hub.subscribe(broken);
    expect(hub.connectionCount('conversation-a')).toBe(2);

    hub.publish('conversation-a', { type: 'message' });

    expect(hub.connectionCount('conversation-a')).toBe(1);
    expect(received).toHaveLength(1);
    hub.unsubscribe(healthy);
    expect(hub.connectionCount('conversation-a')).toBe(0);
  });

  it('cierra únicamente los sockets privados de la pareja bloqueada', () => {
    const hub = new ChatHub();
    const closed: Array<{ code: number | undefined; reason: string | undefined }> = [];
    const received: unknown[] = [];
    const pairA = {
      ...subscriber('conversation-a', received),
      characterId: 'a',
      scopeId: 'a:b',
      close(code?: number, reason?: string) {
        closed.push({ code, reason });
      },
    };
    const pairB = {
      ...subscriber('conversation-a', received),
      characterId: 'b',
      scopeId: 'a:b',
      close(code?: number, reason?: string) {
        closed.push({ code, reason });
      },
    };
    const other = {
      ...subscriber('conversation-b', received),
      characterId: 'a',
      scopeId: 'a:c',
      close(code?: number, reason?: string) {
        closed.push({ code, reason });
      },
    };
    hub.subscribe(pairA);
    hub.subscribe(pairB);
    hub.subscribe(other);
    expect(hub.closePair('world-1', 'a', 'b', 'chat_blocked')).toBe(2);
    expect(closed).toEqual([
      { code: 1008, reason: 'chat_blocked' },
      { code: 1008, reason: 'chat_blocked' },
    ]);
    hub.publish('conversation-a', { type: 'message', body: 'no debe llegar' });
    expect(received).toEqual([]);
    expect(hub.connectionCount('conversation-b')).toBe(1);
  });

  it('publicar en una conversación sin suscriptores es una operación nula', () => {
    const hub = new ChatHub();
    expect(() => hub.publish('missing', { type: 'message' })).not.toThrow();
    expect(hub.connectionCount('missing')).toBe(0);
  });
});
