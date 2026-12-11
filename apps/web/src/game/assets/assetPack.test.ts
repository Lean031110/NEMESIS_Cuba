// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ASSET_CONSUMERS,
  ASSET_PACK,
  ASSETS_BY_CATEGORY,
  categoryOf,
  isCategoryEnabled,
  normalizeMode,
} from './assetPack';
import { BrandMark } from './BrandMark';
import type { PackAsset } from './types';
import { NineSliceFrame } from './NineSliceFrame';
import { PackIcon } from './PackIcon';
import {
  disposeAssetCategory,
  disposePackAsset,
  loadAssetCategory,
  loadPackAsset,
  resetAssetPackCacheForTests,
  sha256Hex,
  verifyAssetBytes,
} from './loadPack';

const EXCLUDED = ['UI-MISC-025', 'UI-MISC-026', 'UI-MISC-027', 'UI-MISC-028'];
const PACK_ROOT = existsSync(join(process.cwd(), 'apps/web/asset-pack'))
  ? join(process.cwd(), 'apps/web/asset-pack')
  : join(process.cwd(), 'asset-pack');

function publicBytes(path: string): Uint8Array {
  return new Uint8Array(readFileSync(join(PACK_ROOT, path.replace(/^\//, ''))));
}

function stubRevokeObjectURL(): void {
  if (typeof URL.revokeObjectURL === 'function') {
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    return;
  }
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    writable: true,
    value: () => undefined,
  });
}

afterEach(() => {
  cleanup();
  resetAssetPackCacheForTests();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('catálogo de assets', () => {
  it('separa 313 visuales y 8 metadatos, sin los NEM rechazados', () => {
    expect(ASSET_PACK.assets).toHaveLength(313);
    expect(ASSET_PACK.metadata).toHaveLength(8);
    expect(ASSET_PACK.totals).toMatchObject({
      visual: 313,
      metadata: 8,
      files: 321,
      bytes: 119_477,
    });
    for (const id of EXCLUDED) {
      expect(ASSET_PACK.assets.some((asset) => asset.id === id)).toBe(false);
      expect(ASSET_PACK.metadata.some((metadata) => metadata.id === id)).toBe(false);
    }
  });

  it('falla de forma explícita ante una categoría desconocida', () => {
    expect(() => categoryOf({ category: 'categoria/nueva' } as PackAsset)).toThrow(
      'Categoría de asset desconocida',
    );
  });

  it('reparte las categorías de consumo sin mezclar metadatos con imágenes', () => {
    expect(ASSETS_BY_CATEGORY['ui-icons']).toHaveLength(260);
    expect(ASSETS_BY_CATEGORY['nine-slice']).toHaveLength(41);
    expect(ASSETS_BY_CATEGORY.props).toHaveLength(6);
    expect(ASSETS_BY_CATEGORY.emotes).toHaveLength(2);
    expect(ASSETS_BY_CATEGORY.wind).toHaveLength(1);
    expect(ASSETS_BY_CATEGORY.brand).toHaveLength(3);
    for (const asset of ASSET_PACK.assets) {
      expect(['image', 'sprite-sheet']).toContain(asset.kind);
      expect(categoryOf(asset)).toBeDefined();
    }
    for (const metadata of ASSET_PACK.metadata) {
      expect(metadata.kind).not.toBe('image');
    }
  });

  it('todos los recursos tienen un consumidor de categoría declarado', () => {
    const categories = Object.keys(ASSETS_BY_CATEGORY) as Array<keyof typeof ASSETS_BY_CATEGORY>;
    const total = categories.reduce(
      (sum, category) => sum + ASSETS_BY_CATEGORY[category].length,
      0,
    );
    expect(total).toBe(313);
    for (const category of categories) {
      expect(ASSET_CONSUMERS[category].length).toBeGreaterThan(0);
    }
    expect(ASSET_CONSUMERS['ui-icons']).toContain('PackIcon');
    expect(ASSET_CONSUMERS['nine-slice']).toContain('NineSliceFrame');
    expect(ASSET_CONSUMERS.props).toContain('drawApprovedProps');
    expect(ASSET_CONSUMERS.emotes).toContain('registerEmoteTextures');
    expect(ASSET_CONSUMERS.wind).toContain('registerWind');
    expect(ASSET_CONSUMERS.brand).toContain('BrandMark');
  });

  it('solo enciende categorías por flag explícito', () => {
    expect(normalizeMode(undefined)).toBe('off');
    expect(normalizeMode('ALL')).toBe('all');
    expect(isCategoryEnabled('ui-icons', 'off')).toBe(false);
    expect(isCategoryEnabled('ui-icons', 'ui')).toBe(true);
    expect(isCategoryEnabled('props', 'ui')).toBe(false);
    expect(isCategoryEnabled('props', 'world')).toBe(true);
    expect(isCategoryEnabled('brand', 'world')).toBe(false);
    expect(isCategoryEnabled('wind', 'all')).toBe(true);
  });
});

describe('carga verificada', () => {
  it('calcula SHA-256 y rechaza bytes alterados', async () => {
    const bytes = new TextEncoder().encode('abc');
    expect(await sha256Hex(bytes)).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    await expect(
      verifyAssetBytes({ id: 'x', path: '/x', sha256: '0'.repeat(64), bytes: 3 }, bytes),
    ).rejects.toThrow('hash');
  });

  it('carga el viento con fetch real, hash real y sidecar JSON', async () => {
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const path = String(input);
      return new Response(publicBytes(path).buffer as ArrayBuffer, { status: 200 });
    }) as typeof fetch;
    const decode = async (): Promise<{ image: HTMLImageElement; objectUrl: string }> => ({
      image: document.createElement('img'),
      objectUrl: 'blob:test',
    });
    stubRevokeObjectURL();
    const result = await loadAssetCategory('wind', { fetchImpl, decode });
    expect(result.ok).toBe(true);
    expect(result.assets.has('clm2-005')).toBe(true);
    expect(result.metadata.has('clm2-006')).toBe(true);
    expect(result.failures).toHaveLength(0);
    expect(await loadAssetCategory('wind', { fetchImpl, decode })).toBe(result);
    disposeAssetCategory('wind');
  });

  it('carga un solo icono por ID, sin bajar los 260', async () => {
    const requested: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const path = String(input);
      requested.push(path);
      return new Response(publicBytes(path).buffer as ArrayBuffer, { status: 200 });
    }) as typeof fetch;
    const decode = async (): Promise<{ image: HTMLImageElement; objectUrl: string }> => ({
      image: document.createElement('img'),
      objectUrl: 'blob:single',
    });
    stubRevokeObjectURL();
    const loaded = await loadPackAsset('ui-app-054', { fetchImpl, decode });
    expect(loaded?.asset.id).toBe('UI-APP-054');
    expect(requested).toHaveLength(1);
    expect(await loadPackAsset('ui-app-054', { fetchImpl, decode })).toBe(loaded);
    expect(await loadPackAsset('NO-EXISTE', { fetchImpl, decode })).toBeNull();
    disposePackAsset('ui-app-054');
  });

  it('reintenta solo los recursos fallidos sin volver a bajar los correctos', async () => {
    const requested: string[] = [];
    let offline = true;
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const path = String(input);
      requested.push(path);
      if (offline && path.includes('hoja-viento-sheet.png')) {
        return new Response(null, { status: 503 });
      }
      return new Response(publicBytes(path).buffer as ArrayBuffer, { status: 200 });
    }) as typeof fetch;
    const decode = async (): Promise<{ image: HTMLImageElement; objectUrl: string }> => ({
      image: document.createElement('img'),
      objectUrl: 'blob:test',
    });
    stubRevokeObjectURL();
    const first = await loadAssetCategory('wind', { fetchImpl, decode });
    expect(first.ok).toBe(false);
    expect(first.failures.map((failure) => failure.id)).toEqual(['CLM2-005']);
    requested.length = 0;
    offline = false;
    const second = await loadAssetCategory('wind', { fetchImpl, decode });
    expect(second.ok).toBe(true);
    expect(second.assets.has('clm2-005')).toBe(true);
    expect(requested).toHaveLength(1);
    expect(requested[0]).toContain('hoja-viento-sheet.png');
    disposeAssetCategory('wind');
  });

  it('si un byte falla, conserva el resto y reporta el fallo', async () => {
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const path = String(input);
      const bytes = publicBytes(path);
      if (path.includes('hoja-viento-sheet.png')) bytes[0] = (bytes[0] ?? 0) ^ 0xff;
      return new Response(bytes.buffer as ArrayBuffer, { status: 200 });
    }) as typeof fetch;
    const decode = async (): Promise<{ image: HTMLImageElement; objectUrl: string }> => ({
      image: document.createElement('img'),
      objectUrl: 'blob:test',
    });
    stubRevokeObjectURL();
    const result = await loadAssetCategory('wind', { fetchImpl, decode });
    expect(result.ok).toBe(false);
    expect(result.assets.size).toBe(0);
    expect(result.metadata.has('clm2-006')).toBe(true);
    expect(result.failures[0]?.id).toBe('CLM2-005');
    expect(result.warnings[0]).toContain('fallback');
  });
});

describe('componentes con fallback', () => {
  it('PackIcon mantiene el glifo si el flag está apagado', () => {
    render(createElement(PackIcon, { assetId: 'ui-app-001', fallback: '⌂' }));
    expect(screen.getByText('⌂')).toBeTruthy();
  });

  it('NineSliceFrame no aplica el marco si el hash del recurso falla', async () => {
    vi.stubEnv('VITE_ASSET_PACK', 'all');
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
      const bytes = publicBytes(String(input));
      bytes[0] = (bytes[0] ?? 0) ^ 0xff;
      return new Response(bytes.buffer as ArrayBuffer, { status: 200 });
    });
    stubRevokeObjectURL();
    render(createElement(NineSliceFrame, { assetId: 'ui-kit-048' }, 'panel'));
    await waitFor(() => {
      expect(screen.getByText('panel').className).not.toContain('ns-frame--loaded');
    });
    expect(screen.getByText('panel').getAttribute('data-ns-asset')).toBeNull();
  });

  it('NineSliceFrame usa el objectUrl verificado cuando el hash coincide', async () => {
    vi.stubEnv('VITE_ASSET_PACK', 'all');
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
      return new Response(publicBytes(String(input)).buffer as ArrayBuffer, { status: 200 });
    });
    stubRevokeObjectURL();
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: () => 'blob:verified',
    });
    Object.defineProperty(HTMLImageElement.prototype, 'decode', {
      configurable: true,
      writable: true,
      value: () => Promise.resolve(),
    });
    render(createElement(NineSliceFrame, { assetId: 'ui-kit-048' }, 'panel'));
    await waitFor(() => {
      expect(screen.getByText('panel').className).toContain('ns-frame--loaded');
    });
    const panel = screen.getByText('panel');
    expect(panel.getAttribute('data-ns-asset')).toBe('ui-kit-048');
    expect(panel.style.getPropertyValue('--ns-source')).toContain('blob:verified');
  });

  it('NineSliceFrame conserva el contenido y no pinta borde sin asset', () => {
    render(createElement(NineSliceFrame, { assetId: 'ui-kit-048' }, 'panel'));
    const panel = screen.getByText('panel');
    expect(panel.className).toContain('ns-frame');
    expect(panel.className).not.toContain('ns-frame--loaded');
    expect(panel.getAttribute('data-ns-asset')).toBeNull();
  });

  it('BrandMark cae al nombre textual y no inventa un logo', () => {
    render(createElement(BrandMark));
    expect(screen.getByRole('img', { name: 'NÉMESIS CUBA' })).toBeTruthy();
  });
});
