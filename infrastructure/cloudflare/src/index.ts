/**
 * Puerta de entrada de Cloudflare para NÉMESIS CUBA.
 *
 * No ejecuta reglas de negocio ni toca PostgreSQL. Reenvía /api/* y /health/*
 * al backend autoritativo y sirve los assets estáticos del frontend. El
 * backend sigue siendo la única autoridad de saldos, permisos y transacciones.
 */
export interface Env {
  readonly BACKEND_ORIGIN: string;
  readonly ENVIRONMENT: string;
  readonly ASSETS: { fetch(request: Request): Promise<Response> };
}

const PROXY_PREFIXES = ['/api/', '/health/'];

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (PROXY_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
      if (!/^https:\/\//.test(env.BACKEND_ORIGIN)) {
        return new Response(JSON.stringify({ error: 'backend_not_configured' }), {
          status: 503,
          headers: { 'content-type': 'application/json' },
        });
      }
      const target = new URL(url.pathname + url.search, env.BACKEND_ORIGIN);
      const headers = new Headers(request.headers);
      headers.set('x-forwarded-host', url.host);
      headers.set('x-nemesis-environment', env.ENVIRONMENT);
      const response = await fetch(target, {
        method: request.method,
        headers,
        body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
        redirect: 'manual',
      });
      return new Response(response.body, {
        status: response.status,
        headers: response.headers,
      });
    }

    return env.ASSETS.fetch(request);
  },
};
