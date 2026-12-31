import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import {
  ACTOR_DIRECTION_BASE,
  ACTOR_IDLE_COLUMNS,
  ACTOR_IDLE_FRAMES,
  ACTOR_PREPARED_STATES,
  ACTOR_STATE_FRAMES,
  actorFrameColumn,
  actorIdleColumn,
  actorVisualState,
  actorVisualStateFor,
  npcVisualState,
} from './actorState';

interface PngImage {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
}

const require = createRequire(import.meta.url);
const { PNG } = require('pngjs') as { PNG: { sync: { read: (bytes: Buffer) => PngImage } } };

function columnHash(png: PngImage, column: number, row = 0): string {
  const hash = createHash('sha256');
  for (let y = 0; y < 24; y += 1) {
    const offset = ((row * 24 + y) * png.width + column * 16) * 4;
    const pixel = Array.from(png.data.slice(offset, offset + 16 * 4));
    hash.update(Buffer.from(pixel));
  }
  return hash.digest('hex');
}

function columnIsVisible(png: PngImage, column: number, row = 0): boolean {
  for (let y = 0; y < 24; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      const offset = ((row * 24 + y) * png.width + column * 16 + x) * 4;
      if (png.data[offset + 3] !== 0) return true;
    }
  }
  return false;
}

describe('máquina de estados visual del actor', () => {
  it('cada orientación tiene dos frames de reposo propios y conserva la orientación', () => {
    for (const facing of ['south', 'north', 'east', 'west'] as const) {
      const frames = ACTOR_IDLE_FRAMES[facing];
      expect(frames).toHaveLength(2);
      expect(ACTOR_IDLE_COLUMNS[facing]).toBe(frames[0]);
      const sampled = [0, 650, 1300, 1950].map((time) =>
        actorFrameColumn({ state: 'idle', facing, time, animate: true }),
      );
      expect(new Set(sampled)).toEqual(new Set(frames));
      for (const column of sampled) {
        expect(frames).toContain(column);
      }
    }
    expect(ACTOR_IDLE_COLUMNS).toEqual({ south: 0, north: 23, east: 25, west: 27 });
  });

  it('los frames de reposo no se solapan con los de caminar', () => {
    const walkColumns = new Set<number>();
    for (const facing of ['south', 'north', 'east', 'west'] as const) {
      for (let step = 0; step < 4; step += 1) {
        walkColumns.add(ACTOR_DIRECTION_BASE[facing] + step);
      }
    }
    for (const facing of ['south', 'north', 'east', 'west'] as const) {
      for (const column of ACTOR_IDLE_FRAMES[facing]) {
        expect(walkColumns.has(column)).toBe(false);
      }
    }
  });

  it('cicla los cuatro frames de caminar sin salir del rango de su dirección', () => {
    const ranges = {
      south: [2, 5],
      north: [6, 9],
      east: [10, 13],
      west: [14, 17],
    } as const;
    for (const facing of ['south', 'north', 'east', 'west'] as const) {
      const columns = new Set<number>();
      for (let time = 0; time < 4 * 120; time += 120) {
        columns.add(actorFrameColumn({ state: 'walk', facing, time, animate: true }));
      }
      expect(columns.size).toBe(4);
      expect(Math.min(...columns)).toBe(ranges[facing][0]);
      expect(Math.max(...columns)).toBe(ranges[facing][1]);
    }
  });

  it('con movimiento reducido usa un frame fijo de reposo de la orientación actual', () => {
    for (const facing of ['south', 'north', 'east', 'west'] as const) {
      const column = actorFrameColumn({ state: 'walk', facing, time: 500, animate: false });
      expect(column).toBe(ACTOR_IDLE_COLUMNS[facing]);
      expect(actorIdleColumn(facing, 500, false)).toBe(ACTOR_IDLE_COLUMNS[facing]);
    }
  });

  it('deriva el estado visual de acciones reales con prioridad determinista', () => {
    expect(actorVisualState(true)).toBe('walk');
    expect(actorVisualState(false)).toBe('idle');
    expect([...ACTOR_PREPARED_STATES]).toEqual(['interact', 'sit', 'phone']);
    expect(actorVisualStateFor({ walking: false })).toBe('idle');
    expect(actorVisualStateFor({ walking: true })).toBe('walk');
    expect(actorVisualStateFor({ walking: false, interacting: true })).toBe('interact');
    expect(actorVisualStateFor({ walking: true, interacting: true })).toBe('interact');
    expect(actorVisualStateFor({ walking: true, resting: true })).toBe('sit');
    expect(actorVisualStateFor({ walking: false, phone: true })).toBe('phone');
    expect(actorVisualStateFor({ walking: false, phone: true, interacting: true })).toBe(
      'interact',
    );
  });

  it('cada estado con frames propios usa las columnas reales del atlas y respeta movimiento reducido', () => {
    expect(ACTOR_STATE_FRAMES).toEqual({ interact: [18, 19], sit: [20], phone: [21, 22] });
    for (const state of ['interact', 'sit', 'phone'] as const) {
      const frames = ACTOR_STATE_FRAMES[state];
      const sampled = new Set<number>();
      for (let time = 0; time < 4 * 420; time += 420) {
        sampled.add(actorFrameColumn({ state, facing: 'south', time, animate: true }));
      }
      expect([...sampled].sort()).toEqual([...frames].sort());
      expect(actorFrameColumn({ state, facing: 'south', time: 100, animate: false })).toBe(
        frames[0],
      );
    }
    // Los estados no cambian la columna por orientación (somos la misma pose).
    for (const facing of ['south', 'north', 'east', 'west'] as const) {
      expect(actorFrameColumn({ state: 'sit', facing, time: 0 })).toBe(20);
    }
  });

  it('los NPC se sientan solo con actividades confirmadas de descanso o comida', () => {
    expect(npcVisualState('Descansando')).toBe('sit');
    expect(npcVisualState('Descansando en casa')).toBe('sit');
    expect(npcVisualState('Comiendo por necesidad')).toBe('sit');
    expect(npcVisualState('Trabajando')).toBe('idle');
    expect(npcVisualState('Caminando')).toBe('idle');
  });

  it('coincide con las columnas declaradas en el atlas characters-citizens-core-v002', () => {
    const metadata = JSON.parse(
      readFileSync(
        new URL(
          '../../../../assets/generated/characters/citizens-atlas-core-v002.json',
          import.meta.url,
        ),
        'utf8',
      ),
    );
    expect(metadata.assetId).toBe('characters-citizens-core-v002');
    expect(metadata.idleByFacing).toEqual(ACTOR_IDLE_COLUMNS);
    expect(metadata.idleFramesByFacing).toEqual(ACTOR_IDLE_FRAMES);
    expect(metadata.preparedStates).toEqual([...ACTOR_PREPARED_STATES]);
    for (const [name, frames] of Object.entries(ACTOR_IDLE_FRAMES) as [
      string,
      readonly number[],
    ][]) {
      if (name === 'south') {
        expect(metadata.frameLayout.idle).toEqual([...frames]);
      } else {
        expect(metadata.frameLayout[`idle-${name}`]).toEqual([...frames]);
      }
    }
  });

  it('en el PNG real los frames de reposo tienen píxeles y no son el inicio de caminar', () => {
    const png = PNG.sync.read(
      readFileSync(
        new URL(
          '../../../../assets/generated/characters/citizens-atlas-core-v002.png',
          import.meta.url,
        ),
      ),
    );
    for (const facing of ['south', 'north', 'east', 'west'] as const) {
      const idleHashes = ACTOR_IDLE_FRAMES[facing].map((column) => {
        expect(columnIsVisible(png, column), `columna idle ${column} vacía`).toBe(true);
        return columnHash(png, column);
      });
      expect(new Set(idleHashes).size).toBe(2);
      for (let step = 0; step < 4; step += 1) {
        const walkColumn = ACTOR_DIRECTION_BASE[facing] + step;
        expect(columnIsVisible(png, walkColumn), `columna walk ${walkColumn} vacía`).toBe(true);
        expect(idleHashes).not.toContain(columnHash(png, walkColumn));
      }
    }
  });
});
