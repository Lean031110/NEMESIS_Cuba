export type MissionAvailability = 'scheduled' | 'available' | 'expired';

export interface MissionWindow {
  readonly startsAtMs: number | null;
  readonly expiresAtMs: number | null;
}

export class MissionWindowError extends Error {
  readonly code = 'invalid_mission_window';

  constructor(message: string) {
    super(message);
    this.name = 'MissionWindowError';
  }
}

function isTimestamp(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

export function assertMissionWindow(window: MissionWindow): void {
  const { startsAtMs, expiresAtMs } = window;
  if (startsAtMs !== null && !isTimestamp(startsAtMs)) {
    throw new MissionWindowError('startsAtMs debe ser un entero seguro >= 0 o null');
  }
  if (expiresAtMs !== null && !isTimestamp(expiresAtMs)) {
    throw new MissionWindowError('expiresAtMs debe ser un entero seguro >= 0 o null');
  }
  if (startsAtMs !== null && expiresAtMs !== null && expiresAtMs <= startsAtMs) {
    throw new MissionWindowError('expiresAtMs debe ser posterior a startsAtMs');
  }
}

export function missionAvailability(window: MissionWindow, nowMs: number): MissionAvailability {
  assertMissionWindow(window);
  if (!isTimestamp(nowMs)) {
    throw new MissionWindowError('nowMs debe ser un entero seguro >= 0');
  }
  if (window.startsAtMs !== null && nowMs < window.startsAtMs) return 'scheduled';
  if (window.expiresAtMs !== null && nowMs >= window.expiresAtMs) return 'expired';
  return 'available';
}

export function isMissionClaimable(window: MissionWindow, nowMs: number): boolean {
  return missionAvailability(window, nowMs) === 'available';
}
