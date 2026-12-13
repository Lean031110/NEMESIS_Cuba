import { describe, expect, it } from 'vitest';
import { safeActionUrl } from './text.js';

describe('safeActionUrl', () => {
  it('acepta rutas internas y parámetros permitidos', () => {
    expect(safeActionUrl('/phone/social?tab=requests')).toBe('/phone/social?tab=requests');
    expect(
      safeActionUrl(
        '/phone/chat?conversation=11111111-1111-4111-8111-111111111111&message=22222222-2222-4222-8222-222222222222',
      ),
    ).toBe(
      '/phone/chat?conversation=11111111-1111-4111-8111-111111111111&message=22222222-2222-4222-8222-222222222222',
    );
    expect(safeActionUrl('/phone/economy?journal=transfer-1')).toBe(
      '/phone/economy?journal=transfer-1',
    );
  });

  it('rechaza redirects, esquemas, rutas y parámetros no permitidos', () => {
    for (const value of [
      'https://evil.example/phone',
      '//evil.example/phone',
      'javascript:alert(1)',
      '/phone/chat?conversation=../../etc/passwd',
      '/phone/chat?conversation=not-a-uuid',
      '/phone/social?tab=requests&redirect=https://evil.example',
      '/phone/social?tab=other',
      '/admin',
      '/phone/notifications#fragment',
      '/phone\\chat',
    ]) {
      expect(safeActionUrl(value), value).toBeNull();
    }
  });

  it('normaliza el orden de parámetros sin aceptar duplicados', () => {
    expect(safeActionUrl('/phone/missions?mission=mission-1')).toBe(
      '/phone/missions?mission=mission-1',
    );
    expect(safeActionUrl('/phone/social?tab=requests&tab=friends')).toBeNull();
  });
});
