import { useEffect, useRef } from 'react';
import type { ChatMessageView } from '../api/types';

export type ChatSocketStatus = 'connecting' | 'live' | 'reconnecting' | 'offline';

export interface UseChatSocketOptions {
  readonly worldId: string;
  readonly conversationId: string | null;
  readonly onMessage: (message: ChatMessageView) => void;
  readonly onStatus: (status: ChatSocketStatus) => void;
}

function socketUrl(worldId: string): string {
  const configured = import.meta.env['VITE_WS_URL'];
  if (typeof configured === 'string' && configured !== '') {
    return `${configured.replace(/\/$/, '')}/ws/chat?worldId=${encodeURIComponent(worldId)}`;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws/chat?worldId=${encodeURIComponent(worldId)}`;
}

export function useChatSocket({
  worldId,
  conversationId,
  onMessage,
  onStatus,
}: UseChatSocketOptions): void {
  const messageRef = useRef(onMessage);
  const statusRef = useRef(onStatus);
  messageRef.current = onMessage;
  statusRef.current = onStatus;

  useEffect(() => {
    if (conversationId === null) {
      statusRef.current('offline');
      return undefined;
    }
    let closed = false;
    let socket: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    const connect = (): void => {
      if (closed) return;
      statusRef.current(attempt === 0 ? 'connecting' : 'reconnecting');
      socket = new WebSocket(socketUrl(worldId));
      socket.onopen = () => {
        if (closed || socket === null) return;
        socket.send(JSON.stringify({ type: 'subscribe', conversationId, afterSeq: 0 }));
      };
      socket.onmessage = (event) => {
        if (typeof event.data !== 'string') return;
        let payload: unknown;
        try {
          payload = JSON.parse(event.data);
        } catch {
          return;
        }
        if (typeof payload !== 'object' || payload === null) return;
        const record = payload as Record<string, unknown>;
        if (record['type'] === 'subscribed') {
          attempt = 0;
          statusRef.current('live');
          return;
        }
        if (record['type'] === 'message') {
          const message = record['message'] as ChatMessageView | undefined;
          if (message !== undefined) messageRef.current(message);
        }
      };
      socket.onclose = (event) => {
        if (closed) return;
        if (event.code === 1008) {
          statusRef.current('offline');
          return;
        }
        statusRef.current('reconnecting');
        attempt += 1;
        const delay = Math.min(10_000, 500 * 2 ** Math.min(attempt, 4));
        retry = setTimeout(connect, delay);
      };
      socket.onerror = () => {
        socket?.close();
      };
    };

    connect();
    return () => {
      closed = true;
      if (retry !== null) clearTimeout(retry);
      socket?.close();
    };
  }, [worldId, conversationId]);
}
