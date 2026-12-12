import { describe, expect, it, vi } from 'vitest';
import { BrevoApiEmailTransport, CaptureEmailTransport } from './auth.js';

const MESSAGE = {
  to: 'jugador@example.com',
  subject: 'Verifica tu correo',
  text: 'Enlace de verificación',
};

const HTML_MESSAGE = {
  ...MESSAGE,
  html: '<p>Enlace <a href="https://nemesis.example/verificar-correo?token=abc">verificar</a></p>',
};

describe('BrevoApiEmailTransport', () => {
  it('envía el mensaje por HTTPS con la clave en la cabecera', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 201 }));
    const transport = new BrevoApiEmailTransport('x'.repeat(32), 'no-reply@example.com', {
      fetch: fetchMock as unknown as typeof fetch,
    });

    await transport.send(MESSAGE);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({
      'api-key': 'x'.repeat(32),
      'content-type': 'application/json',
    });
    expect(JSON.parse(String(init.body))).toEqual({
      sender: { email: 'no-reply@example.com' },
      to: [{ email: MESSAGE.to }],
      subject: MESSAGE.subject,
      textContent: MESSAGE.text,
    });
  });

  it('envía htmlContent y textContent cuando hay versión HTML', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 201 }));
    const transport = new BrevoApiEmailTransport('x'.repeat(32), 'no-reply@example.com', {
      fetch: fetchMock as unknown as typeof fetch,
    });

    await transport.send(HTML_MESSAGE);

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({
      sender: { email: 'no-reply@example.com' },
      to: [{ email: HTML_MESSAGE.to }],
      subject: HTML_MESSAGE.subject,
      textContent: HTML_MESSAGE.text,
      htmlContent: HTML_MESSAGE.html,
    });
  });

  it('conserva ambas versiones en el transportista de captura', async () => {
    const transport = new CaptureEmailTransport();

    await transport.send(HTML_MESSAGE);

    expect(transport.messages).toEqual([HTML_MESSAGE]);
  });

  it('falla sin incluir la clave en el error', async () => {
    const key = 'clave-secreta-que-no-debe-filtrarse';
    const transport = new BrevoApiEmailTransport(key, 'no-reply@example.com', {
      fetch: (async () => new Response(null, { status: 401 })) as typeof fetch,
    });

    await expect(transport.send(MESSAGE)).rejects.toThrow('HTTP 401');
    await expect(transport.send(MESSAGE)).rejects.not.toThrow(key);
  });

  it('convierte el timeout en un error legible', async () => {
    const transport = new BrevoApiEmailTransport('x'.repeat(32), 'no-reply@example.com', {
      timeoutMs: 5,
      fetch: ((_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            const error = new Error('aborted');
            error.name = 'AbortError';
            reject(error);
          });
        })) as typeof fetch,
    });

    await expect(transport.send(MESSAGE)).rejects.toThrow('tiempo de espera');
  });
});
