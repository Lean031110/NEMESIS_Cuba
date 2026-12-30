#!/usr/bin/env node
/**
 * Comprueba que el entorno publicado sirve exactamente el build local.
 *
 * El smoke por rutas y códigos HTTP no distingue un despliegue correcto de uno
 * que nunca publicó el artefacto: durante cinco días staging respondió 200 con
 * un `index.html` anterior. Esta comprobación compara la identidad del
 * contenido: los bundles referenciados por el HTML, los chunks que esos
 * bundles importan y el marcador `release.json`.
 *
 * Las lecturas usan una URL con nonce para obtener la copia del origen aunque
 * el borde tenga HTML cacheado. No purga caché ni salta autenticación: solo
 * pide una URL nueva con GET anónimo. La copia cacheada del borde se consulta
 * aparte y se reporta como aviso, sin convertirla en falso fallo.
 */
import { createHash, randomBytes } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..', '..');

const HTML_ASSET_REF = /\/assets\/[A-Za-z0-9._-]+\.(?:js|css)/g;
const BUNDLE_CHUNK_REF = /\.\/([A-Za-z0-9._-]+\.(?:js|css))/g;
const PROBE_PARAM = 'nemesis_release_probe';

export class UsageError extends Error {}

// Orden por unidad de código: estable entre locales y plataformas.
const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export function assetRefsFromHtml(html) {
  return [...new Set(html.match(HTML_ASSET_REF) ?? [])].sort(byName);
}

export function chunkRefsFromBundle(source) {
  return [
    ...new Set([...source.matchAll(BUNDLE_CHUNK_REF)].map((match) => `/assets/${match[1]}`)),
  ].sort(byName);
}

/** Devuelve el motivo si el `Cache-Control` permite reutilizar HTML sin revalidar. */
export function htmlCacheRisk(header) {
  if (typeof header !== 'string' || header.trim() === '') {
    return 'sin Cache-Control explícito';
  }
  const directives = header
    .toLowerCase()
    .split(',')
    .map((item) => item.trim());
  if (directives.some((item) => item === 'no-store' || item === 'no-cache')) return null;
  const maxAge = directives.find((item) => item.startsWith('max-age='));
  if (maxAge === undefined) return null;
  const seconds = Number.parseInt(maxAge.slice('max-age='.length), 10);
  if (!Number.isFinite(seconds)) return null;
  return seconds > 0 ? `Cache-Control: ${header}` : null;
}

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

async function readOptionalFile(file) {
  try {
    const info = await stat(file);
    if (!info.isFile()) return null;
    return await readFile(file);
  } catch {
    return null;
  }
}

/**
 * Lee el build local y resuelve la lista cerrada de archivos que debe servir
 * el entorno: entradas del HTML y chunks importados por esas entradas.
 */
export async function readLocalBuild(distDir) {
  const indexFile = path.join(distDir, 'index.html');
  const html = await readOptionalFile(indexFile);
  if (html === null) {
    throw new UsageError(
      `No existe ${path.relative(process.cwd(), indexFile)}: ejecuta el build antes de verificar.`,
    );
  }
  const entries = assetRefsFromHtml(html.toString('utf8'));
  if (entries.length === 0) {
    throw new UsageError(
      `${path.relative(process.cwd(), indexFile)} no referencia ningún archivo de /assets/.`,
    );
  }

  const files = new Map();
  for (const ref of entries) {
    const buffer = await readOptionalFile(path.join(distDir, ref));
    if (buffer === null) {
      throw new UsageError(
        `El HTML referencia ${ref} pero el build no lo contiene: build incompleto.`,
      );
    }
    files.set(ref, { sha256: sha256(buffer), bytes: buffer.length });
  }

  const chunks = new Set();
  for (const ref of entries) {
    if (!ref.endsWith('.js')) continue;
    const source = await readFile(path.join(distDir, ref), 'utf8');
    for (const chunk of chunkRefsFromBundle(source)) {
      const buffer = await readOptionalFile(path.join(distDir, chunk));
      // Una cadena `./x.js` que no existe en el build no es un import real.
      if (buffer === null) continue;
      chunks.add(chunk);
      files.set(chunk, { sha256: sha256(buffer), bytes: buffer.length });
    }
  }

  let release = null;
  const releaseBuffer = await readOptionalFile(path.join(distDir, 'release.json'));
  if (releaseBuffer !== null) {
    try {
      release = JSON.parse(releaseBuffer.toString('utf8'));
    } catch {
      throw new UsageError('apps/web/dist/release.json no es JSON válido.');
    }
  }

  return { entries, chunks: [...chunks].sort(byName), files, release };
}

function probeUrl(base, pathname, nonce) {
  const url = new URL(pathname, base);
  url.searchParams.set(PROBE_PARAM, nonce);
  return url.toString();
}

function fetchProbe(fetchImpl, url, timeoutMs) {
  return fetchImpl(url, {
    headers: { 'cache-control': 'no-cache', pragma: 'no-cache' },
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
  });
}

function describeMismatch(expected, served) {
  const missing = expected.filter((ref) => !served.includes(ref));
  const extra = served.filter((ref) => !expected.includes(ref));
  const parts = [];
  if (missing.length > 0) parts.push(`falta ${missing.join(', ')}`);
  if (extra.length > 0) parts.push(`sobra ${extra.join(', ')}`);
  return parts.join('; ');
}

async function inspectOnce({ baseUrl, build, expectCommit, fetchImpl, timeoutMs }) {
  const nonce = randomBytes(8).toString('hex');
  const issues = [];
  const assetIssues = [];
  const warnings = [];

  const htmlResponse = await fetchProbe(fetchImpl, probeUrl(baseUrl, '/', nonce), timeoutMs);
  if (!htmlResponse.ok) {
    return {
      issues: [`El HTML del entorno respondió ${htmlResponse.status} en /.`],
      assetIssues,
      warnings,
    };
  }
  const html = await htmlResponse.text();
  const servedEntries = assetRefsFromHtml(html);
  if (servedEntries.length === 0) {
    return {
      issues: [
        'El HTML servido no referencia ningún archivo de /assets/: no se puede acreditar el release.',
      ],
      assetIssues,
      warnings,
    };
  }

  const risk = htmlCacheRisk(htmlResponse.headers.get('cache-control'));
  if (risk !== null) {
    issues.push(
      `El HTML se puede reutilizar sin revalidar (${risk}); un despliegue nuevo quedaría oculto.`,
    );
  }

  const mismatch = describeMismatch(build.entries, servedEntries);
  if (mismatch !== '') {
    issues.push(
      `El entorno sirve otro build: ${mismatch}. ` +
        `Esperado [${build.entries.join(', ')}], servido [${servedEntries.join(', ')}].`,
    );
  }

  const releaseResponse = await fetchProbe(
    fetchImpl,
    probeUrl(baseUrl, '/release.json', nonce),
    timeoutMs,
  );
  const releaseType = releaseResponse.headers.get('content-type') ?? '';
  if (releaseResponse.ok && releaseType.includes('json')) {
    let servedRelease = null;
    try {
      servedRelease = JSON.parse(await releaseResponse.text());
    } catch {
      issues.push('El entorno sirve /release.json ilegible.');
    }
    if (servedRelease !== null) {
      const servedCommit = servedRelease.commit ?? null;
      if (servedCommit === null) {
        warnings.push('El marcador de release servido no declara commit.');
      } else if (expectCommit !== null && servedCommit !== expectCommit) {
        issues.push(
          `El entorno sirve el commit ${servedCommit} y se esperaba ${expectCommit}: despliegue obsoleto.`,
        );
      }
    }
  } else {
    warnings.push(
      'El entorno no sirve /release.json: el despliegue es anterior al marcador de release.',
    );
  }

  // Con entradas distintas el desfase ya está acreditado; comprobar chunk a
  // chunk solo añadiría ruido al diagnóstico.
  const expectedFiles = mismatch === '' ? build.files : new Map();

  for (const [ref, local] of expectedFiles) {
    const response = await fetchProbe(fetchImpl, probeUrl(baseUrl, ref, nonce), timeoutMs);
    if (!response.ok) {
      assetIssues.push(`${ref} respondió ${response.status}: el bundle publicado está incompleto.`);
      continue;
    }
    const body = Buffer.from(await response.arrayBuffer());
    const served = sha256(body);
    if (served !== local.sha256) {
      const type = response.headers.get('content-type') ?? '';
      const hint = type.includes('text/html')
        ? ' (devolvió HTML en lugar del archivo: el entorno no tiene ese asset y aplicó el fallback SPA)'
        : '';
      assetIssues.push(
        `${ref} no coincide con el build local${hint}: ${served.slice(0, 12)} ≠ ${local.sha256.slice(0, 12)}.`,
      );
    }
  }

  return { issues, assetIssues, warnings };
}

async function readEdgeState({ baseUrl, build, fetchImpl, timeoutMs }) {
  try {
    const response = await fetchImpl(new URL('/', baseUrl).toString(), {
      headers: { 'cache-control': 'no-cache' },
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
    });
    const html = await response.text();
    const servedEntries = assetRefsFromHtml(html);
    return {
      status: response.status,
      cfCacheStatus: response.headers.get('cf-cache-status'),
      stale: describeMismatch(build.entries, servedEntries) !== '',
      servedEntries,
    };
  } catch (error) {
    return { status: null, cfCacheStatus: null, stale: null, error: String(error) };
  }
}

/**
 * Verifica el release con reintentos. Devuelve PASS solo cuando el origen
 * sirve el build esperado, byte a byte; un HTML cacheado en el borde no
 * produce ni un falso PASS ni un falso fallo.
 */
export async function verifyRelease({
  baseUrl,
  distDir,
  expectCommit = null,
  attempts = 6,
  delayMs = 5_000,
  timeoutMs = 20_000,
  fetchImpl = fetch,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  log = () => {},
}) {
  if (typeof baseUrl !== 'string' || baseUrl.trim() === '') {
    throw new UsageError('Falta la URL del entorno (--base-url o RELEASE_BASE_URL).');
  }
  const base = new URL(baseUrl);
  if (base.protocol !== 'https:' && base.protocol !== 'http:') {
    throw new UsageError(`URL no soportada: ${baseUrl}`);
  }
  const build = await readLocalBuild(distDir);

  let last = { issues: ['No se ejecutó ninguna comprobación.'], assetIssues: [], warnings: [] };
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    last = await inspectOnce({
      baseUrl: base.toString(),
      build,
      expectCommit,
      fetchImpl,
      timeoutMs,
    });
    if (last.issues.length === 0 && last.assetIssues.length === 0) {
      const edge = await readEdgeState({
        baseUrl: base.toString(),
        build,
        fetchImpl,
        timeoutMs,
      });
      const warnings = [...last.warnings];
      if (edge.stale === true) {
        warnings.push(
          `El borde aún entrega HTML anterior (cf-cache-status: ${edge.cfCacheStatus ?? 'desconocido'}); ` +
            'el origen ya sirve el build esperado y el HTML debe revalidarse.',
        );
      }
      return {
        result: 'PASS',
        base: base.origin,
        attempts: attempt,
        entries: build.entries,
        chunks: build.chunks.length,
        commit: build.release?.commit ?? null,
        expectCommit,
        warnings,
        edge,
      };
    }
    log(`Intento ${attempt}/${attempts}: ${[...last.issues, ...last.assetIssues].join(' ')}`);
    if (attempt < attempts) await sleep(delayMs);
  }

  return {
    result: 'FAIL',
    base: base.origin,
    attempts,
    entries: build.entries,
    chunks: build.chunks.length,
    commit: build.release?.commit ?? null,
    expectCommit,
    issues: last.issues,
    assetIssues: last.assetIssues,
    warnings: last.warnings,
  };
}

function parseArgs(argv) {
  const options = {
    baseUrl: process.env['RELEASE_BASE_URL'] ?? '',
    distDir: path.join(REPO_ROOT, 'apps', 'web', 'dist'),
    expectCommit: process.env['GITHUB_SHA'] ?? null,
    attempts: 6,
    delayMs: 5_000,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--base-url') {
      options.baseUrl = argv[index + 1];
      index += 1;
    } else if (arg === '--dist') {
      options.distDir = path.resolve(argv[index + 1]);
      index += 1;
    } else if (arg === '--expect-commit') {
      options.expectCommit = argv[index + 1];
      index += 1;
    } else if (arg === '--attempts') {
      options.attempts = Number.parseInt(argv[index + 1], 10);
      index += 1;
    } else if (arg === '--delay-ms') {
      options.delayMs = Number.parseInt(argv[index + 1], 10);
      index += 1;
    } else {
      throw new UsageError(`Argumento desconocido: ${arg}`);
    }
  }
  return options;
}

function annotate(level, message) {
  if (process.env['GITHUB_ACTIONS'] === 'true') console.log(`::${level}::${message}`);
}

async function main() {
  try {
    const options = parseArgs(process.argv.slice(2));
    if (!Number.isInteger(options.attempts) || options.attempts < 1) {
      throw new UsageError('--attempts debe ser un entero mayor que cero.');
    }
    const report = await verifyRelease({ ...options, log: (message) => console.log(message) });
    for (const warning of report.warnings ?? []) {
      console.log(`AVISO: ${warning}`);
      annotate('warning', warning);
    }
    if (report.result === 'PASS') {
      const commit = report.expectCommit ?? report.commit ?? 'sin commit declarado';
      const message = `Release verificado en ${report.base}: ${report.entries.join(', ')} (${report.chunks} chunks, ${commit}).`;
      console.log(message);
      annotate('notice', message);
      console.log(JSON.stringify(report));
      return;
    }
    for (const issue of report.issues) {
      console.error(`ERROR: ${issue}`);
      annotate('error', issue);
    }
    if (report.assetIssues.length > 0) {
      const shown = report.assetIssues.slice(0, 5);
      for (const issue of shown) console.error(`ERROR: ${issue}`);
      const rest = report.assetIssues.length - shown.length;
      const summary = `${report.assetIssues.length} archivo(s) del build no se sirven correctamente${rest > 0 ? `; ${rest} más en el informe` : ''}.`;
      console.error(`ERROR: ${summary}`);
      annotate('error', `${summary} ${shown[0]}`);
    }
    console.log(JSON.stringify(report));
    process.exitCode = 1;
  } catch (error) {
    if (error instanceof UsageError) {
      console.error(`ERROR: ${error.message}`);
      annotate('error', error.message);
      process.exitCode = 2;
      return;
    }
    throw error;
  }
}

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  await main();
}
