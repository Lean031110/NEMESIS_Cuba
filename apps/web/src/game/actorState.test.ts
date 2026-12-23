import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ACTOR_IDLE_COLUMNS,
  ACTOR_PREPARED_STATES,
  actorFrameColumn,
  actorVisualState,
} from './actorState';

describe('máquina de estados visual del actor', () => {
  it('conserva la orientación en reposo sin alternar de frame con el tiempo', () => {
    for (const facing of ['south', 'north', 'east', 'west'] as const) {
      const columns = [0, 120, 480, 960, 5_000].map((time) =>
        actorFrameColumn({ state: 'idle', facing, time, animate: true }),
      );
      expect(new Set(columns)).toEqual(new Set([ACTOR_IDLE_COLUMNS[facing]]));
    }
    expect(ACTOR_IDLE_COLUMNS).toEqual({ south: 0, north: 6, east: 10, west: 14 });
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

  it('con movimiento reducido usa un frame fijo de la orientación actual', () => {
    for (const facing of ['south', 'north', 'east', 'west'] as const) {
      const column = actorFrameColumn({ state: 'walk', facing, time: 500, animate: false });
      expect(column).toBe(ACTOR_IDLE_COLUMNS[facing]);
    }
  });

  it('deriva el estado visual del movimiento real y no activa estados preparados', () => {
    expect(actorVisualState(true)).toBe('walk');
    expect(actorVisualState(false)).toBe('idle');
    expect([...ACTOR_PREPARED_STATES]).toEqual(['interact', 'sit', 'phone']);
  });

  it('coincide con las columnas declaradas en el atlas characters-citizens-v002', () => {
    const metadata = JSON.parse(
      readFileSync(
        new URL(
          '../../../../assets/generated/characters/citizens-atlas-v002.json',
          import.meta.url,
        ),
        'utf8',
      ),
    );
    expect(metadata.assetId).toBe('characters-citizens-v002');
    expect(metadata.idleByFacing).toEqual(ACTOR_IDLE_COLUMNS);
    expect(metadata.preparedStates).toEqual([...ACTOR_PREPARED_STATES]);
  });
});
