import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import {
  UsageError,
  assetRefsFromCss,
  assetRefsFromHtml,
  chunkRefsFromBundle,
  htmlCacheRisk,
  readLocalBuild,
  verifyRelease,
} from './verify-deployed-bundle.mjs';

const COMMIT = '387e84aca6fff6a4f9b6764265e5f3fe072abcf5';
const OTHER_COMMIT = '952bf28bfc6aa7025c31356ab5ca8f606bf1f874';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

const tempDirs = [];
after(async () => {
  await Promise.all(tempDirs.map((dir) => rm(dir, { recursive: true, force: true })));
});

async function tempDir() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'nemesis-release-'));
  tempDirs.push(dir);
  return dir;
}

/**
 * Escribe un build completo. `entry`/`css`/`chunks` fijan los nombres con hash
 * para simular builds distintos (por ejemplo, el publicado y el esperado).
 */
async function writeBuild(
  dir,
  {
    commit = COMMIT,
    entry = 'index-AAAA1111.js',
    css = 'index-BBBB2222.css',
    chunks = ['HomePage-CCCC3333.js'],
    entrySource,
    html,
    cssSource = 'body{color:#000}',
    extraAssets = {},
    cacheControl = 'public, max-age=0, must-revalidate',
    releaseFile = true,
  } = {},
) {
  await mkdir(path.join(dir, 'assets'), { recursive: true });
  const source =
    entrySource ?? `console.log("entry");${chunks.map((c) => `import("./${c}");`).join('')}`;
  await writeFile(path.join(dir, 'assets', entry), source);
  await writeFile(path.join(dir, 'assets', css), cssSource);
  for (const [name, content] of Object.entries(extraAssets))
    await writeFile(path.join(dir, 'assets', name), content);
  for (const chunk of chunks)
    await writeFile(path.join(dir, 'assets', chunk), `export const x = "${chunk}";`);
  await writeFile(
    path.join(dir, 'index.html'),
    html ??
      `<!doctype html><html><head><link rel="stylesheet" href="/assets/${css}"></head><body><div id="root"></div><script type="module" src="/assets/${entry}"></script></body></html>`,
  );
  if (releaseFile) {
    await writeFile(
      path.join(dir, 'release.json'),
      JSON.stringify({ schema: 1, commit, assets: [entry, css, ...chunks].sort() }),
    );
  }
  return { dir, entry, css, chunks, cacheControl };
}

/**
 * Sirve `currentRoot`. Con `staleRoot` imita un borde que aún entrega HTML
 * anterior en la URL sin nonce, y `staleProbes` retrasa la propagación en el
 * origen durante las primeras N peticiones con nonce.
 */
async function startServer({
  currentRoot,
  staleRoot = null,
  staleProbes = 0,
  cacheControl = 'public, max-age=0, must-revalidate',
  cdnCacheControl = '',
}) {
  const probes = new Map();
  const state = { attemptsServed: 0, staleServed: 0, probeRequests: 0 };

  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost');
    const nonce = url.searchParams.get('nemesis_release_probe');
    const isProbe = nonce !== null;
    let root = currentRoot;
    let cfCacheStatus = 'MISS';

    if (isProbe) {
      state.probeRequests += 1;
      if (!probes.has(nonce)) {
        state.attemptsServed += 1;
        probes.set(nonce, state.attemptsServed);
      }
      if (staleRoot !== null && probes.get(nonce) <= staleProbes) {
        root = staleRoot;
        cfCacheStatus = 'MISS';
      }
    } else if (staleRoot !== null) {
      root = staleRoot;
      cfCacheStatus = 'HIT';
      state.staleServed += 1;
    }

    const pathname = url.pathname === '/' ? '/index.html' : url.pathname;
    const file = path.join(root, pathname);
    try {
      const body = await readFile(file);
      const headers = {
        'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream',
        'cache-control': pathname.endsWith('.html')
          ? cacheControl
          : 'public, max-age=0, must-revalidate',
        'cf-cache-status': cfCacheStatus,
      };
      if (pathname.endsWith('.html') && cdnCacheControl !== '')
        headers['cdn-cache-control'] = cdnCacheControl;
      response.writeHead(200, headers);
      response.end(body);
    } catch {
      response.writeHead(404, { 'content-type': 'text/plain', 'cf-cache-status': cfCacheStatus });
      response.end('not found');
    }
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    state,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

async function verify(localDir, deployedDir, overrides = {}) {
  const server = await startServer({ currentRoot: deployedDir, ...overrides.server });
  try {
    const report = await verifyRelease({
      baseUrl: server.baseUrl,
      distDir: localDir,
      attempts: overrides.attempts ?? 3,
      delayMs: 0,
      timeoutMs: 5_000,
      expectCommit: overrides.expectCommit ?? null,
      ...overrides.verify,
    });
    return { report, server };
  } finally {
    await server.close();
  }
}

describe('lectura del build local', () => {
  it('extrae entradas y chunks y calcula sus hashes', async () => {
    const dir = await tempDir();
    await writeBuild(dir, { chunks: ['HomePage-CCCC3333.js', 'StatusPage-DDDD4444.js'] });
    const build = await readLocalBuild(dir);
    assert.deepEqual(build.entries, ['/assets/index-AAAA1111.js', '/assets/index-BBBB2222.css']);
    assert.deepEqual(build.chunks, [
      '/assets/HomePage-CCCC3333.js',
      '/assets/StatusPage-DDDD4444.js',
    ]);
    assert.equal(build.files.size, 4);
    assert.match(build.files.get('/assets/index-AAAA1111.js').sha256, /^[0-9a-f]{64}$/);
  });

  it('falla con error de uso si no hay build', async () => {
    const dir = await tempDir();
    await assert.rejects(() => readLocalBuild(dir), UsageError);
  });

  it('falla si el HTML no referencia bundles', async () => {
    const dir = await tempDir();
    await writeBuild(dir, { html: '<!doctype html><html><body>sin scripts</body></html>' });
    await assert.rejects(() => readLocalBuild(dir), UsageError);
  });
});

describe('verificación del release publicado', () => {
  it('PASA cuando el entorno sirve exactamente el build local', async () => {
    const local = await tempDir();
    const deployed = await tempDir();
    await writeBuild(local);
    await writeBuild(deployed);

    const { report } = await verify(local, deployed);
    assert.equal(report.result, 'PASS');
    assert.equal(report.attempts, 1);
    assert.deepEqual(report.entries, ['/assets/index-AAAA1111.js', '/assets/index-BBBB2222.css']);
    assert.equal(report.chunks, 1);
  });

  it('FALLA cuando el entorno sirve un bundle anterior (incidente de staging)', async () => {
    const local = await tempDir();
    const deployed = await tempDir();
    await writeBuild(local, { entry: 'index-BTAvtXWr.js', css: 'index-DJdnrgfP.css' });
    await writeBuild(deployed, { entry: 'index-bCnzDH2K.js', css: 'index-CJ4p9Men.css' });

    const { report } = await verify(local, deployed);
    assert.equal(report.result, 'FAIL');
    const detail = report.issues.join(' ');
    assert.match(detail, /index-BTAvtXWr\.js/);
    assert.match(detail, /index-bCnzDH2K\.js/);
    assert.match(detail, /otro build/);
  });

  it('FALLA cuando el HTML apunta a un chunk inexistente en el entorno', async () => {
    const local = await tempDir();
    const deployed = await tempDir();
    await writeBuild(local, { chunks: ['HomePage-CCCC3333.js'] });
    await writeBuild(deployed, { chunks: [] });

    const { report } = await verify(local, deployed);
    assert.equal(report.result, 'FAIL');
    assert.match(report.assetIssues.join(' '), /HomePage-CCCC3333\.js respondió 404/);
  });

  it('FALLA si el entorno sirve bytes distintos con el mismo nombre de archivo', async () => {
    const local = await tempDir();
    const deployed = await tempDir();
    await writeBuild(local);
    await writeBuild(deployed);
    await writeFile(path.join(deployed, 'assets', 'index-AAAA1111.js'), 'console.log("otro");');

    const { report } = await verify(local, deployed);
    assert.equal(report.result, 'FAIL');
    assert.match(report.assetIssues.join(' '), /no coincide con el build local/);
  });

  it('FALLA cuando un chunk servido no coincide con el compilado', async () => {
    const local = await tempDir();
    const deployed = await tempDir();
    await writeBuild(local, { chunks: ['HomePage-CCCC3333.js'] });
    await writeBuild(deployed, { chunks: ['HomePage-CCCC3333.js'] });
    await writeFile(path.join(deployed, 'assets', 'HomePage-CCCC3333.js'), 'export const x = 1;');

    const { report } = await verify(local, deployed);
    assert.equal(report.result, 'FAIL');
    assert.match(report.assetIssues.join(' '), /HomePage-CCCC3333\.js no coincide/);
  });

  it('FALLA cuando el marcador de release declara otro commit', async () => {
    const local = await tempDir();
    const deployed = await tempDir();
    await writeBuild(local, { commit: COMMIT });
    await writeBuild(deployed, { commit: OTHER_COMMIT });

    const { report } = await verify(local, deployed, { expectCommit: COMMIT });
    assert.equal(report.result, 'FAIL');
    const detail = report.issues.join(' ');
    assert.match(detail, new RegExp(OTHER_COMMIT));
    assert.match(detail, /despliegue obsoleto/);
  });

  it('FALLA si el HTML se puede reutilizar sin revalidar', async () => {
    const local = await tempDir();
    const deployed = await tempDir();
    await writeBuild(local);
    await writeBuild(deployed);

    const { report } = await verify(local, deployed, {
      attempts: 1,
      server: { cacheControl: 'public, max-age=3600' },
    });
    assert.equal(report.result, 'FAIL');
    assert.match(report.issues.join(' '), /reutilizar sin revalidar/);
  });

  it('PASA y avisa cuando el borde entrega HTML anterior pero el origen es nuevo', async () => {
    const local = await tempDir();
    const deployed = await tempDir();
    const stale = await tempDir();
    await writeBuild(local, { entry: 'index-NEWNEW11.js' });
    await writeBuild(deployed, { entry: 'index-NEWNEW11.js' });
    await writeBuild(stale, { entry: 'index-OLDOLD11.js' });

    const { report } = await verify(local, deployed, { server: { staleRoot: stale } });
    assert.equal(report.result, 'PASS');
    assert.equal(report.edge.cfCacheStatus, 'HIT');
    assert.equal(report.edge.stale, true);
    assert.match(report.warnings.join(' '), /cf-cache-status: HIT/);
  });

  it('PASA tras reintentar cuando la propagación aún sirve el build anterior', async () => {
    const local = await tempDir();
    const deployed = await tempDir();
    const stale = await tempDir();
    await writeBuild(local, { entry: 'index-NEWNEW11.js' });
    await writeBuild(deployed, { entry: 'index-NEWNEW11.js' });
    await writeBuild(stale, { entry: 'index-OLDOLD11.js' });

    const { report } = await verify(local, deployed, {
      attempts: 3,
      server: { staleRoot: stale, staleProbes: 1 },
    });
    assert.equal(report.result, 'PASS');
    assert.equal(report.attempts, 2);
  });

  it('FALLA sin falso PASS cuando el entorno nunca sirve el build esperado', async () => {
    const local = await tempDir();
    const deployed = await tempDir();
    const stale = await tempDir();
    await writeBuild(local, { entry: 'index-NEWNEW11.js' });
    await writeBuild(deployed, { entry: 'index-NEWNEW11.js' });
    await writeBuild(stale, { entry: 'index-OLDOLD11.js' });

    const { report } = await verify(local, deployed, {
      attempts: 3,
      server: { staleRoot: stale, staleProbes: 99 },
    });
    assert.equal(report.result, 'FAIL');
    assert.equal(report.attempts, 3);
  });

  it('consulta el origen con una URL con nonce en cada intento', async () => {
    const local = await tempDir();
    const deployed = await tempDir();
    await writeBuild(local);
    await writeBuild(deployed);

    const { server } = await verify(local, deployed);
    assert.ok(server.state.probeRequests > 0);
  });

  it('FALLA cuando el HTML del entorno responde 500', async () => {
    const local = await tempDir();
    await writeBuild(local);
    const server = http.createServer((request, response) => {
      response.writeHead(500, { 'content-type': 'text/html' });
      response.end('boom');
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const report = await verifyRelease({
        baseUrl: `http://127.0.0.1:${server.address().port}`,
        distDir: local,
        attempts: 1,
        delayMs: 0,
        timeoutMs: 5_000,
      });
      assert.equal(report.result, 'FAIL');
      assert.match(report.issues.join(' '), /respondió 500/);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('FALLA cuando falta /release.json y se exige un commit', async () => {
    const local = await tempDir();
    const deployed = await tempDir();
    await writeBuild(local);
    await writeBuild(deployed, { releaseFile: false });

    const { report } = await verify(local, deployed, { expectCommit: COMMIT });
    assert.equal(report.result, 'FAIL');
    const detail = report.issues.join(' ');
    assert.match(detail, /no sirve \/release\.json/);
    assert.match(detail, new RegExp(COMMIT));
  });

  it('FALLA cuando el marcador servido no declara commit y se exige uno', async () => {
    const local = await tempDir();
    const deployed = await tempDir();
    await writeBuild(local);
    await writeBuild(deployed);
    await writeFile(path.join(deployed, 'release.json'), JSON.stringify({ schema: 1 }));

    const { report } = await verify(local, deployed, { expectCommit: COMMIT });
    assert.equal(report.result, 'FAIL');
    assert.match(report.issues.join(' '), /no declara commit/);
  });

  it('mantiene el aviso legacy sin commit esperado (diagnóstico local)', async () => {
    const local = await tempDir();
    const deployed = await tempDir();
    await writeBuild(local);
    await writeBuild(deployed, { releaseFile: false });

    const { report } = await verify(local, deployed);
    assert.equal(report.result, 'PASS');
    assert.match(report.warnings.join(' '), /no sirve \/release\.json/);
  });

  it('FALLA si una fuente referenciada por el CSS no coincide', async () => {
    const local = await tempDir();
    const deployed = await tempDir();
    const css = 'body{color:#000}@font-face{font-family:x;src:url(./font-FFFF6666.woff2)}';
    await writeBuild(local, { cssSource: css, extraAssets: { 'font-FFFF6666.woff2': 'AAA' } });
    await writeBuild(deployed, { cssSource: css, extraAssets: { 'font-FFFF6666.woff2': 'BBB' } });

    const { report } = await verify(local, deployed);
    assert.equal(report.result, 'FAIL');
    assert.match(report.assetIssues.join(' '), /font-FFFF6666\.woff2 no coincide/);
  });

  it('FALLA si una imagen referenciada por el bundle no existe en el entorno', async () => {
    const local = await tempDir();
    const deployed = await tempDir();
    const entrySource = 'console.log("/assets/sprite-HHHH8888.png");';
    await writeBuild(local, { entrySource, extraAssets: { 'sprite-HHHH8888.png': 'PNG' } });
    await writeBuild(deployed, { entrySource });

    const { report } = await verify(local, deployed);
    assert.equal(report.result, 'FAIL');
    assert.match(report.assetIssues.join(' '), /sprite-HHHH8888\.png respondió 404/);
  });

  it('ignora fuentes externas y data: del CSS sin contarlas como assets', async () => {
    const local = await tempDir();
    const deployed = await tempDir();
    const css =
      '@font-face{src:url(https://fonts.example/x.woff2)}a{background:url(data:image/png;base64,AAAA)}';
    await writeBuild(local, { cssSource: css });
    await writeBuild(deployed, { cssSource: css });

    const { report } = await verify(local, deployed);
    assert.equal(report.result, 'PASS');
    assert.equal(report.assets, 0);
  });

  it('FALLA si solo CDN-Cache-Control permite reutilizar el HTML', async () => {
    const local = await tempDir();
    const deployed = await tempDir();
    await writeBuild(local);
    await writeBuild(deployed);

    const { report } = await verify(local, deployed, {
      attempts: 1,
      server: { cdnCacheControl: 'public, s-maxage=600' },
    });
    assert.equal(report.result, 'FAIL');
    assert.match(report.issues.join(' '), /CDN-Cache-Control: public, s-maxage=600/);
  });

  it('exige URL de entorno', async () => {
    const local = await tempDir();
    await writeBuild(local);
    await assert.rejects(() => verifyRelease({ baseUrl: '', distDir: local }), UsageError);
  });
});

describe('funciones auxiliares', () => {
  it('deduplica y ordena las referencias del HTML', () => {
    const html =
      '<script src="/assets/index-a.js"></script><link href="/assets/index-a.js"><link href="/assets/b.css">';
    assert.deepEqual(assetRefsFromHtml(html), ['/assets/b.css', '/assets/index-a.js']);
  });

  it('resuelve los imports relativos del bundle', () => {
    assert.deepEqual(chunkRefsFromBundle('import("./HomePage-x.js");import("./a.css");'), [
      '/assets/HomePage-x.js',
      '/assets/a.css',
    ]);
  });

  it('acepta revalidación y rechaza HTML cacheable', () => {
    assert.equal(htmlCacheRisk('public, max-age=0, must-revalidate'), null);
    assert.equal(htmlCacheRisk('no-cache'), null);
    assert.equal(htmlCacheRisk('no-store'), null);
    assert.match(htmlCacheRisk('public, max-age=600'), /max-age=600/);
    assert.match(htmlCacheRisk(''), /sin Cache-Control/);
  });

  it('considera s-maxage, private y CDN-Cache-Control', () => {
    assert.match(htmlCacheRisk('public, s-maxage=600'), /s-maxage=600/);
    assert.equal(htmlCacheRisk('private, max-age=600'), null);
    assert.match(
      htmlCacheRisk('public, max-age=0, must-revalidate', 'public, s-maxage=60'),
      /CDN-Cache-Control: public, s-maxage=60/,
    );
    assert.equal(htmlCacheRisk('no-store', 'no-store'), null);
  });

  it('resuelve las url() del CSS y descarta las externas', () => {
    const css = [
      'a{background:url(./sprite-1.png)}',
      'b{src:url("/assets/font-2.woff2")}',
      'c{src:url(https://cdn.example/x.woff2)}',
      'd{src:url(data:font/woff2;base64,AAA)}',
      'e{src:url(#fragmento)}',
    ].join('');
    assert.deepEqual(assetRefsFromCss(css), ['/assets/font-2.woff2', '/assets/sprite-1.png']);
  });
});
