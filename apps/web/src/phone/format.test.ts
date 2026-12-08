import { describe, expect, it } from 'vitest';
import type { ChatMessageView } from '../api/types';
import { mergeMessages } from './chatMessages';
import { formatMinor, shortId } from './format';

function message(seq: number, body = `mensaje ${seq}`): ChatMessageView {
  return {
    messageId: `m-${seq}`,
    conversationId: 'c-1',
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

describe('mergeMessages', () => {
  it('ordena por secuencia y elimina duplicados del WebSocket', () => {
    const merged = mergeMessages([message(2), message(1)], [message(2), message(3)]);
    expect(merged.map((item) => item.seq)).toEqual([1, 2, 3]);
    expect(merged).toHaveLength(3);
  });

  it('conserva la versión más reciente de un mensaje repetido', () => {
    const merged = mergeMessages([message(1, 'original')], [message(1, 'editado')]);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.body).toBe('editado');
  });
});

describe('formatMinor', () => {
  it('convierte unidades menores a una cantidad legible', () => {
    expect(formatMinor(150)).toMatch(/1[.,]50/);
    expect(formatMinor(150)).toContain('CUP');
  });
});

describe('shortId', () => {
  it('recorta identificadores largos sin perder el prefijo', () => {
    expect(shortId('12345678-aaaa-bbbb-cccc-ddddeeeeffff')).toBe('12345678…');
    expect(shortId('corto')).toBe('corto');
  });
});
