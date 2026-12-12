import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  backendPath,
  buildRobots,
  buildSitemap,
  handleRequest,
  isApiPath,
  siteOrigin,
} from './proxy.mjs';

const SECRET = 's'.repeat(32);
const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function assets() {
  return {
    fetch: async () =>
      new Response('<html>spa</html>', { headers: { 'content-type': 'text/html' } }),
  };
}

function env(extra = {}) {
  return {
    ASSETS: assets(),
    BACKEND_ORIGIN: 'https://api.example.com',
    NEMESIS_EDGE_SECRET: SECRET,
    ENVIRONMENT: 'staging',
    ...extra,
  };
}

describe('proxy de borde', () => {
  it('clasifica rutas de API y conserva las rutas del SPA', () => {
    assert.equal(isApiPath('/auth/login'), true);
    assert.equal(isApiPath('/public/status'), true);
    assert.equal(isApiPath('/health'), true);
    assert.equal(isApiPath('/health/kernel'), true);
    assert.equal(isApiPath('/api/auth/login'), true);
    assert.equal(isApiPath('/mundo'), false);
    assert.equal(isApiPath('/admin'), false);
    assert.equal(backendPath('/health/live'), '/health');
    assert.equal(backendPath('/health/ready'), '/ready');
    assert.equal(backendPath('/api/public/status'), '/public/status');
  });

  it('sirve assets para rutas públicas', async () => {
    const response = await handleRequest(new Request('https://site.example/mundo'), env());
    assert.equal(response.status, 200);
    assert.match(await response.text(), /spa/);
  });

  it('reenvía la API con el secreto y el cliente real', async () => {
    let captured;
    globalThis.fetch = async (url, init) => {
      captured = { url: String(url), init };
      return new Response(JSON.stringify({ status: 'ok' }), {
        status: 200,
        headers: { 'content-type': 'application/json', 'set-cookie': 'sid=1; Path=/' },
      });
    };

    const request = new Request('https://site.example/public/status?x=1', {
      headers: {
        'cf-connecting-ip': '203.0.113.7',
        'x-nemesis-edge-secret': 'intento-de-suplantacion',
      },
    });
    const response = await handleRequest(request, env());

    assert.equal(response.status, 200);
    assert.equal(captured.url, 'https://api.example.com/public/status?x=1');
    assert.equal(captured.init.headers.get('x-nemesis-edge-secret'), SECRET);
    assert.equal(captured.init.headers.get('x-forwarded-for'), '203.0.113.7');
    assert.equal(captured.init.headers.get('x-real-ip'), '203.0.113.7');
    assert.equal(captured.init.headers.get('x-nemesis-environment'), 'staging');
    assert.equal(response.headers.get('set-cookie'), 'sid=1; Path=/');
    assert.equal(response.headers.get('cache-control'), 'no-store');
  });

  it('rechaza la API si el Worker no tiene secreto', async () => {
    const response = await handleRequest(
      new Request('https://site.example/public/status'),
      env({ NEMESIS_EDGE_SECRET: '' }),
    );
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: 'edge_secret_not_configured' });
  });

  it('permite salud sin secreto', async () => {
    globalThis.fetch = async () => new Response('{"status":"ok"}', { status: 200 });
    const response = await handleRequest(
      new Request('https://site.example/health'),
      env({ NEMESIS_EDGE_SECRET: '' }),
    );
    assert.equal(response.status, 200);
  });

  it('falla de forma explícita sin BACKEND_ORIGIN', async () => {
    const response = await handleRequest(
      new Request('https://site.example/public/status'),
      env({ BACKEND_ORIGIN: '' }),
    );
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: 'backend_not_configured' });
  });

  it('devuelve 502 si el backend no responde', async () => {
    globalThis.fetch = async () => {
      throw new Error('network');
    };
    const response = await handleRequest(new Request('https://site.example/public/status'), env());
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), { error: 'backend_unavailable' });
  });

  it('usa SITE_ORIGIN o el origen de la petición', () => {
    assert.equal(
      siteOrigin(
        new Request('https://preview.example/x'),
        env({ SITE_ORIGIN: 'https://game.example' }),
      ),
      'https://game.example',
    );
    assert.equal(
      siteOrigin(new Request('https://preview.example/x'), env()),
      'https://preview.example',
    );
  });

  it('genera robots con el sitemap del origen real', async () => {
    const response = buildRobots(
      new Request('https://preview.example/robots.txt'),
      env({ SITE_ORIGIN: 'https://game.example' }),
    );
    const body = await response.text();
    assert.match(body, /Disallow: \/admin/);
    assert.match(body, /Sitemap: https:\/\/game\.example\/sitemap\.xml/);
  });

  it('genera sitemap con rutas estables y contenido publicado', async () => {
    globalThis.fetch = async (url) => {
      const target = new URL(String(url));
      if (target.pathname === '/public/content/news') {
        return Response.json({
          items: [{ slug: 'bienvenida', publishedAt: '2026-12-01T00:00:00.000Z' }],
          hasMore: false,
        });
      }
      return Response.json({ items: [], hasMore: false });
    };

    const response = await buildSitemap(
      new Request('https://preview.example/sitemap.xml'),
      env({ SITE_ORIGIN: 'https://game.example' }),
    );
    const body = await response.text();
    assert.equal(response.status, 200);
    assert.match(body, /<loc>https:\/\/game\.example\/mundo<\/loc>/);
    assert.match(body, /<loc>https:\/\/game\.example\/noticias\/bienvenida<\/loc>/);
    assert.match(body, /<lastmod>2026-12-01T00:00:00.000Z<\/lastmod>/);
    assert.doesNotMatch(body, /workers\.dev/);
  });
});
