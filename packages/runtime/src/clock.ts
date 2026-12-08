/**
 * Reloj del mundo (doc 57 Fase 1).
 *
 * - El tiempo interno es un tick entero y monótono; nunca `Date.now()` dentro
 *   de los motores. Así el resultado es reproducible.
 * - UTC es la referencia; America/Havana es solo presentación (doc 03/48).
 * - El avance de ticks es explícito: un checkpoint restaurado continúa desde
 *   el mismo tick, sin adelantar ni repetir tiempo.
 */

export const HAVANA_TIME_ZONE = 'America/Havana';

/** Inicio ficticio del mundo: 2026-01-01T00:00:00Z. No es una fecha real de Cuba. */
export const WORLD_EPOCH_MS = Date.UTC(2026, 0, 1, 0, 0, 0, 0);

export interface WorldClock {
  /** Milisegundos del tick 0 (UTC). */
  readonly epochMs: number;
  /** Duración de un tick en milisegundos (> 0). */
  readonly tickMs: number;
  /** Tick actual, entero >= 0. */
  readonly tick: number;
}

export class ClockError extends Error {
  override readonly name: string = 'ClockError';
}

function assertInteger(value: number, label: string, min: number): void {
  if (!Number.isSafeInteger(value) || value < min) {
    throw new ClockError(`${label} debe ser un entero seguro >= ${min}; recibido ${value}`);
  }
}

export function createWorldClock(options: { epochMs?: number; tickMs?: number } = {}): WorldClock {
  const epochMs = options.epochMs ?? WORLD_EPOCH_MS;
  const tickMs = options.tickMs ?? 60_000;
  assertInteger(epochMs, 'epochMs', 0);
  assertInteger(tickMs, 'tickMs', 1);

  return Object.freeze({ epochMs, tickMs, tick: 0 });
}

export function validateClock(clock: WorldClock): WorldClock {
  assertInteger(clock.epochMs, 'epochMs', 0);
  assertInteger(clock.tickMs, 'tickMs', 1);
  assertInteger(clock.tick, 'tick', 0);
  return clock;
}

/** Milisegundos UTC del instante representado por el reloj. */
export function clockToUtcMs(clock: WorldClock): number {
  const elapsed = clock.tick * clock.tickMs;
  if (!Number.isSafeInteger(elapsed)) {
    throw new ClockError('desbordamiento al calcular el instante UTC del reloj');
  }
  return clock.epochMs + elapsed;
}

/** Devuelve un reloj nuevo avanzado `ticks`. No muta la entrada. */
export function advanceClock(clock: WorldClock, ticks: number): WorldClock {
  validateClock(clock);
  assertInteger(ticks, 'ticks', 0);
  const next = clock.tick + ticks;
  assertInteger(next, 'tick', 0);
  return Object.freeze({ epochMs: clock.epochMs, tickMs: clock.tickMs, tick: next });
}

const UTC_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

const HAVANA_FORMATTER = new Intl.DateTimeFormat('es-CU', {
  timeZone: HAVANA_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

function formatWith(formatter: Intl.DateTimeFormat, utcMs: number): string {
  const parts = formatter.formatToParts(new Date(utcMs));
  const read = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? '00';

  return `${read('year')}-${read('month')}-${read('day')}T${read('hour')}:${read('minute')}:${read('second')}`;
}

/** ISO-8601 en UTC (sin sufijo) del instante del reloj. */
export function formatUtc(clock: WorldClock): string {
  return formatWith(UTC_FORMATTER, clockToUtcMs(clock));
}

/** Fecha y hora de presentación en America/Havana (sin sufijo). */
export function formatHavana(clock: WorldClock): string {
  return formatWith(HAVANA_FORMATTER, clockToUtcMs(clock));
}

/** Offset real de La Habana (UTC-5 o UTC-4 según horario de verano) en minutos. */
export function havanaOffsetMinutes(clock: WorldClock): number {
  const utcMs = clockToUtcMs(clock);
  const parts = HAVANA_FORMATTER.formatToParts(new Date(utcMs));
  const read = (type: Intl.DateTimeFormatPartTypes): number =>
    Number.parseInt(parts.find((part) => part.type === type)?.value ?? '0', 10);

  const asIfUtc = Date.UTC(
    read('year'),
    read('month') - 1,
    read('day'),
    read('hour'),
    read('minute'),
    read('second'),
  );
  return Math.round((asIfUtc - utcMs) / 60_000);
}
