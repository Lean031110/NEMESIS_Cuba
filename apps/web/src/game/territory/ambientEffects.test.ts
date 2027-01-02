import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type Phaser from 'phaser';
import type { TerritorySceneConfig } from './sceneModel';
import { GAME_ASSETS, metadataKey } from '../assets';
import { ensureAtlasFrames, frameIndexFor, readAtlas } from '../textureAtlas';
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
    new URL('../../../../../assets/generated/effects/ambient-fx-core-v001.json', import.meta.url),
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
    new URL('../../../../../assets/generated/effects/ambient-fx-core-v001.png', import.meta.url),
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

/**
 * Comprueba que la celda del frame exista completa dentro del PNG y contenga
 * al menos un píxel con alfa definido y mayor que cero. Un índice fuera del
 * PNG devuelve `undefined`, que nunca debe contar como píxel visible.
 */
function cellOpaqueIn(
  metadata: {
    readonly cell: { readonly width: number; readonly height: number };
    readonly grid: { readonly columns: number; readonly rows: number };
    readonly frames: readonly { readonly id: string; readonly frame: number }[];
  },
  png: { readonly width: number; readonly height: number; readonly data: Uint8Array },
  id: string,
): boolean {
  const cellWidth = metadata.cell.width;
  const cellHeight = metadata.cell.height;
  const columns = metadata.grid.columns;
  const rows = metadata.grid.rows;
  if (
    !Number.isInteger(cellWidth) ||
    !Number.isInteger(cellHeight) ||
    !Number.isInteger(columns) ||
    !Number.isInteger(rows) ||
    cellWidth <= 0 ||
    cellHeight <= 0 ||
    columns <= 0 ||
    rows <= 0 ||
    cellWidth * columns > png.width ||
    cellHeight * rows > png.height
  ) {
    return false;
  }
  const entry = metadata.frames.find((frame) => frame.id === id);
  if (entry === undefined || !Number.isInteger(entry.frame)) return false;
  if (entry.frame < 0 || entry.frame >= columns * rows) return false;
  const column = entry.frame % columns;
  const row = Math.floor(entry.frame / columns);
  if (column < 0 || column >= columns || row < 0 || row >= rows) return false;
  const originX = column * cellWidth;
  const originY = row * cellHeight;
  if (originX + cellWidth > png.width || originY + cellHeight > png.height) return false;
  const total = png.width * png.height * 4;
  // La celda completa debe caber en los bytes disponibles del PNG.
  const lastOffset = ((originY + cellHeight - 1) * png.width + (originX + cellWidth - 1)) * 4 + 3;
  if (lastOffset < 0 || lastOffset >= total || lastOffset >= png.data.length) return false;
  for (let y = 0; y < cellHeight; y += 1) {
    for (let x = 0; x < cellWidth; x += 1) {
      const offset = ((originY + y) * png.width + (originX + x)) * 4 + 3;
      if (offset < 0 || offset >= total || offset >= png.data.length) return false;
      const alpha = png.data[offset];
      if (typeof alpha !== 'number' || !Number.isFinite(alpha)) return false;
      if (alpha > 0) return true;
    }
  }
  return false;
}

function opaqueCell(id: string): boolean {
  return cellOpaqueIn(effectsJson, effectsPng, id);
}

describe('efectos ambientales con effects-ambient-core-v001', () => {
  it('usa el atlas real y todos los frames del plan existen con píxeles', () => {
    expect(effectsJson.assetId).toBe('effects-ambient-core-v001');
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

  it('opaqueCell valida límites completos de celda, bytes disponibles y alfa definido', () => {
    const base = {
      cell: { width: 16, height: 16 },
      grid: { columns: 7, rows: 1 },
      frames: [{ id: 'x', frame: 0 }],
    };
    expect(cellOpaqueIn(base, effectsPng, 'x')).toBe(true);
    expect(cellOpaqueIn(base, effectsPng, 'ausente')).toBe(false);
    // Cuadrícula mayor que el PNG: fuera de rango.
    expect(cellOpaqueIn({ ...base, grid: { columns: 9, rows: 2 } }, effectsPng, 'x')).toBe(false);
    // Celda más alta que las filas reales del PNG.
    expect(cellOpaqueIn({ ...base, cell: { width: 16, height: 17 } }, effectsPng, 'x')).toBe(false);
    // Frame negativo, no entero o fuera del total de celdas.
    expect(cellOpaqueIn({ ...base, frames: [{ id: 'x', frame: -1 }] }, effectsPng, 'x')).toBe(
      false,
    );
    expect(cellOpaqueIn({ ...base, frames: [{ id: 'x', frame: 16 }] }, effectsPng, 'x')).toBe(
      false,
    );
    expect(cellOpaqueIn({ ...base, frames: [{ id: 'x', frame: 1.5 }] }, effectsPng, 'x')).toBe(
      false,
    );
    // Celda real en la esquina inferior derecha: si faltan bytes del PNG, falla.
    const lastFrame = { ...base, frames: [{ id: 'x', frame: 6 }] };
    expect(cellOpaqueIn(lastFrame, effectsPng, 'x')).toBe(true);
    const truncated = {
      width: effectsPng.width,
      height: effectsPng.height,
      data: effectsPng.data.subarray(0, effectsPng.data.length - 1),
    };
    expect(cellOpaqueIn(lastFrame, truncated, 'x')).toBe(false);
    // Una celda completamente transparente no cuenta como visible.
    const transparent = {
      width: 16,
      height: 16,
      data: new Uint8Array(16 * 16 * 4),
    };
    expect(
      cellOpaqueIn(
        { ...base, grid: { columns: 1, rows: 1 }, frames: [{ id: 'x', frame: 0 }] },
        transparent,
        'x',
      ),
    ).toBe(false);
    // Alfa indefinido por datos ausentes: tampoco cuenta.
    const missingBytes = { width: 16, height: 16, data: new Uint8Array(16 * 16 * 4 - 4) };
    expect(
      cellOpaqueIn(
        { ...base, grid: { columns: 1, rows: 1 }, frames: [{ id: 'x', frame: 0 }] },
        missingBytes,
        'x',
      ),
    ).toBe(false);
  });

  it('ambientFramesUsed devuelve los frames en orden alfabético estable y sin duplicados', () => {
    const used = ambientFramesUsed(ambientEffectPlan(scene('costa-sintetica'), false));
    expect(used).toEqual([...used].sort((a, b) => a.localeCompare(b)));
    expect(new Set(used).size).toBe(used.length);
  });

  it('cada ID de efecto se resuelve al frame numérico que Phaser registra de verdad', () => {
    const key = GAME_ASSETS.effects.key;
    const frames = new Set<string>();
    const metadata = {
      schema: 'effects',
      cell: effectsJson.cell,
      grid: effectsJson.grid,
      frames: effectsJson.frames,
    };
    const scene = {
      textures: {
        exists: (textureKey: string) => textureKey === key,
        get: () => ({
          has: (name: string) => frames.has(name),
          add: (name: string) => frames.add(name),
        }),
      },
      cache: {
        json: {
          get: (cacheKey: string) => (cacheKey === metadataKey(key) ? metadata : undefined),
        },
      },
    } as unknown as Phaser.Scene;
    expect(ensureAtlasFrames(scene, key)).toBe(true);
    const atlas = readAtlas(scene, key);
    expect(atlas).not.toBeNull();
    const ids = [
      ...AMBIENT_EFFECT_FRAMES.leaf,
      ...AMBIENT_EFFECT_FRAMES.ripple,
      ...AMBIENT_EFFECT_FRAMES.dust,
      ...AMBIENT_EFFECT_FRAMES.sparkle,
      ...AMBIENT_EFFECT_FRAMES.shadow,
    ];
    for (const id of ids) {
      const index = frameIndexFor(atlas, id);
      expect(index, `ID sin índice: ${id}`).not.toBeNull();
      expect(frames.has(String(index)), `frame registrado ausente: ${id}`).toBe(true);
      // El nombre declarado en el JSON no es un frame de la textura.
      expect(frames.has(id)).toBe(false);
    }
    expect(frameIndexFor(atlas, 'ripple-a')).toBe(0);
    expect(frameIndexFor(atlas, 'ripple-b')).toBe(1);
    expect(frameIndexFor(atlas, 'leaf-a')).toBe(2);
    expect(frameIndexFor(atlas, 'leaf-b')).toBe(3);
    expect(frameIndexFor(atlas, 'sparkle')).toBe(4);
    expect(frameIndexFor(atlas, 'soft-shadow')).toBe(5);
    expect(frameIndexFor(atlas, 'dust')).toBe(6);
  });
});
