import { describe, expect, it } from 'vitest';
import {
  assertMissionWindow,
  isMissionClaimable,
  missionAvailability,
  MissionWindowError,
} from './mission.js';

describe('ventana de misión', () => {
  it('acepta ventanas abiertas y programadas', () => {
    expect(() => assertMissionWindow({ startsAtMs: null, expiresAtMs: null })).not.toThrow();
    expect(() => assertMissionWindow({ startsAtMs: 100, expiresAtMs: 200 })).not.toThrow();
  });

  it('distingue programada, disponible y caducada', () => {
    const window = { startsAtMs: 1_000, expiresAtMs: 2_000 };
    expect(missionAvailability(window, 999)).toBe('scheduled');
    expect(missionAvailability(window, 1_000)).toBe('available');
    expect(missionAvailability(window, 1_999)).toBe('available');
    expect(missionAvailability(window, 2_000)).toBe('expired');
    expect(isMissionClaimable(window, 1_500)).toBe(true);
    expect(isMissionClaimable(window, 2_000)).toBe(false);
  });

  it('trata una ventana sin límites como disponible', () => {
    expect(missionAvailability({ startsAtMs: null, expiresAtMs: null }, 0)).toBe('available');
  });

  it('rechaza instantes inválidos y ventanas invertidas', () => {
    expect(() => assertMissionWindow({ startsAtMs: -1, expiresAtMs: null })).toThrow(
      MissionWindowError,
    );
    expect(() => assertMissionWindow({ startsAtMs: 1.5, expiresAtMs: null })).toThrow(
      MissionWindowError,
    );
    expect(() => assertMissionWindow({ startsAtMs: 200, expiresAtMs: 200 })).toThrow(
      MissionWindowError,
    );
    expect(() => assertMissionWindow({ startsAtMs: 300, expiresAtMs: 200 })).toThrow(
      MissionWindowError,
    );
    expect(() => missionAvailability({ startsAtMs: null, expiresAtMs: null }, Number.NaN)).toThrow(
      MissionWindowError,
    );
  });

  it('es determinista', () => {
    const window = { startsAtMs: 10, expiresAtMs: 20 };
    expect(missionAvailability(window, 15)).toBe(missionAvailability(window, 15));
    expect(isMissionClaimable(window, 21)).toBe(isMissionClaimable(window, 21));
  });
});
