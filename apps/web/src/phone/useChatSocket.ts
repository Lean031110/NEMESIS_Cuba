import { useEffect, useRef } from 'react';
import type { ChatMessageView } from '../api/types';
import { subscribedHasMore, subscribedMessages } from './chatMessages';

export type ChatSocketStatus = 'connecting' | 'live' | 'reconnecting' | 'offline';

export interface UseChatSocketOptions {
  readonly worldId: string;
  readonly conversationId: string | null;
  readonly onMessage: (message: ChatMessageView) => void;
  /** Lote del backlog que llega dentro de `subscribed`, para no perder mensajes. */
  readonly onMessages?: (messages: readonly ChatMessageView[]) => void;
  readonly onStatus: (status: ChatSocketStatus) => void;
  /** El servidor indicó más backlog del que se puede recuperar con seguridad. */
  readonly onBacklogError?: (code: string) => void;
  /** Error terminal: no se reintenta para no generar bucles infinitos. */
  readonly onFatalError?: (code: string) => void;
  /** Sesión revocada por el servidor (cierre 1008): exige autenticarse de nuevo. */
  readonly onRevoked?: () => void;
  /** Última secuencia conocida para reanudar sin reenviar todo el historial. */
  readonly afterSeq?: number;
  /** Cambiar este valor reinicia el socket con el `afterSeq` más reciente. */
  readonly backlogEpoch?: number;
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
  onMessages,
  onStatus,
  onBacklogError,
  onFatalError,
  onRevoked,
  afterSeq = 0,
  backlogEpoch = 0,
}: UseChatSocketOptions): void {
  const messageRef = useRef(onMessage);
  const messagesRef = useRef(onMessages);
  const statusRef = useRef(onStatus);
  const backlogErrorRef = useRef(onBacklogError);
  const fatalRef = useRef(onFatalError);
  const revokedRef = useRef(onRevoked);
  const initialSeqRef = useRef(afterSeq);
  messageRef.current = onMessage;
  messagesRef.current = onMessages;
  statusRef.current = onStatus;
  backlogErrorRef.current = onBacklogError;
  fatalRef.current = onFatalError;
  revokedRef.current = onRevoked;
  initialSeqRef.current = afterSeq;

  useEffect(() => {
    if (conversationId === null) {
      statusRef.current('offline');
      return undefined;
    }
    let closed = false;
    let socket: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;
    let lastSeq = initialSeqRef.current;
    let backlogCursor = lastSeq;
    let backlogPages = 0;
    // El WebSocket no debe reproducir miles de mensajes en un bucle. El
    // historial largo se recupera por HTTP (`beforeSeq`); aquí solo se
    // sincroniza una ventana acotada y se informa si quedó incompleta.
    const maxBacklogPages = 20;
    const maxReconnectAttempts = 8;

    const connect = (): void => {
      if (closed) return;
      statusRef.current(attempt === 0 ? 'connecting' : 'reconnecting');
      const ws = new WebSocket(socketUrl(worldId));
      socket = ws;
      let catchingUp = true;
      backlogPages = 0;
      backlogCursor = lastSeq;
      ws.onopen = () => {
        if (closed || socket !== ws) return;
        ws.send(JSON.stringify({ type: 'subscribe', conversationId, afterSeq: lastSeq }));
      };
      ws.onmessage = (event) => {
        if (closed || socket !== ws) return;
        const fail = (code: string): void => {
          if (closed) return;
          statusRef.current('offline');
          fatalRef.current?.(code);
          closed = true;
          ws.close(1000, 'protocol_error');
        };
        if (typeof event.data !== 'string') {
          fail('invalid_frame');
          return;
        }
        let payload: unknown;
        try {
          payload = JSON.parse(event.data);
        } catch {
          fail('invalid_frame');
          return;
        }
        if (typeof payload !== 'object' || payload === null) {
          fail('invalid_frame');
          return;
        }
        const record = payload as Record<string, unknown>;
        if (record['type'] === 'subscribed') {
          if (record['conversationId'] !== conversationId) return;
          const messages = subscribedMessages(record, conversationId);
          const pageMax = messages.reduce(
            (max, message) => Math.max(max, message.seq),
            backlogCursor,
          );
          if (messages.length > 0) {
            lastSeq = Math.max(lastSeq, pageMax);
            if (messagesRef.current !== undefined) {
              messagesRef.current(messages);
            } else {
              for (const message of messages) messageRef.current(message);
            }
          }
          if (pageMax > backlogCursor || !subscribedHasMore(record)) attempt = 0;
          statusRef.current('live');
          if (!subscribedHasMore(record)) {
            catchingUp = false;
            backlogPages = 0;
            backlogCursor = pageMax;
            return;
          }
          if (pageMax <= backlogCursor) {
            statusRef.current('reconnecting');
            backlogErrorRef.current?.('backlog_not_advanced');
            ws.close(4001, 'backlog_recovery');
            return;
          }
          backlogPages += 1;
          backlogCursor = pageMax;
          if (backlogPages >= maxBacklogPages) {
            statusRef.current('reconnecting');
            backlogErrorRef.current?.('backlog_page_limit');
            ws.close(4001, 'backlog_recovery');
            return;
          }
          catchingUp = true;
          ws.send(JSON.stringify({ type: 'subscribe', conversationId, afterSeq: backlogCursor }));
          return;
        }
        if (record['type'] === 'error') {
          const code = typeof record['error'] === 'string' ? record['error'] : 'server_error';
          const terminalCodes = new Set([
            'invalid_json',
            'unsupported',
            'invalid_conversation',
            'too_many_subscriptions',
            'friendship_required',
            'chat_blocked',
            'conversation_not_found',
            'conversation_disabled',
            'forbidden',
            'unauthenticated',
          ]);
          const terminal = record['terminal'] === true || terminalCodes.has(code);
          if (terminal) {
            statusRef.current('offline');
            fatalRef.current?.(code);
            closed = true;
            ws.close(4000, 'protocol_error');
          } else {
            statusRef.current('reconnecting');
            ws.close(4001, 'chat_error');
          }
          return;
        }
        if (record['type'] === 'message') {
          if (catchingUp) return; // committed frames are recovered by the pending page
          const candidate = record['message'];
          if (typeof candidate !== 'object' || candidate === null) {
            fail('invalid_frame');
            return;
          }
          const message = candidate as ChatMessageView;
          if (message.conversationId === conversationId && Number.isSafeInteger(message.seq)) {
            lastSeq = Math.max(lastSeq, message.seq);
            messageRef.current(message);
          }
        }
      };
      ws.onclose = (event) => {
        if (closed || socket !== ws) return;
        if (event.code === 1008) {
          statusRef.current('offline');
          if (
            event.reason === 'session_revoked' ||
            event.reason === 'unauthenticated' ||
            event.reason === 'forbidden'
          ) {
            revokedRef.current?.();
          } else {
            fatalRef.current?.(event.reason || 'connection_closed');
          }
          return;
        }
        statusRef.current('reconnecting');
        attempt += 1;
        if (attempt > maxReconnectAttempts) {
          statusRef.current('offline');
          fatalRef.current?.('reconnect_exhausted');
          closed = true;
          return;
        }
        const delay =
          Math.min(30_000, 500 * 2 ** Math.min(attempt, 5)) + Math.floor(Math.random() * 250);
        retry = setTimeout(connect, delay);
      };
      ws.onerror = () => {
        ws.close();
      };
    };

    connect();
    return () => {
      closed = true;
      if (retry !== null) clearTimeout(retry);
      socket?.close();
    };
  }, [worldId, conversationId, backlogEpoch]);
}
