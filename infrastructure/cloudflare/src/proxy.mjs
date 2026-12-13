/**
 * Proxy y SEO del borde para NÉMESIS CUBA.
 *
 * No ejecuta reglas de negocio: reenvía las rutas de la API al backend
 * autoritativo, añade el secreto compartido y sirve assets estáticos. También
 * genera sitemap y robots con el origen real del despliegue, sin dominios
 * hardcodeados.
 */

export const PUBLIC_ROUTES = [
  '/',
  '/el-juego',
  '/mundo',
  '/novedades',
  '/noticias',
  '/anuncios',
  '/eventos',
  '/comunidad',
  '/comunidad/debates',
  '/sugerencias',
  '/reportar',
  '/estado',
  '/ayuda',
  '/tutoriales',
  '/documentacion',
  '/preguntas-frecuentes',
  '/reglas',
];

const EDITORIAL_SECTIONS = [
  { kind: 'news', prefix: '/noticias/' },
  { kind: 'announcement', prefix: '/anuncios/' },
  { kind: 'event', prefix: '/eventos/' },
];

const API_PREFIXES = ['/auth', '/worlds', '/public', '/admin', '/ws'];

export function isApiPath(pathname) {
  if (
    pathname === '/health' ||
    pathname === '/health/live' ||
    pathname === '/health/ready' ||
    pathname === '/ready' ||
    pathname === '/health/kernel' ||
    pathname.startsWith('/health/')
  ) {
    return true;
  }
  if (pathname.startsWith('/api/')) return true;
  // `/admin` es la pantalla del CMS; la API vive en `/admin/*`.
  if (pathname === '/admin') return false;
  return API_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export function backendPath(pathname) {
  if (pathname === '/health/live') return '/health';
  if (pathname === '/health/ready') return '/ready';
  if (pathname.startsWith('/api/')) return pathname.slice(4);
  return pathname;
}

function jsonError(error, status) {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

function backendOrigin(env) {
  const raw = typeof env.BACKEND_ORIGIN === 'string' ? env.BACKEND_ORIGIN.trim() : '';
  if (raw === '') return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username !== '' || url.password !== '') return null;
    return url;
  } catch {
    return null;
  }
}

export function siteOrigin(request, env) {
  const configured = typeof env.SITE_ORIGIN === 'string' ? env.SITE_ORIGIN.trim() : '';
  if (configured !== '') {
    try {
      const url = new URL(configured);
      if (url.protocol === 'https:') return url.origin;
    } catch {
      // Se usa el origen de la petición si la configuración no es válida.
    }
  }
  return new URL(request.url).origin;
}

function proxyHeaders(request, env, secret) {
  const headers = new Headers(request.headers);
  headers.delete('x-nemesis-edge-secret');
  headers.delete('x-forwarded-for');
  headers.delete('x-real-ip');
  headers.delete('x-forwarded-host');
  headers.delete('x-forwarded-proto');
  headers.set('x-nemesis-edge-secret', secret);
  headers.set('x-forwarded-host', new URL(request.url).host);
  headers.set('x-forwarded-proto', 'https');
  const clientIp = request.headers.get('cf-connecting-ip');
  if (clientIp !== null && clientIp !== '') {
    headers.set('x-forwarded-for', clientIp);
    headers.set('x-real-ip', clientIp);
  }
  if (typeof env.ENVIRONMENT === 'string' && env.ENVIRONMENT !== '') {
    headers.set('x-nemesis-environment', env.ENVIRONMENT);
  }
  return headers;
}

async function proxyApi(request, env, url) {
  const origin = backendOrigin(env);
  if (origin === null) return jsonError('backend_not_configured', 503);

  const secret = typeof env.NEMESIS_EDGE_SECRET === 'string' ? env.NEMESIS_EDGE_SECRET.trim() : '';
  const publicHealth =
    url.pathname === '/health' || url.pathname === '/health/live' || url.pathname === '/ready';
  if (secret === '' && !publicHealth) return jsonError('edge_secret_not_configured', 503);

  const target = new URL(backendPath(url.pathname) + url.search, origin);
  const headers = proxyHeaders(request, env, secret);
  try {
    const response = await fetch(target, {
      method: request.method,
      headers,
      body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
      redirect: 'manual',
    });
    if (request.headers.get('upgrade')?.toLowerCase() === 'websocket' || response.status === 101) {
      return response;
    }
    const proxied = new Response(response.body, response);
    if (isApiPath(url.pathname) && !proxied.headers.has('cache-control')) {
      proxied.headers.set('cache-control', 'no-store');
    }
    return proxied;
  } catch {
    return jsonError('backend_unavailable', 502);
  }
}

function escapeXml(value) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

async function editorialEntries(origin, env, kind) {
  const secret = typeof env.NEMESIS_EDGE_SECRET === 'string' ? env.NEMESIS_EDGE_SECRET.trim() : '';
  const entries = [];
  for (let page = 1; page <= 10; page += 1) {
    const target = new URL(`/public/content/${kind}`, origin);
    target.searchParams.set('page', String(page));
    target.searchParams.set('pageSize', '50');
    const headers = new Headers({ accept: 'application/json' });
    if (secret !== '') headers.set('x-nemesis-edge-secret', secret);
    const response = await fetch(target, { headers });
    if (!response.ok) break;
    const body = await response.json();
    const items = Array.isArray(body?.items) ? body.items : [];
    entries.push(...items);
    if (body?.hasMore !== true || items.length === 0) break;
  }
  return entries;
}

export async function buildSitemap(request, env) {
  const base = siteOrigin(request, env);
  const urls = PUBLIC_ROUTES.map((path) => ({ loc: `${base}${path}`, lastmod: null }));
  const origin = backendOrigin(env);
  if (origin !== null) {
    for (const section of EDITORIAL_SECTIONS) {
      try {
        const entries = await editorialEntries(origin, env, section.kind);
        for (const entry of entries) {
          if (typeof entry?.slug !== 'string' || entry.slug === '') continue;
          urls.push({
            loc: `${base}${section.prefix}${encodeURIComponent(entry.slug)}`,
            lastmod: typeof entry.publishedAt === 'string' ? entry.publishedAt : null,
          });
        }
      } catch {
        // Un fallo del CMS no debe tumbar el sitemap de las rutas estables.
      }
    }
  }
  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map(
      (entry) =>
        `  <url><loc>${escapeXml(entry.loc)}</loc>${
          entry.lastmod === null ? '' : `<lastmod>${escapeXml(entry.lastmod)}</lastmod>`
        }</url>`,
    ),
    '</urlset>',
    '',
  ].join('\n');
  return new Response(body, {
    headers: {
      'content-type': 'application/xml; charset=utf-8',
      'cache-control': 'public, max-age=300',
    },
  });
}

export function buildRobots(request, env) {
  const base = siteOrigin(request, env);
  const body = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /juego',
    'Disallow: /personaje',
    'Disallow: /crear-personaje',
    'Disallow: /entrar',
    'Disallow: /registro',
    'Disallow: /verificar-correo',
    'Disallow: /recuperar',
    'Disallow: /restablecer',
    '',
    `Sitemap: ${base}/sitemap.xml`,
    '',
  ].join('\n');
  return new Response(body, {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'public, max-age=300',
    },
  });
}

export async function handleRequest(request, env) {
  const url = new URL(request.url);
  if (url.pathname === '/sitemap.xml') return buildSitemap(request, env);
  if (url.pathname === '/robots.txt') return buildRobots(request, env);
  if (isApiPath(url.pathname)) return proxyApi(request, env, url);
  return env.ASSETS.fetch(request);
}

export default { fetch: handleRequest };
