/**
 * Reloj del mundo. Internamente todo son instantes UTC (epoch ms); la
 * presentación usa la zona IANA America/Havana (TIME-001, doc 07), nunca un
 * offset fijo. Portado del prototipo con veredicto KEEP (doc 51, matriz de
 * reutilización): la lógica es correcta y las pruebas son nuevas.
 */

const HAVANA = 'America/Havana';

const fullFormatter = new Intl.DateTimeFormat('es-CU', {
  timeZone: HAVANA,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

export interface HavanaParts {
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
  second: string;
  dayKey: string;
}

export function havanaParts(now: number): HavanaParts {
  const parts = fullFormatter.formatToParts(new Date(now));
  const get = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? '00';
  const year = get('year');
  const month = get('month');
  const day = get('day');

  return {
    year,
    month,
    day,
    hour: get('hour'),
    minute: get('minute'),
    second: get('second'),
    dayKey: `${year}-${month}-${day}`,
  };
}

export function formatHavanaTime(now: number): string {
  const parts = havanaParts(now);
  return `${parts.hour}:${parts.minute}:${parts.second}`;
}

export function formatHavanaDate(now: number): string {
  const parts = havanaParts(now);
  return `${parts.day}/${parts.month}/${parts.year}`;
}

export function havanaDayKey(now: number): string {
  return havanaParts(now).dayKey;
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;

  if (minutes === 0) return `${rest} s`;
  return `${minutes} min ${rest.toString().padStart(2, '0')} s`;
}
