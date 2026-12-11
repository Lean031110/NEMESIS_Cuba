export type AssetCategory = 'brand' | 'ui-icons' | 'nine-slice' | 'props' | 'emotes' | 'wind';

export type AssetPackMode = 'off' | 'ui' | 'world' | 'all';

export type VisualKind = 'image' | 'sprite-sheet';

export type MetadataKind = 'icon-master' | 'nine-slice-meta' | 'atlas';

export interface PackAsset {
  readonly id: string;
  readonly assetId: string;
  readonly path: string;
  readonly sha256: string;
  readonly bytes: number;
  readonly width: number | null;
  readonly height: number | null;
  readonly category: string;
  readonly kind: VisualKind;
  readonly metadataIds: readonly string[];
}

export interface PackMetadata {
  readonly id: string;
  readonly metadataId: string;
  readonly path: string;
  readonly sha256: string;
  readonly bytes: number;
  readonly kind: MetadataKind;
  readonly category: string;
  readonly relatedAssetId: string;
}

export interface PackManifest {
  readonly format: 'nemesis.asset-pack/1';
  readonly totals: {
    readonly visual: number;
    readonly metadata: number;
    readonly files: number;
    readonly bytes: number;
  };
  readonly policy: {
    readonly auditState: string;
    readonly registryStatus: string;
    readonly distributionReady: boolean;
    readonly publicationBlocker: string;
    readonly ownerSignoffRequired: boolean;
  };
  readonly assets: readonly PackAsset[];
  readonly metadata: readonly PackMetadata[];
}
