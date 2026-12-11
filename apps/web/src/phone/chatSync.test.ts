import { describe, expect, it } from 'vitest';
import type { ChatConversationView, ChatMessageView } from '../api/types';
import {
  applyIncomingToConversations,
  applyReadToConversations,
  classifySocketError,
  replaceConversation,
  totalUnread,
} from './chatSync';

const SELF = 'self';
const OTHER = 'other';

function conversation(
  conversationId: string,
  overrides: Partial<ChatConversationView> = {},
): ChatConversationView {
  return {
    conversationId,
    worldId: 'cuba',
    kind: 'private',
    scopeId: 'scope',
    title: conversationId,
    status: 'active',
    createdAt: '2026-12-08T00:00:00.000Z',
    updatedAt: '2026-12-08T00:00:00.000Z',
    lastSeq: 3,
    lastReadSeq: 2,
    unreadCount: 1,
    mutedUntil: null,
    role: 'member',
    ...overrides,
  };
}

function message(conversationId: string, seq: number, senderId = OTHER): ChatMessageView {
  return {
    messageId: `${conversationId}-${seq}`,
    conversationId,
    worldId: 'cuba',
    senderId,
    senderKind: 'player',
    senderName: senderId,
    adminId: null,
    seq,
    body: `m${seq}`,
    createdAt: '2026-12-08T00:00:00.000Z',
    editedAt: null,
    deletedAt: null,
  };
}

describe('chatSync', () => {
  it('incrementa no leídos solo por secuencias nuevas y ajenas', () => {
    const batches = new Map([['a', [message('a', 4), message('a', 4), message('a', 5, SELF)]]]);
    const [result] = applyIncomingToConversations([conversation('a')], batches, null, SELF);
    expect(result?.lastSeq).toBe(5);
    expect(result?.unreadCount).toBe(2);
  });

  it('no incrementa una conversación activa y deja el contador en cero', () => {
    const batches = new Map([['a', [message('a', 4), message('a', 5)]]]);
    const [result] = applyIncomingToConversations([conversation('a')], batches, 'a', SELF);
    expect(result?.lastSeq).toBe(5);
    expect(result?.unreadCount).toBe(0);
  });

  it('ignora un lote duplicado ya conocido', () => {
    const batches = new Map([['a', [message('a', 3)]]]);
    const [result] = applyIncomingToConversations([conversation('a')], batches, null, SELF);
    expect(result?.unreadCount).toBe(1);
    expect(result?.lastSeq).toBe(3);
  });

  it('aplica lectura de forma monótona', () => {
    const result = applyReadToConversations([conversation('a')], 'a', 99);
    expect(result[0]?.lastReadSeq).toBe(99);
    expect(result[0]?.unreadCount).toBe(0);
    expect(applyReadToConversations(result, 'a', 4)[0]?.lastReadSeq).toBe(99);
  });

  it('reemplaza una conversación existente o la añade', () => {
    const updated = conversation('a', { lastSeq: 10, unreadCount: 0 });
    expect(replaceConversation([conversation('a')], updated)[0]?.lastSeq).toBe(10);
    expect(replaceConversation([], updated)).toHaveLength(1);
  });

  it('calcula el total de no leídos', () => {
    expect(totalUnread([conversation('a'), conversation('b', { unreadCount: 4 })])).toBe(5);
  });

  it('clasifica errores de autenticación, transitorios y terminales', () => {
    expect(classifySocketError('session_revoked')).toBe('revoke');
    expect(classifySocketError('unauthenticated')).toBe('revoke');
    expect(classifySocketError('internal')).toBe('retry');
    expect(classifySocketError('rate_limited')).toBe('retry');
    expect(classifySocketError('conversation_forbidden')).toBe('fatal');
    expect(classifySocketError('desconocido')).toBe('fatal');
  });
});
