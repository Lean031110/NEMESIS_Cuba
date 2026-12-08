import { describe, expect, it } from 'vitest';
import { APP_ID, PHASE, PROTOCOL_NOTE } from './version';

describe('apps/web — identidad y honestidad de fase', () => {
  it('declara la fase A y un identificador no vacío', () => {
    expect(PHASE).toBe('A');
    expect(APP_ID.length).toBeGreaterThan(0);
  });

  it('avisa de que no hay servidor ni pagos en esta fase', () => {
    expect(PROTOCOL_NOTE).toMatch(/sin servidor/i);
    expect(PROTOCOL_NOTE).toMatch(/sin pagos/i);
  });
});
