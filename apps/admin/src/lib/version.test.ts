import { describe, expect, it } from 'vitest';
import { ADMIN_ID, AUTH_NOTE } from './version';

describe('apps/admin — identidad y límites de fase', () => {
  it('declara un identificador no vacío', () => {
    expect(ADMIN_ID.length).toBeGreaterThan(0);
  });

  it('declara que aún no hay autenticación ni RBAC', () => {
    expect(AUTH_NOTE).toMatch(/sin autenticación/i);
    expect(AUTH_NOTE).toMatch(/Fase B/i);
  });
});
