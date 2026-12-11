import packJson from './pack.generated.json';
import type { AssetCategory, AssetPackMode, PackAsset, PackManifest, PackMetadata } from './types';

export type { AssetCategory, AssetPackMode } from './types';

export const ASSET_PACK = packJson as PackManifest;

const CATEGORY_BY_AUDIT: Readonly<Record<string, AssetCategory>> = Object.freeze({
  'ui/icon-app': 'ui-icons',
  'ui/icon-edificio': 'ui-icons',
  'ui/icon-hud': 'ui-icons',
  'ui/icon-estado': 'ui-icons',
  'ui/icon-master': 'ui-icons',
  'ui/component': 'nine-slice',
  'ui/component-meta': 'nine-slice',
  'tilesets/props': 'props',
  'sprites/emotes': 'emotes',
  'clima/viento': 'wind',
  'brand/logo': 'brand',
  'brand/logo-master': 'brand',
});

export const ASSET_CONSUMERS: Readonly<Record<AssetCategory, readonly string[]>> = Object.freeze({
  brand: Object.freeze(['BrandMark', 'favicon-isotipo']),
  'ui-icons': Object.freeze(['PackIcon', 'PhoneShell.dock', 'HomeApp.quick']),
  'nine-slice': Object.freeze(['NineSliceFrame', 'nine-slice.css']),
  props: Object.freeze(['drawApprovedProps']),
  emotes: Object.freeze(['registerEmoteTextures', 'showEmote']),
  wind: Object.freeze(['registerWind']),
});

export const ASSETS_BY_ID: ReadonlyMap<string, PackAsset> = new Map(
  ASSET_PACK.assets.map((asset) => [asset.assetId, asset]),
);

export const METADATA_BY_ID: ReadonlyMap<string, PackMetadata> = new Map(
  ASSET_PACK.metadata.map((metadata) => [metadata.metadataId, metadata]),
);

export const ASSETS_BY_CATEGORY: Readonly<Record<AssetCategory, readonly PackAsset[]>> =
  Object.freeze({
    brand: Object.freeze(ASSET_PACK.assets.filter((asset) => categoryOf(asset) === 'brand')),
    'ui-icons': Object.freeze(
      ASSET_PACK.assets.filter((asset) => categoryOf(asset) === 'ui-icons'),
    ),
    'nine-slice': Object.freeze(
      ASSET_PACK.assets.filter((asset) => categoryOf(asset) === 'nine-slice'),
    ),
    props: Object.freeze(ASSET_PACK.assets.filter((asset) => categoryOf(asset) === 'props')),
    emotes: Object.freeze(ASSET_PACK.assets.filter((asset) => categoryOf(asset) === 'emotes')),
    wind: Object.freeze(ASSET_PACK.assets.filter((asset) => categoryOf(asset) === 'wind')),
  });

export const METADATA_BY_CATEGORY: Readonly<Record<AssetCategory, readonly PackMetadata[]>> =
  Object.freeze({
    brand: Object.freeze([]),
    'ui-icons': Object.freeze(
      ASSET_PACK.metadata.filter((metadata) => categoryOf(metadata) === 'ui-icons'),
    ),
    'nine-slice': Object.freeze(
      ASSET_PACK.metadata.filter((metadata) => categoryOf(metadata) === 'nine-slice'),
    ),
    props: Object.freeze([]),
    emotes: Object.freeze(
      ASSET_PACK.metadata.filter((metadata) => categoryOf(metadata) === 'emotes'),
    ),
    wind: Object.freeze(ASSET_PACK.metadata.filter((metadata) => categoryOf(metadata) === 'wind')),
  });

export function categoryOf(record: PackAsset | PackMetadata): AssetCategory {
  const category = CATEGORY_BY_AUDIT[record.category];
  if (category === undefined) {
    throw new Error(`Categoría de asset desconocida: ${record.category}`);
  }
  return category;
}

export function normalizeMode(value: string | undefined): AssetPackMode {
  const normalized = (value ?? '').trim().toLowerCase();
  if (normalized === 'ui' || normalized === 'world' || normalized === 'all') return normalized;
  return 'off';
}

export function assetPackMode(): AssetPackMode {
  return normalizeMode(import.meta.env.VITE_ASSET_PACK);
}

export function isCategoryEnabled(
  category: AssetCategory,
  mode: AssetPackMode = assetPackMode(),
): boolean {
  if (mode === 'all') return true;
  if (mode === 'ui')
    return category === 'brand' || category === 'ui-icons' || category === 'nine-slice';
  if (mode === 'world') return category === 'props' || category === 'emotes' || category === 'wind';
  return false;
}

export function assetById(assetId: string): PackAsset | undefined {
  return ASSETS_BY_ID.get(assetId);
}

export function metadataById(metadataId: string): PackMetadata | undefined {
  return METADATA_BY_ID.get(metadataId);
}
