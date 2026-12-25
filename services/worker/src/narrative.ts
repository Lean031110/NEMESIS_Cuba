import { weatherFor } from '@nemesis/environment';

/** Un latido narrativo cada seis horas de juego con el tick estándar de 60 s. */
export const NARRATIVE_CYCLE_TICKS = 360;

export function narrativeBeatKey(tick: number, cycleTicks = NARRATIVE_CYCLE_TICKS): string {
  if (!Number.isSafeInteger(tick) || tick < 0) throw new Error('tick inválido para narrativa');
  if (!Number.isSafeInteger(cycleTicks) || cycleTicks < 1) {
    throw new Error('cycleTicks inválido para narrativa');
  }
  return `narrative:${Math.floor(tick / cycleTicks)}`;
}

/** Etiquetas escritas del contexto; no se generan con modelos. */
export function narrativeTags(worldId: string, nowMs: number): string[] {
  const weather = weatherFor({ worldId, nowMs });
  return [weather.condition, weather.season, weather.segment, weather.isDaylight ? 'dia' : 'noche'];
}
