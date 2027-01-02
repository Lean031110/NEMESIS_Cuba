import { describe, expect, it } from 'vitest';
import {
  WORLD_SAFETY_POLICY_V1,
  evaluateWorldSafety,
  type WorldSafetySnapshot,
} from '../src/index.js';

const NOW = Date.UTC(2026, 11, 25, 18, 0, 0);

function healthy(overrides: Partial<WorldSafetySnapshot> = {}): WorldSafetySnapshot {
  return {
    nowTicks: 100,
    nowMs: NOW,
    clock: {
      epochMs: NOW - 60 * 60_000,
      lastRealMs: NOW - 1_000,
      tickMs: 60_000,
    },
    queue: {
      pending: 0,
      processing: 0,
      failed: 0,
      dead: 0,
      oldestPendingMs: null,
      cycleMs: 60_000,
    },
    agents: { active: 6, maxLastSimulatedTick: 100, minLastSimulatedTick: 98 },
    narrative: { lastBeatAtMs: NOW - 60_000 },
    worker: { lastHeartbeatAtMs: NOW - 1_000, lastTick: 100 },
    ...overrides,
  };
}

describe('safety — señales explicables del mundo', () => {
  it('no alerta cuando el mundo está sano', () => {
    const report = evaluateWorldSafety(healthy());
    expect(report.status).toBe('ok');
    expect(report.alerts).toEqual([]);
    expect(report.policyVersion).toBe(WORLD_SAFETY_POLICY_V1.version);
  });

  it('marca crítico un reloj ausente o un worker parado', () => {
    const missing = evaluateWorldSafety(healthy({ clock: null }));
    expect(missing.status).toBe('critical');
    expect(missing.alerts.map((item) => item.code)).toEqual(['world.clock.missing']);

    const stalled = evaluateWorldSafety(
      healthy({ worker: { lastHeartbeatAtMs: NOW - 10 * 60_000, lastTick: 90 } }),
    );
    expect(stalled.status).toBe('critical');
    expect(stalled.alerts[0]?.code).toBe('world.worker.stalled');
    expect(stalled.alerts[0]?.requiresHumanReview).toBe(true);

    const unknown = evaluateWorldSafety(
      healthy({
        clock: {
          epochMs: NOW - 13 * 60 * 60_000,
          lastRealMs: NOW - 13 * 60 * 60_000,
          tickMs: 60_000,
        },
        worker: { lastHeartbeatAtMs: null, lastTick: null },
      }),
    );
    expect(unknown.status).toBe('attention');
    expect(unknown.alerts[0]?.code).toBe('world.worker.unknown');
  });

  it('detecta trabajos muertos y fallos recurrentes', () => {
    const dead = evaluateWorldSafety(
      healthy({
        queue: {
          pending: 0,
          processing: 0,
          failed: 2,
          dead: 1,
          oldestPendingMs: null,
          cycleMs: 60_000,
        },
      }),
    );
    expect(dead.status).toBe('critical');
    expect(dead.alerts.map((item) => item.code)).toContain('npc.queue.dead');

    const failed = evaluateWorldSafety(
      healthy({
        queue: {
          pending: 0,
          processing: 0,
          failed: 6,
          dead: 0,
          oldestPendingMs: null,
          cycleMs: 60_000,
        },
      }),
    );
    expect(failed.status).toBe('attention');
    expect(failed.alerts[0]?.code).toBe('npc.queue.failures');
  });

  it('escala la cola vencida por antigüedad', () => {
    const warning = evaluateWorldSafety(
      healthy({
        queue: {
          pending: 4,
          processing: 0,
          failed: 0,
          dead: 0,
          oldestPendingMs: NOW - 60 * 60_000 - 4 * 60_000,
          cycleMs: 60_000,
        },
      }),
    );
    expect(warning.status).toBe('attention');
    expect(warning.alerts[0]?.code).toBe('npc.queue.backlog');

    const critical = evaluateWorldSafety(
      healthy({
        queue: {
          pending: 4,
          processing: 0,
          failed: 0,
          dead: 0,
          oldestPendingMs: NOW - 60 * 60_000 - 10 * 60_000,
          cycleMs: 60_000,
        },
      }),
    );
    expect(critical.status).toBe('critical');
  });

  it('detecta NPC sin simular y narrativa atrasada', () => {
    const stalled = evaluateWorldSafety(
      healthy({
        agents: { active: 6, maxLastSimulatedTick: 50, minLastSimulatedTick: 20 },
        narrative: { lastBeatAtMs: NOW - 25 * 60 * 60_000 },
      }),
    );
    expect(stalled.alerts.map((item) => item.code)).toEqual([
      'npc.simulation.stalled',
      'narrative.stalled',
    ]);
    expect(stalled.alerts.every((item) => item.severity === 'warning')).toBe(true);
  });

  it('avisa de narrativa ausente solo después del periodo de gracia', () => {
    const young = evaluateWorldSafety(
      healthy({
        clock: { epochMs: NOW - 2 * 60 * 60_000, lastRealMs: NOW, tickMs: 60_000 },
        narrative: { lastBeatAtMs: null },
      }),
    );
    expect(young.alerts).toEqual([]);

    const old = evaluateWorldSafety(
      healthy({
        clock: { epochMs: NOW - 13 * 60 * 60_000, lastRealMs: NOW, tickMs: 60_000 },
        narrative: { lastBeatAtMs: null },
      }),
    );
    expect(old.alerts[0]?.code).toBe('narrative.missing');
  });

  it('detecta desfase de reloj y valida la política', () => {
    const future = evaluateWorldSafety(
      healthy({
        clock: {
          epochMs: NOW - 60 * 60_000,
          lastRealMs: NOW + 10 * 60_000,
          tickMs: 60_000,
        },
      }),
    );
    expect(future.alerts[0]?.code).toBe('world.clock.future');
    expect(() =>
      evaluateWorldSafety(healthy(), { ...WORLD_SAFETY_POLICY_V1, workerStaleMs: 0 }),
    ).toThrow('umbrales');
    expect(() => evaluateWorldSafety(healthy({ nowTicks: -1 }))).toThrow('nowTicks');
  });
});
