import type Phaser from 'phaser';
import type { LoadedAsset, LoadedMetadata } from './loadPack';
import { isSceneDestroyed } from './sceneGuard';

export const EMOTE_SHEETS = Object.freeze([
  { assetId: 'fin-005', metadataId: 'fin-006' },
  { assetId: 'spr-ext-003', metadataId: 'spr-ext-004' },
]);

export interface EmoteFrame {
  readonly textureKey: string;
  readonly frame: number;
}

interface AtlasFrame {
  readonly frame: {
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
  };
}

function atlasFrames(data: unknown): Record<string, AtlasFrame> | null {
  if (typeof data !== 'object' || data === null || !('frames' in data)) return null;
  const frames = (data as { frames?: unknown }).frames;
  if (typeof frames !== 'object' || frames === null) return null;
  return frames as Record<string, AtlasFrame>;
}

export function registerEmoteTextures(
  scene: Phaser.Scene,
  assets: ReadonlyMap<string, LoadedAsset>,
  metadata: ReadonlyMap<string, LoadedMetadata>,
): ReadonlyMap<string, EmoteFrame> {
  const result = new Map<string, EmoteFrame>();
  if (isSceneDestroyed(scene)) return result;
  for (const sheet of EMOTE_SHEETS) {
    const asset = assets.get(sheet.assetId);
    const sidecar = metadata.get(sheet.metadataId);
    if (asset === undefined || sidecar === undefined) continue;
    const frames = atlasFrames(sidecar.data);
    if (frames === null) continue;
    const first = Object.values(frames)[0];
    if (first === undefined) continue;
    const frameWidth = first.frame.w;
    const frameHeight = first.frame.h;
    const key = `emote-${sheet.assetId}`;
    if (!scene.textures.exists(key)) {
      scene.textures.addSpriteSheet(key, asset.image, { frameWidth, frameHeight });
    }
    const columns = Math.max(1, Math.floor((asset.asset.width ?? frameWidth) / frameWidth));
    for (const [name, frame] of Object.entries(frames)) {
      const index =
        Math.floor(frame.frame.y / frameHeight) * columns + Math.floor(frame.frame.x / frameWidth);
      result.set(name, { textureKey: key, frame: index });
    }
  }
  return result;
}

export function emoteForActivity(activity: string): string {
  if (/caf[eé]|comida|bodega/i.test(activity)) return 'emote-cafe';
  if (/baile|m[uú]sica|fiesta/i.test(activity)) return 'emote-corazon';
  if (/saludo|charla|conversa/i.test(activity)) return 'emote-pulgar-arriba';
  return 'emote-exclamacion';
}

export function showEmote(
  scene: Phaser.Scene,
  frames: ReadonlyMap<string, EmoteFrame>,
  name: string,
  x: number,
  y: number,
): void {
  if (isSceneDestroyed(scene)) return;
  const frame = frames.get(name) ?? frames.values().next().value;
  if (frame === undefined) return;
  const sprite = scene.add
    .image(x, y - 28, frame.textureKey, frame.frame)
    .setOrigin(0.5, 1)
    .setDepth(26)
    .setAlpha(0.95);
  scene.tweens.add({
    targets: sprite,
    y: y - 42,
    alpha: 0,
    duration: 1_100,
    ease: 'Sine.easeOut',
    onComplete: () => sprite.destroy(),
  });
}

export function registerWind(
  scene: Phaser.Scene,
  assets: ReadonlyMap<string, LoadedAsset>,
  metadata: ReadonlyMap<string, LoadedMetadata>,
  sceneWidth: number,
  sceneHeight: number,
): boolean {
  if (isSceneDestroyed(scene)) return false;
  const asset = assets.get('clm2-005');
  const sidecar = metadata.get('clm2-006');
  if (asset === undefined || sidecar === undefined) return false;
  const frames = atlasFrames(sidecar.data);
  if (frames === null) return false;
  const first = Object.values(frames)[0];
  if (first === undefined) return false;
  const key = 'clima-hoja-viento';
  if (!scene.textures.exists(key)) {
    scene.textures.addSpriteSheet(key, asset.image, {
      frameWidth: first.frame.w,
      frameHeight: first.frame.h,
    });
  }
  const total = Object.keys(frames).length;
  const animation = `clima-hoja-viento-anim`;
  if (!scene.anims.exists(animation)) {
    scene.anims.create({
      key: animation,
      frames: scene.anims.generateFrameNumbers(key, { start: 0, end: Math.max(0, total - 1) }),
      frameRate: 8,
      repeat: -1,
    });
  }
  for (let index = 0; index < 6; index += 1) {
    const sprite = scene.add
      .sprite((sceneWidth / 7) * (index + 1), (sceneHeight / 7) * (index + 1), key)
      .setDepth(16)
      .setAlpha(0.35)
      .play(animation);
    scene.tweens.add({
      targets: sprite,
      x: `+=${60 + index * 12}`,
      y: `+=${18 + index * 4}`,
      alpha: { from: 0.15, to: 0.5 },
      duration: 2_800 + index * 240,
      repeat: -1,
      yoyo: true,
      ease: 'Sine.easeInOut',
    });
  }
  return true;
}
