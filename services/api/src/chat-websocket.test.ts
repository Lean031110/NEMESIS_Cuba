import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { buildApp } from './app.js';
import { ChatHub, type ChatService } from './chat.js';
import { createStaticTokenPrincipalResolver } from './identity.js';

const CONVERSATION_ID = '00000000-0000-4000-8000-000000000010';
const WORLD = 'cuba';
const A = '00000000-0000-4000-8000-000000000001';
const B = '00000000-0000-4000-8000-000000000002';

function conversation() {
  return {
    conversationId: CONVERSATION_ID,
    worldId: WORLD,
    kind: 'private' as const,
    scopeId: [A, B].sort().join(':'),
    title: null,
    status: 'active' as const,
    createdAt: '2026-12-08T00:00:00.000Z',
    updatedAt: '2026-12-08T00:00:00.000Z',
    lastSeq: 0,
    lastReadSeq: 0,
    unreadCount: 0,
    mutedUntil: null,
    role: 'member' as const,
  };
}

describe('services/api — carrera bloqueo/suscripción WebSocket', () => {
  it.each(['initial-block', 'renew-block', 'retry-pending'])(
    'el bloqueo sigue viendo la suscripción mientras se autoriza (renovación: %s)',
    async (scenario) => {
      const renewal = scenario === 'renew-block';
      let releaseSecond: () => void = () => {};
      const secondGate = new Promise<void>((resolve) => {
        releaseSecond = resolve;
      });
      let calls = 0;
      const service = {
        getChatConversation: vi.fn(async () => {
          calls += 1;
          if (calls === (renewal ? 3 : 2)) await secondGate;
          return conversation();
        }),
        listChatMessagePage: vi.fn(async () => ({ items: [], hasMore: false })),
      } as unknown as ChatService;
      const hub = new ChatHub();
      const app = buildApp({
        pool: {} as Pool,
        nodeEnv: 'test',
        logger: false,
        expectedMigrations: [],
        chat: {
          service,
          principals: createStaticTokenPrincipalResolver({
            'token-a': { playerId: A, worldIds: [WORLD] },
          }),
          policy: {
            maxMessageLength: 1000,
            rateLimitPerMinute: 100,
            playerRateLimitPerMinute: 200,
            allowLinks: true,
            newAccountMinAgeMs: 0,
            allowPublicWrite: false,
          },
          enabled: true,
          privateEnabled: true,
          includeTestOnly: false,
          allowedOrigins: ['http://localhost'],
          hub,
        },
      });
      await app.ready();
      const received: string[] = [];
      const socket = await app.injectWS(
        `/ws/chat?worldId=${WORLD}`,
        { headers: { authorization: 'Bearer token-a', origin: 'http://localhost' } },
        {
          onInit: (ws) => {
            ws.on('message', (raw: unknown) => received.push(String(raw)));
          },
        },
      );
      const closed = new Promise<number>((resolve) => socket.on('close', resolve));
      socket.send(JSON.stringify({ type: 'subscribe', conversationId: CONVERSATION_ID }));
      if (renewal) {
        await vi.waitFor(() =>
          expect(received.some((raw) => JSON.parse(raw).type === 'subscribed')).toBe(true),
        );
        received.length = 0;
        socket.send(JSON.stringify({ type: 'subscribe', conversationId: CONVERSATION_ID }));
      }
      const expected = renewal ? 3 : 2;
      for (let attempt = 0; attempt < 100 && calls < expected; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      expect(calls).toBe(expected);
      if (scenario === 'retry-pending') {
        // The first acknowledgement is still pending. Equal cursor retries
        // must not replace the conversation that's already synchronizing.
        socket.send(JSON.stringify({ type: 'subscribe', conversationId: CONVERSATION_ID }));
        socket.send(JSON.stringify({ type: 'ping' }));
        await vi.waitFor(() =>
          expect(received.some((raw) => JSON.parse(raw).type === 'pong')).toBe(true),
        );
        releaseSecond();
        await vi.waitFor(() =>
          expect(received.filter((raw) => JSON.parse(raw).type === 'subscribed')).toHaveLength(1),
        );
        expect(calls).toBe(2);
        expect(hub.connectionCount(CONVERSATION_ID)).toBe(1);
        socket.close();
        await closed;
        await app.close();
        return;
      }
      if (renewal) {
        hub.publish(CONVERSATION_ID, {
          type: 'message',
          message: { seq: 200, conversationId: CONVERSATION_ID },
        });
        socket.send(JSON.stringify({ type: 'ping' }));
        await vi.waitFor(() =>
          expect(received.some((raw) => JSON.parse(raw).type === 'pong')).toBe(true),
        );
        expect(received.some((raw) => JSON.parse(raw).type === 'message')).toBe(false);
      }
      expect(hub.closePair(WORLD, A, B, 'chat_blocked')).toBe(1);
      expect(await closed).toBe(1008);
      releaseSecond();
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(received.some((raw) => raw.includes('"type":"subscribed"'))).toBe(false);
      await app.close();
    },
  );
});
