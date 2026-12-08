import { describe, expect, it } from 'vitest';
import type { ScheduledJob } from '@nemesis/runtime';
import { ECONOMY_CYCLE_TICKS, scheduleEconomyCycleJobs } from './economy.js';

function fakeStore(): { jobs: ScheduledJob[]; scheduleJob(job: ScheduledJob): Promise<boolean> } {
  const jobs: ScheduledJob[] = [];
  return {
    jobs,
    async scheduleJob(job: ScheduledJob) {
      jobs.push(job);
      return true;
    },
  };
}

describe('worker — programación de ciclos económicos', () => {
  it('programa la ventana actual y la siguiente de cada ciclo', async () => {
    const store = fakeStore();
    await scheduleEconomyCycleJobs(store, 'world', 0);
    expect(store.jobs).toHaveLength(6);
    expect(store.jobs.map((job) => job.runAtTick)).toEqual([
      0,
      ECONOMY_CYCLE_TICKS.restock,
      0,
      ECONOMY_CYCLE_TICKS.cadecaRate,
      0,
      ECONOMY_CYCLE_TICKS.treasuryPeriod,
    ]);
    expect(store.jobs.every((job) => job.subsystem === 'economy')).toBe(true);
    expect(store.jobs.map((job) => job.payload)).toEqual([
      { cycle: 0 },
      { cycle: 1 },
      { cycle: 0 },
      { cycle: 1 },
      { cycle: 0 },
      { cycle: 1 },
    ]);
  });

  it('al avanzar el tick programa ciclos futuros sin perder la ventana actual', async () => {
    const store = fakeStore();
    await scheduleEconomyCycleJobs(store, 'world', ECONOMY_CYCLE_TICKS.restock);
    expect(store.jobs.map((job) => job.id)).toEqual([
      'economy-restock-1',
      'economy-restock-2',
      'economy-cadeca-0',
      'economy-cadeca-1',
      'economy-treasury-0',
      'economy-treasury-1',
    ]);
    expect(store.jobs[0]?.runAtTick).toBe(ECONOMY_CYCLE_TICKS.restock);
    expect(store.jobs[1]?.runAtTick).toBe(ECONOMY_CYCLE_TICKS.restock * 2);
  });

  it('ignora ticks inválidos', async () => {
    for (const tick of [-1, 1.5, Number.NaN]) {
      const store = fakeStore();
      await scheduleEconomyCycleJobs(store, 'world', tick);
      expect(store.jobs).toHaveLength(0);
    }
  });
});
