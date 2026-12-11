import type Phaser from 'phaser';
import type { Decoration, TerritorySceneConfig } from '../territory/sceneModel';
import { drawDecorations } from '../territory/drawTerritoryScene';
import type { LoadedAsset } from './loadPack';
import { isSceneDestroyed } from './sceneGuard';

export const PROP_ASSET_BY_KIND: Readonly<Partial<Record<Decoration['kind'], string>>> =
  Object.freeze({
    palm: 'til-ter-008',
    lamp: 'wrd-001-004',
    bench: 'wrd-001-005',
    trash: 'wrd-001-006',
    'bus-stop': 'wrd-001-007',
    bush: 'wrd-001-008',
  });

const DEPTH = 5;

function textureKey(assetId: string): string {
  return `pack-${assetId}`;
}

export function drawApprovedProps(
  scene: Phaser.Scene,
  config: TerritorySceneConfig,
  assets: ReadonlyMap<string, LoadedAsset>,
): ReadonlySet<Decoration['kind']> {
  const rendered = new Set<Decoration['kind']>();
  if (isSceneDestroyed(scene)) return rendered;
  for (const decoration of config.decorations) {
    const assetId = PROP_ASSET_BY_KIND[decoration.kind];
    if (assetId === undefined) continue;
    const asset = assets.get(assetId);
    if (asset === undefined) continue;
    const key = textureKey(assetId);
    if (!scene.textures.exists(key)) scene.textures.addImage(key, asset.image);
    scene.add
      .image(decoration.x * config.pixelsPerUnit, decoration.y * config.pixelsPerUnit, key)
      .setOrigin(0.5, 1)
      .setDepth(DEPTH);
    rendered.add(decoration.kind);
  }
  return rendered;
}

export function drawMissingProps(
  scene: Phaser.Scene,
  config: TerritorySceneConfig,
  rendered: ReadonlySet<Decoration['kind']>,
): void {
  if (isSceneDestroyed(scene)) return;
  drawDecorations(scene, config, rendered);
}
