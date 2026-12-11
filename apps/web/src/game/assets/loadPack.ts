import {
  ASSETS_BY_CATEGORY,
  ASSETS_BY_ID,
  METADATA_BY_CATEGORY,
  type AssetCategory,
} from './assetPack';
import type { PackAsset, PackMetadata } from './types';

export interface LoadedAsset {
  readonly asset: PackAsset;
  readonly objectUrl: string;
  readonly image: HTMLImageElement;
}

export interface LoadedMetadata {
  readonly metadata: PackMetadata;
  readonly data: unknown;
}

export interface AssetFailure {
  readonly id: string;
  readonly path: string;
  readonly message: string;
}

export interface CategoryLoadResult {
  readonly category: AssetCategory;
  readonly assets: ReadonlyMap<string, LoadedAsset>;
  readonly metadata: ReadonlyMap<string, LoadedMetadata>;
  readonly failures: readonly AssetFailure[];
  readonly warnings: readonly string[];
  readonly ok: boolean;
}

interface DecodedImage {
  readonly image: HTMLImageElement;
  readonly objectUrl: string;
}

export interface LoadPackOptions {
  readonly fetchImpl?: typeof fetch;
  readonly decode?: (bytes: Uint8Array, mime: string) => Promise<DecodedImage>;
}

const cache = new Map<AssetCategory, CategoryLoadResult>();
const categoryPromises = new Map<AssetCategory, Promise<CategoryLoadResult>>();
const retryPromises = new Map<AssetCategory, Promise<CategoryLoadResult>>();
const assetCache = new Map<string, Promise<LoadedAsset | null>>();
const warned = new Set<string>();

function mimeFor(path: string): string {
  if (path.endsWith('.svg')) return 'image/svg+xml';
  if (path.endsWith('.png')) return 'image/png';
  if (path.endsWith('.json')) return 'application/json';
  return 'application/octet-stream';
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  if (globalThis.crypto?.subtle === undefined) {
    throw new Error('crypto.subtle no está disponible para verificar el asset pack');
  }
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes as unknown as BufferSource);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function verifyAssetBytes(
  asset: Pick<PackAsset, 'id' | 'path' | 'sha256' | 'bytes'>,
  bytes: Uint8Array,
): Promise<void> {
  if (bytes.byteLength !== asset.bytes) {
    throw new Error(`${asset.id}: tamaño ${bytes.byteLength} != ${asset.bytes}`);
  }
  const digest = await sha256Hex(bytes);
  if (digest !== asset.sha256) {
    throw new Error(`${asset.id}: hash ${digest} != ${asset.sha256}`);
  }
}

async function decodeBrowserImage(bytes: Uint8Array, mime: string): Promise<DecodedImage> {
  const blob = new Blob([bytes as unknown as BlobPart], { type: mime });
  const objectUrl = URL.createObjectURL(blob);
  const image = new Image();
  image.decoding = 'async';
  image.src = objectUrl;
  try {
    await image.decode();
    return { image, objectUrl };
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
}

async function fetchBytes(
  fetchImpl: typeof fetch,
  asset: Pick<PackAsset, 'id' | 'path'>,
): Promise<Uint8Array> {
  const response = await fetchImpl(asset.path, { cache: 'no-cache' });
  if (!response.ok) {
    throw new Error(`${asset.id}: HTTP ${response.status} en ${asset.path}`);
  }
  return new Uint8Array(await response.arrayBuffer());
}

async function loadAsset(asset: PackAsset, options: LoadPackOptions): Promise<LoadedAsset> {
  const bytes = await fetchBytes(options.fetchImpl ?? fetch, asset);
  await verifyAssetBytes(asset, bytes);
  const decoded = await (options.decode ?? decodeBrowserImage)(bytes, mimeFor(asset.path));
  return { asset, objectUrl: decoded.objectUrl, image: decoded.image };
}

async function loadMetadata(
  metadata: PackMetadata,
  options: LoadPackOptions,
): Promise<LoadedMetadata> {
  const bytes = await fetchBytes(options.fetchImpl ?? fetch, metadata);
  if (bytes.byteLength !== metadata.bytes) {
    throw new Error(`${metadata.id}: tamaño ${bytes.byteLength} != ${metadata.bytes}`);
  }
  const digest = await sha256Hex(bytes);
  if (digest !== metadata.sha256) {
    throw new Error(`${metadata.id}: hash ${digest} != ${metadata.sha256}`);
  }
  const data: unknown = JSON.parse(new TextDecoder().decode(bytes));
  return { metadata, data };
}

function warningOnce(message: string): void {
  if (warned.has(message)) return;
  warned.add(message);
  console.warn(`[asset-pack] ${message}`);
}

async function loadCategory(
  category: AssetCategory,
  options: LoadPackOptions,
): Promise<CategoryLoadResult> {
  const assetRecords = ASSETS_BY_CATEGORY[category];
  const metadataRecords = METADATA_BY_CATEGORY[category];
  const failures: AssetFailure[] = [];
  const warnings: string[] = [];
  const assets = new Map<string, LoadedAsset>();
  const metadata = new Map<string, LoadedMetadata>();

  const results = await Promise.allSettled([
    ...assetRecords.map((asset) => loadAsset(asset, options)),
    ...metadataRecords.map((record) => loadMetadata(record, options)),
  ]);

  results.forEach((result, index) => {
    if (result.status === 'fulfilled') {
      if ('asset' in result.value) assets.set(result.value.asset.assetId, result.value);
      else metadata.set(result.value.metadata.metadataId, result.value);
      return;
    }
    const record =
      index < assetRecords.length
        ? assetRecords[index]
        : metadataRecords[index - assetRecords.length];
    const failure: AssetFailure = {
      id: record?.id ?? `índice-${index}`,
      path: record?.path ?? '',
      message: result.reason instanceof Error ? result.reason.message : String(result.reason),
    };
    failures.push(failure);
    const warning = `${failure.id}: ${failure.message}; se usa fallback`;
    warnings.push(warning);
    warningOnce(warning);
  });

  return {
    category,
    assets,
    metadata,
    failures,
    warnings,
    ok: failures.length === 0,
  };
}

function retryCategoryFailures(
  cached: CategoryLoadResult,
  options: LoadPackOptions,
): Promise<CategoryLoadResult> {
  const failed = new Set(cached.failures.map((failure) => failure.id));
  const assetRecords = ASSETS_BY_CATEGORY[cached.category].filter((asset) => failed.has(asset.id));
  const metadataRecords = METADATA_BY_CATEGORY[cached.category].filter((metadata) =>
    failed.has(metadata.id),
  );
  if (assetRecords.length === 0 && metadataRecords.length === 0) {
    return Promise.resolve(cached);
  }
  const pending = retryPromises.get(cached.category);
  if (pending !== undefined) return pending;
  const promise = Promise.allSettled([
    ...assetRecords.map((asset) => loadAsset(asset, options)),
    ...metadataRecords.map((record) => loadMetadata(record, options)),
  ])
    .then((results) => {
      const assets = new Map(cached.assets);
      const metadata = new Map(cached.metadata);
      const failures: AssetFailure[] = [];
      const warnings: string[] = [];
      results.forEach((result, index) => {
        if (result.status === 'fulfilled') {
          if ('asset' in result.value) assets.set(result.value.asset.assetId, result.value);
          else metadata.set(result.value.metadata.metadataId, result.value);
          return;
        }
        const record =
          index < assetRecords.length
            ? assetRecords[index]
            : metadataRecords[index - assetRecords.length];
        const failure: AssetFailure = {
          id: record?.id ?? `índice-${index}`,
          path: record?.path ?? '',
          message: result.reason instanceof Error ? result.reason.message : String(result.reason),
        };
        failures.push(failure);
        const warning = `${failure.id}: ${failure.message}; se usa fallback`;
        warnings.push(warning);
        warningOnce(warning);
      });
      const next: CategoryLoadResult = {
        ...cached,
        assets,
        metadata,
        failures,
        warnings,
        ok: failures.length === 0,
      };
      cache.set(cached.category, next);
      return next;
    })
    .finally(() => {
      retryPromises.delete(cached.category);
    });
  retryPromises.set(cached.category, promise);
  return promise;
}

export function loadAssetCategory(
  category: AssetCategory,
  options: LoadPackOptions = {},
): Promise<CategoryLoadResult> {
  const cached = cache.get(category);
  if (cached !== undefined) {
    return cached.failures.length === 0
      ? Promise.resolve(cached)
      : retryCategoryFailures(cached, options);
  }
  const pending = categoryPromises.get(category);
  if (pending !== undefined) return pending;
  const promise = loadCategory(category, options)
    .then((result) => {
      cache.set(category, result);
      return result;
    })
    .catch((error: unknown) => {
      categoryPromises.delete(category);
      throw error;
    })
    .finally(() => {
      categoryPromises.delete(category);
    });
  categoryPromises.set(category, promise);
  return promise;
}

export function loadPackAsset(
  assetId: string,
  options: LoadPackOptions = {},
): Promise<LoadedAsset | null> {
  const cached = assetCache.get(assetId);
  if (cached !== undefined) return cached;
  const record = ASSETS_BY_ID.get(assetId);
  if (record === undefined) return Promise.resolve(null);
  const promise = loadAsset(record, options).catch((error: unknown) => {
    assetCache.delete(assetId);
    const message = error instanceof Error ? error.message : String(error);
    warningOnce(`${assetId}: ${message}; se usa fallback`);
    return null;
  });
  assetCache.set(assetId, promise);
  return promise;
}

export function disposePackAsset(assetId: string): void {
  const cached = assetCache.get(assetId);
  assetCache.delete(assetId);
  void cached?.then((loaded) => {
    if (loaded !== null) URL.revokeObjectURL(loaded.objectUrl);
  });
}

export function disposeAssetCategory(category: AssetCategory): void {
  const cached = cache.get(category);
  cache.delete(category);
  retryPromises.delete(category);
  if (cached !== undefined) {
    for (const loaded of cached.assets.values()) URL.revokeObjectURL(loaded.objectUrl);
  }
  const pending = categoryPromises.get(category);
  categoryPromises.delete(category);
  void pending?.then((result) => {
    for (const loaded of result.assets.values()) URL.revokeObjectURL(loaded.objectUrl);
  });
}

export function resetAssetPackCacheForTests(): void {
  for (const category of new Set([...cache.keys(), ...categoryPromises.keys()])) {
    disposeAssetCategory(category);
  }
  for (const assetId of assetCache.keys()) disposePackAsset(assetId);
  cache.clear();
  categoryPromises.clear();
  retryPromises.clear();
  assetCache.clear();
  warned.clear();
}
