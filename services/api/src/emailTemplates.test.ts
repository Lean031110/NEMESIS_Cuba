import { describe, expect, it } from 'vitest';
import { escapeHtml, renderPasswordResetEmail, renderVerificationEmail } from './emailTemplates.js';

const TOKEN = 'token-seguro_123-abc';
const ORIGIN = 'https://nemesis-cuba-edge.lean031110-lba.workers.dev';

describe('services/api — plantillas de correo', () => {
  it('genera verificación con enlace canónico, texto y HTML', () => {
    const email = renderVerificationEmail(ORIGIN, TOKEN, 24 * 60 * 60 * 1_000);
    const link = `${ORIGIN}/verificar-correo?token=${TOKEN}`;

    expect(email.subject).toContain('verifica tu correo');
    expect(email.text).toContain(link);
    expect(email.text).toContain('24 horas');
    expect(email.text).toContain('solo puede usarse una vez');
    expect(email.text).toContain('Si no creaste una cuenta');
    expect(email.html).toContain(`href="${link}"`);
    expect(email.html).toContain('Verificar mi correo');
    expect(email.html).toContain('24 horas');
    expect(email.html).toContain('Si no creaste una cuenta');
    expect(email.html).toContain('copia y pega');
    expect(email.html).not.toContain('<img');
    expect(email.html).not.toContain('http://');
  });

  it('genera recuperación con enlace canónico y caducidad de una hora', () => {
    const email = renderPasswordResetEmail(ORIGIN, TOKEN, 60 * 60 * 1_000);
    const link = `${ORIGIN}/restablecer?token=${TOKEN}`;

    expect(email.subject).toContain('restablecer contraseña');
    expect(email.text).toContain(link);
    expect(email.text).toContain('1 hora');
    expect(email.text).toContain('tu contraseña actual sigue siendo válida');
    expect(email.html).toContain(`href="${link}"`);
    expect(email.html).toContain('Crear contraseña nueva');
    expect(email.html).toContain('cerrarán todas tus sesiones');
    expect(email.html).not.toContain('<img');
  });

  it('escapa contenido dinámico y no introduce etiquetas ejecutables', () => {
    const email = renderVerificationEmail(ORIGIN, '"><script>alert(1)</script>', 60_000);

    expect(escapeHtml('<b>"x" & y</b>')).toBe('&lt;b&gt;&quot;x&quot; &amp; y&lt;/b&gt;');
    expect(email.html).not.toContain('<script>');
    expect(email.html).toContain('token=%22%3E%3Cscript%3Ealert(1)%3C%2Fscript%3E');
    expect(email.text).not.toContain('<script>');
  });

  it('normaliza una barra final en el origen', () => {
    const email = renderVerificationEmail(`${ORIGIN}/`, TOKEN, 60_000);
    expect(email.text).toContain(`${ORIGIN}/verificar-correo?token=${TOKEN}`);
    expect(email.text).not.toContain(`${ORIGIN}//verificar-correo`);
  });
});
