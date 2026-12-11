import { createReadStream, existsSync, mkdirSync, readFileSync, copyFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin, ViteDevServer } from 'vite';

const HERE = dirname(fileURLToPath(import.meta.url));
const PACK_ROOT = resolve(HERE, 'asset-pack');
const LOCK_PATH = resolve(HERE, '../../tools/asset-integration/asset-pack.lock.json');

type Mode = 'off' | 'ui' | 'world' | 'all';
type PackRecord = { readonly category: string; readonly publicPath: string };

const UI_CATEGORIES = new Set([
  'brand/logo',
  'brand/logo-master',
  'ui/icon-app',
  'ui/icon-edificio',
  'ui/icon-hud',
  'ui/icon-estado',
  'ui/icon-master',
  'ui/component',
  'ui/component-meta',
]);
const WORLD_CATEGORIES = new Set(['tilesets/props', 'sprites/emotes', 'clima/viento']);

const MIME: Readonly<Record<string, string>> = {
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

function normalizeMode(value: string | undefined): Mode {
  const normalized = (value ?? '').trim().toLowerCase();
  return normalized === 'ui' || normalized === 'world' || normalized === 'all' ? normalized : 'off';
}

function isEnabled(record: PackRecord, mode: Mode): boolean {
  if (mode === 'all') return true;
  if (mode === 'ui') return UI_CATEGORIES.has(record.category);
  if (mode === 'world') return WORLD_CATEGORIES.has(record.category);
  return false;
}

function enabledRecords(
  lock: { assets: PackRecord[]; metadata: PackRecord[] },
  mode: Mode,
): PackRecord[] {
  return [...lock.assets, ...lock.metadata].filter((record) => isEnabled(record, mode));
}

function mimeFor(path: string): string {
  return MIME[extname(path)] ?? 'application/octet-stream';
}

function copyPack(outDir: string, records: readonly PackRecord[]): void {
  for (const record of records) {
    const relative = record.publicPath.replace(/^\/+/, '');
    const destination = join(outDir, relative);
    mkdirSync(dirname(destination), { recursive: true });
    copyFileSync(join(PACK_ROOT, relative), destination);
  }
}

type PackLock = { assets: PackRecord[]; metadata: PackRecord[] };

export function assetPackPlugin(): Plugin {
  let lock: PackLock | null = null;
  const readLock = (): PackLock => {
    lock ??= JSON.parse(readFileSync(LOCK_PATH, 'utf8')) as PackLock;
    return lock;
  };
  let mode = normalizeMode(process.env.VITE_ASSET_PACK);
  let outDir = resolve(HERE, 'dist');

  return {
    name: 'nemesis-asset-pack',
    configResolved(config) {
      mode = normalizeMode(process.env.VITE_ASSET_PACK);
      outDir = resolve(config.root, config.build.outDir);
    },
    configureServer(server: ViteDevServer) {
      if (mode === 'off') return;
      const devLock = readLock();
      server.middlewares.use((request, response, next) => {
        const pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
        if (!pathname.startsWith('/assets/') && !pathname.startsWith('/brand/')) {
          next();
          return;
        }
        const record = [...devLock.assets, ...devLock.metadata].find(
          (item) => item.publicPath === pathname,
        );
        if (record === undefined || !isEnabled(record, mode)) {
          next();
          return;
        }
        const file = resolve(PACK_ROOT, pathname.replace(/^\/+/, ''));
        if (!file.startsWith(PACK_ROOT) || !existsSync(file)) {
          next();
          return;
        }
        response.setHeader('content-type', mimeFor(file));
        response.setHeader('cache-control', 'no-store');
        createReadStream(file).pipe(response);
      });
    },
    transformIndexHtml(html) {
      if (!isEnabled({ category: 'brand/logo', publicPath: '' }, mode)) return html;
      return [
        {
          tag: 'link',
          attrs: {
            rel: 'icon',
            type: 'image/svg+xml',
            href: '/brand/logos/masters/nemesis-cuba-isotipo.svg',
          },
          injectTo: 'head',
        },
      ];
    },
    closeBundle() {
      if (mode === 'off') return;
      copyPack(outDir, enabledRecords(readLock(), mode));
    },
  };
}
