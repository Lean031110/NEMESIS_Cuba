import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { TerritorySceneConfig } from './sceneModel';
import {
  AMBIENT_EFFECT_FRAMES,
  ambientEffectPlan,
  ambientFramesUsed,
  ambientLoopFrame,
  leafAnchors,
} from './ambientEffects';

interface PngImage {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
}

const require = createRequire(import.meta.url);
const { PNG } = require('pngjs') as { PNG: { sync: { read: (bytes: Buffer) => PngImage } } };

const effectsJson = JSON.parse(
  readFileSync(
    new URL('../../../../../assets/generated/effects/ambient-fx-v001.json', import.meta.url),
    'utf8',
  ),
) as {
  assetId: string;
  cell: { width: number; height: number };
  grid: { columns: number; rows: number };
  frames: { id: string; frame: number }[];
};
const effectsPng = PNG.sync.read(
  readFileSync(
    new URL('../../../../../assets/generated/effects/ambient-fx-v001.png', import.meta.url),
  ),
);

function scene(sceneId: string): TerritorySceneConfig {
  const bundle = JSON.parse(
    readFileSync(new URL('./data/playable-scenes.json', import.meta.url), 'utf8'),
  ) as { scenes: TerritorySceneConfig[] };
  const found = bundle.scenes.find((entry) => entry.sceneId === sceneId);
  if (found === undefined) throw new Error(`escena ausente: ${sceneId}`);
  return found;
}

function opaqueCell(id: string): boolean {
  const entry = effectsJson.frames.find((frame) => frame.id === id);
  if (entry === undefined) return false;
  const column = entry.frame % effectsJson.grid.columns;
  const row = Math.floor(entry.frame / effectsJson.grid.columns);
  for (let y = 0; y < effectsJson.cell.height; y += 1) {
    for (let x = 0; x < effectsJson.cell.width; x += 1) {
      const offset =
        ((row * effectsJson.cell.height + y) * effectsPng.width +
          column * effectsJson.cell.width +
          x) *
        4;
      if (effectsPng.data[offset + 3] !== 0) return true;
    }
  }
  return false;
}

describe('efectos ambientales con effects-ambient-v001', () => {
  it('usa el atlas real y todos los frames del plan existen con píxeles', () => {
    expect(effectsJson.assetId).toBe('effects-ambient-v001');
    const pilot = scene('barrio-primer-encuentro');
    const coastal = scene('costa-sintetica');
    const frames = new Set<string>([
      ...ambientFramesUsed(ambientEffectPlan(pilot, false)),
      ...ambientFramesUsed(ambientEffectPlan(coastal, false)),
    ]);
    expect(frames.has('leaf-a')).toBe(true);
    expect(frames.has('leaf-b')).toBe(true);
    expect(frames.has('ripple-a')).toBe(true);
    expect(frames.has('ripple-b')).toBe(true);
    expect(frames.has('dust')).toBe(true);
    expect(frames.has('sparkle')).toBe(true);
    expect(frames.has('soft-shadow')).toBe(true);
    for (const id of frames) {
      const entry = effectsJson.frames.find((frame) => frame.id === id);
      expect(entry, `frame ausente en el atlas: ${id}`).toBeDefined();
      expect(opaqueCell(id), `celda vacía para ${id}`).toBe(true);
    }
  });

  it('el plan depende de la escena real: hojas si hay vegetación y ondas si hay mar', () => {
    const pilot = ambientEffectPlan(scene('barrio-primer-encuentro'), false);
    expect(pilot.leaf).toBe(true);
    expect(pilot.ripple).toBe(false);
    expect(pilot.dust).toBe(true);
    expect(pilot.sparkle).toBe(true);
    expect(pilot.vehicleShadow).toBe(true);
    expect(pilot.reduceMotion).toBe(false);

    const coastal = ambientEffectPlan(scene('costa-sintetica'), false);
    expect(coastal.ripple).toBe(true);
    expect(coastal.leaf).toBe(true);

    const interior = ambientEffectPlan(scene('interior-bodega-sintetico'), false);
    expect(interior.leaf).toBe(false);
    expect(interior.ripple).toBe(false);
    expect(interior.vehicleShadow).toBe(false);
  });

  it('con movimiento reducido desactiva bucles y partículas pero deja la sombra', () => {
    const reduced = ambientEffectPlan(scene('barrio-primer-encuentro'), true);
    expect(reduced).toMatchObject({
      leaf: false,
      ripple: false,
      dust: false,
      sparkle: false,
      vehicleShadow: true,
      reduceMotion: true,
    });
    expect(ambientFramesUsed(reduced)).toEqual(['soft-shadow']);
  });

  it('los bucles alternan frames de forma determinista y las hojas salen de la vegetación', () => {
    const leafFrames = new Set([
      ambientLoopFrame('leaf', 0),
      ambientLoopFrame('leaf', 340),
      ambientLoopFrame('leaf', 680),
    ]);
    expect([...leafFrames].sort()).toEqual([...AMBIENT_EFFECT_FRAMES.leaf].sort());
    const rippleFrames = new Set([ambientLoopFrame('ripple', 0), ambientLoopFrame('ripple', 340)]);
    expect([...rippleFrames].sort()).toEqual([...AMBIENT_EFFECT_FRAMES.ripple].sort());
    const anchors = leafAnchors(scene('barrio-primer-encuentro'));
    expect(anchors.length).toBeGreaterThan(0);
    expect(anchors.length).toBeLessThanOrEqual(8);
    for (const anchor of anchors) {
      expect(Number.isFinite(anchor.x)).toBe(true);
      expect(Number.isFinite(anchor.y)).toBe(true);
    }
  });
});
