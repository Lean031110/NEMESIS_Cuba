// @vitest-environment jsdom
import { renderHook, act } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useChatSocket } from './useChatSocket';

it('reanuda desde la última página confirmada si el historial HTTP no se recupera', () => {
  vi.useFakeTimers();
  const sockets: Socket[] = [];
  class Socket {
    onmessage?: (event: { data: string }) => void;
    onclose?: (event: { code: number }) => void;
    onopen?: () => void;
    send = vi.fn();
    close = (code = 1000) => this.onclose?.({ code });
    constructor() {
      sockets.push(this);
    }
    frame(record: object) {
      this.onmessage?.({ data: JSON.stringify(record) });
    }
  }
  vi.stubGlobal('WebSocket', Socket);
  const onMessage = vi.fn(),
    onStatus = vi.fn(),
    onBacklogError = vi.fn();
  const { unmount } = renderHook(() =>
    useChatSocket({
      worldId: 'w',
      conversationId: 'chat',
      afterSeq: 8,
      onMessage,
      onStatus,
      onBacklogError,
    }),
  );
  try {
    const first = sockets[0]!;
    act(() => {
      first.onopen?.();
      first.frame({ type: 'subscribed', conversationId: 'chat', messages: [], hasMore: true });
      first.frame({ type: 'message', message: { conversationId: 'chat', seq: 42 } });
    });
    expect(onBacklogError).toHaveBeenCalledWith('backlog_not_advanced');
    expect(onStatus).toHaveBeenLastCalledWith('reconnecting');
    expect(onMessage).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    const next = sockets[1]!;
    next.onopen?.();
    expect(JSON.parse(next.send.mock.calls[0]![0])).toMatchObject({
      afterSeq: 8,
      conversationId: 'chat',
    });
    next.frame({ type: 'subscribed', conversationId: 'chat', messages: [], hasMore: false });
    next.frame({ type: 'message', message: { conversationId: 'chat', seq: 9 } });
    expect(onMessage).toHaveBeenCalledWith({ conversationId: 'chat', seq: 9 });
  } finally {
    unmount();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
