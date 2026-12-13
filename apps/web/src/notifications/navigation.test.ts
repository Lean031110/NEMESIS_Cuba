import { describe, expect, it } from 'vitest';
import { parseNotificationAction } from './navigation';

describe('parseNotificationAction', () => {
  it('abre la pestaña social correcta', () => {
    expect(
      parseNotificationAction(
        '/phone/social?tab=requests&request=11111111-1111-4111-8111-111111111111',
      ),
    ).toEqual({
      app: 'social',
      tab: 'solicitudes',
      requestId: '11111111-1111-4111-8111-111111111111',
    });
  });

  it('conserva conversación y mensaje del chat', () => {
    expect(
      parseNotificationAction(
        '/phone/chat?conversation=11111111-1111-4111-8111-111111111111&message=22222222-2222-4222-8222-222222222222',
      ),
    ).toEqual({
      app: 'chat',
      conversationId: '11111111-1111-4111-8111-111111111111',
      messageId: '22222222-2222-4222-8222-222222222222',
    });
  });

  it('rechaza destinos externos o parámetros inválidos', () => {
    expect(parseNotificationAction('https://evil.example/phone')).toBeNull();
    expect(parseNotificationAction('/admin')).toBeNull();
    expect(parseNotificationAction('/phone/chat?conversation=../../etc/passwd')).toBeNull();
  });

  it('distingue preferencias de bandeja', () => {
    expect(parseNotificationAction('/phone/preferences')).toEqual({
      app: 'notifications',
      tab: 'preferences',
    });
    expect(parseNotificationAction('/phone/notifications')).toEqual({
      app: 'notifications',
      tab: 'inbox',
    });
  });
});
