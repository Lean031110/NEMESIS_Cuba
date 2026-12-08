/**
 * Puerta de entrada de Cloudflare para NÉMESIS CUBA.
 *
 * No ejecuta reglas de negocio ni toca PostgreSQL. Reenvía `/api/*` y las
 * rutas de salud al backend autoritativo y sirve los assets estáticos del
 * frontend. El backend sigue siendo la única autoridad de saldos, permisos y
 * transacciones.
 */
export interface Env {
  readonly BACKEND_ORIGIN: string;
  readonly ENVIRONMENT: string;
  readonly ASSETS: { fetch(request: Request): Promise<Response> };
}

function backendTarget(url: URL, backendOrigin: string): URL | null {
  let origin: URL;
  try {
    origin = new URL(backendOrigin);
  } catch {
    return null;
  }
  if (origin.protocol !== 'https:' || origin.hostname.endsWith('.invalid')) {
    return null;
  }

  let path = url.pathname;
  if (path.startsWith('/api/')) {
    path = path.slice(4);
  } else if (path === '/health/live') {
    path = '/health';
  } else if (path === '/health/ready') {
    path = '/ready';
  }
  return new URL(path + url.search, origin);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const isProxy =
      url.pathname.startsWith('/api/') ||
      url.pathname === '/health/live' ||
      url.pathname === '/health/ready';

    if (isProxy) {
      const target = backendTarget(url, env.BACKEND_ORIGIN);
      if (target === null) {
        return new Response(JSON.stringify({ error: 'backend_not_configured' }), {
          status: 503,
          headers: { 'content-type': 'application/json' },
        });
      }

      const headers = new Headers(request.headers);
      headers.set('x-forwarded-host', url.host);
      headers.set('x-nemesis-environment', env.ENVIRONMENT);
      try {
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
      } catch {
        return new Response(JSON.stringify({ error: 'backend_unavailable' }), {
          status: 502,
          headers: { 'content-type': 'application/json' },
        });
      }
    }

    return env.ASSETS.fetch(request);
  },
};
