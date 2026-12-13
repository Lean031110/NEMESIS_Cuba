import { describe, expect, it } from 'vitest';
import {
  decryptSecret,
  encryptSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  totpCode,
  verifyTotp,
} from './adminCrypto.js';

describe('administración — criptografía', () => {
  it('genera y verifica TOTP de 6 dígitos con ventana', () => {
    const secret = generateTotpSecret();
    const now = new Date('2026-12-10T00:00:00.000Z');
    const counter = Math.floor(now.getTime() / 30_000);
    const code = totpCode(secret, counter);
    expect(code).toMatch(/^\d{6}$/);
    expect(verifyTotp(secret, code, now)).toBe(true);
    expect(verifyTotp(secret, '000000', now)).toBe(false);
    expect(verifyTotp(secret, totpCode(secret, counter - 1), now)).toBe(true);
    expect(verifyTotp(secret, totpCode(secret, counter - 3), now)).toBe(false);
  });

  it('cifra el secreto con AES-GCM y detecta manipulación', () => {
    const envelope = encryptSecret('clave-de-administracion-de-32-caracteres', 'JBSWY3DPEHPK3PXP');
    expect(envelope).not.toContain('JBSWY3DPEHPK3PXP');
    expect(decryptSecret('clave-de-administracion-de-32-caracteres', envelope)).toBe(
      'JBSWY3DPEHPK3PXP',
    );
    expect(() =>
      decryptSecret('otra-clave-de-administracion-de-32-caracteres', envelope),
    ).toThrow();
  });

  it('genera códigos de recuperación únicos', () => {
    const codes = generateRecoveryCodes(8);
    expect(new Set(codes).size).toBe(8);
    for (const code of codes) expect(code).toMatch(/^[0-9A-F]{5}-[0-9A-F]{5}$/);
  });
});
