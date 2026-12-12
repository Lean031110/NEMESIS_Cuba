import { formatDuration } from '@nemesis/domain';
import type { MeterTone } from '../ui';
import type { Siesta } from './playerStatusApi';

export function moodLabel(mood: string): string {
  switch (mood) {
    case 'bien':
      return 'Bien';
    case 'neutral':
      return 'Neutral';
    case 'mal':
      return 'Mal';
    case 'hambriento':
      return 'Hambriento';
    case 'cansado':
      return 'Cansado';
    default:
      return mood === '' ? 'Sin datos' : mood;
  }
}

/** Umbrales de presentación, no reglas de juego. */
export function meterToneFor(value: number): MeterTone {
  if (value <= 20) return 'danger';
  if (value <= 40) return 'warning';
  return 'success';
}

export function isSiestaActive(siesta: Siesta | null, nowMs: number): boolean {
  return siesta !== null && nowMs < siesta.endsAtMs;
}

export function siestaRemainingLabel(siesta: Siesta, nowMs: number): string {
  const remainingMs = siesta.endsAtMs - nowMs;
  return remainingMs <= 0 ? 'Terminando…' : formatDuration(remainingMs / 1_000);
}
