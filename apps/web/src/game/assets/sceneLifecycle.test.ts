import { describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { pilotNeighborhoodScene } from '../territory/pilotScene';
import type { TerritorySceneConfig } from '../territory/sceneModel';
import type { LoadedAsset } from './loadPack';
import { drawApprovedProps } from './drawApprovedProps';
import { registerWind, showEmote } from './emotes';
import { isSceneDestroyed } from './sceneGuard';

function fakeScene(status: number): {
  scene: Phaser.Scene;
  addImage: ReturnType<typeof vi.fn>;
  addSprite: ReturnType<typeof vi.fn>;
} {
  const image = { setOrigin: vi.fn(), setDepth: vi.fn() };
  const sprite = { setOrigin: vi.fn(), setDepth: vi.fn(), setAlpha: vi.fn(), play: vi.fn() };
  image.setOrigin.mockReturnValue(image);
  image.setDepth.mockReturnValue(image);
  sprite.setOrigin.mockReturnValue(sprite);
  sprite.setDepth.mockReturnValue(sprite);
  sprite.setAlpha.mockReturnValue(sprite);
  sprite.play.mockReturnValue(sprite);
  const addImage = vi.fn(() => image);
  const addSprite = vi.fn(() => sprite);
  const scene = {
    sys: { settings: { status } },
    add: { image: addImage, sprite: addSprite },
    textures: { exists: () => false, addImage: vi.fn(), addSpriteSheet: vi.fn() },
    tweens: { add: vi.fn() },
    anims: { exists: () => false, create: vi.fn() },
  } as unknown as Phaser.Scene;
  return { scene, addImage, addSprite };
}

describe('ciclo de vida de la escena', () => {
  it('no crea props, viento ni emotes en una escena destruida', () => {
    const { scene, addImage, addSprite } = fakeScene(9);
    expect(isSceneDestroyed(scene)).toBe(true);
    expect(drawApprovedProps(scene, pilotNeighborhoodScene(), new Map())).toEqual(new Set());
    expect(registerWind(scene, new Map(), new Map(), 100, 100)).toBe(false);
    showEmote(scene, new Map(), 'emote-cafe', 10, 10);
    expect(addImage).not.toHaveBeenCalled();
    expect(addSprite).not.toHaveBeenCalled();
  });

  it('no aplica una carga que termina después del cierre y vuelve a operar al reabrir', async () => {
    const { scene, addImage } = fakeScene(5);
    const config = {
      decorations: [{ kind: 'palm', x: 1, y: 1 }],
      pixelsPerUnit: 16,
    } as unknown as TerritorySceneConfig;
    const assets = new Map([
      [
        'til-ter-008',
        {
          asset: { assetId: 'til-ter-008', width: 16, height: 32 },
          objectUrl: 'blob:test',
          image: {},
        },
      ],
    ]) as unknown as ReadonlyMap<string, LoadedAsset>;
    let resolveLoad: () => void = () => undefined;
    const pending = new Promise<void>((resolve) => {
      resolveLoad = resolve;
    });
    const apply = pending.then(() => {
      if (!isSceneDestroyed(scene)) drawApprovedProps(scene, config, assets);
    });
    (scene.sys as unknown as { settings: { status: number } }).settings.status = 9;
    resolveLoad();
    await apply;
    expect(addImage).not.toHaveBeenCalled();
    (scene.sys as unknown as { settings: { status: number } }).settings.status = 5;
    expect(drawApprovedProps(scene, config, assets).has('palm')).toBe(true);
    expect(addImage).toHaveBeenCalledTimes(1);
  });

  it('vuelve a operar si la escena se reabre después de un cierre', () => {
    const { scene } = fakeScene(5);
    expect(isSceneDestroyed(scene)).toBe(false);
    expect(drawApprovedProps(scene, pilotNeighborhoodScene(), new Map())).toEqual(new Set());
    expect(registerWind(scene, new Map(), new Map(), 100, 100)).toBe(false);
  });
});
