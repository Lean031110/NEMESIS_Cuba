export type PhoneDestination =
  | {
      readonly app: 'social';
      readonly tab: 'amigos' | 'solicitudes' | 'buscar';
      readonly requestId: string | null;
    }
  | {
      readonly app: 'chat';
      readonly conversationId: string | null;
      readonly messageId: string | null;
    }
  | { readonly app: 'economy' | 'missions' | 'world' | 'inventory' | 'profile' | 'home' }
  | { readonly app: 'notifications'; readonly tab: 'inbox' | 'preferences' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Traduce el `actionUrl` validado por el servidor a una app del teléfono.
 * Devuelve null si la ruta o sus parámetros no pertenecen a la lista permitida.
 */
export function parseNotificationAction(url: string | null): PhoneDestination | null {
  if (url === null || !url.startsWith('/') || url.startsWith('//') || url.includes('#')) {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(url, 'https://nemesis.invalid');
  } catch {
    return null;
  }
  if (parsed.origin !== 'https://nemesis.invalid') return null;

  const conversationId = parsed.searchParams.get('conversation');
  const messageId = parsed.searchParams.get('message');
  if (
    (conversationId !== null && !UUID.test(conversationId)) ||
    (messageId !== null && !UUID.test(messageId))
  ) {
    return null;
  }

  switch (parsed.pathname) {
    case '/phone':
    case '/phone/home':
      return { app: 'home' };
    case '/phone/social': {
      const tab = parsed.searchParams.get('tab');
      return {
        app: 'social',
        tab: tab === 'requests' ? 'solicitudes' : tab === 'blocked' ? 'amigos' : 'amigos',
        requestId: parsed.searchParams.get('request'),
      };
    }
    case '/phone/chat':
      return { app: 'chat', conversationId, messageId };
    case '/phone/economy':
      return { app: 'economy' };
    case '/phone/missions':
      return { app: 'missions' };
    case '/phone/world':
      return { app: 'world' };
    case '/phone/inventory':
      return { app: 'inventory' };
    case '/phone/profile':
      return { app: 'profile' };
    case '/phone/preferences':
      return { app: 'notifications', tab: 'preferences' };
    case '/phone/notifications':
      return { app: 'notifications', tab: 'inbox' };
    default:
      return null;
  }
}
