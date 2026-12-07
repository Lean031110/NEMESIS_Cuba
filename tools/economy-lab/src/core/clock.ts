/**
 * Reloj de simulación determinista.
 *
 * El instante canónico es un minuto entero desde el inicio del escenario. La
 * presentación usa America/Havana mediante Intl, nunca un offset fijo, para que
 * los cambios de horario de la zona no alteren cálculos ni se codifiquen a mano.
 * La simulación puede avanzar más rápido que 1:1, pero el sello de cada evento
 * conserva el minuto virtual exacto y el orden.
 */

export const HAVANA_TIME_ZONE = 'America/Havana';

export interface CalendarDate {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

export class SimClock {
  readonly startIso: string;
  #minute: number;

  constructor(startIso: string, startMinute = 0) {
    const parsed = Date.parse(startIso);
    if (Number.isNaN(parsed)) throw new Error(`fecha inicial inválida: ${startIso}`);
    this.startIso = new Date(parsed).toISOString();
    if (!Number.isInteger(startMinute) || startMinute < 0)
      throw new RangeError('minuto inicial inválido');
    this.#minute = startMinute;
  }

  get minute(): number {
    return this.#minute;
  }

  get dayIndex(): number {
    return Math.floor(this.#minute / 1440);
  }

  get minuteOfDay(): number {
    return this.#minute % 1440;
  }

  get epochMs(): number {
    return Date.parse(this.startIso) + this.#minute * 60_000;
  }

  now(): Date {
    return new Date(this.epochMs);
  }

  advance(minutes: number): void {
    if (!Number.isInteger(minutes) || minutes < 0) throw new RangeError('avance inválido');
    this.#minute += minutes;
  }

  /** Fecha y hora en la zona de presentación del juego. */
  havana(): CalendarDate {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: HAVANA_TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = formatter.formatToParts(this.now());
    const pick = (type: string): number =>
      Number(parts.find((part) => part.type === type)?.value ?? '0');
    const hour = pick('hour');
    return {
      year: pick('year'),
      month: pick('month'),
      day: pick('day'),
      hour: hour === 24 ? 0 : hour,
      minute: pick('minute'),
    };
  }

  /** "2026-12-03 14:05 (America/Havana)". */
  formatHavana(): string {
    const date = this.havana();
    const pad = (value: number): string => value.toString().padStart(2, '0');
    return `${date.year}-${pad(date.month)}-${pad(date.day)} ${pad(date.hour)}:${pad(date.minute)} (${HAVANA_TIME_ZONE})`;
  }

  /** Día de calendario de La Habana como YYYY-MM-DD, base de periodos de bodega. */
  havanaDayKey(): string {
    const date = this.havana();
    return `${date.year}-${date.month.toString().padStart(2, '0')}-${date.day.toString().padStart(2, '0')}`;
  }

  /** Semana ISO lógica del mundo: días transcurridos / 7, estable y sin tzdata. */
  worldWeek(offsetDays = 0): number {
    return Math.floor((this.dayIndex + offsetDays) / 7);
  }
}
