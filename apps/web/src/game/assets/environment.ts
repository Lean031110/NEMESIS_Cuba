/**
 * Entorno visual: luz del día y estado del clima.
 *
 * Los datos vienen de `tools/assets` (`day-night.json`, `environment.json`).
 * Aquí no se calcula física ni meteorología: se indexa una tabla ya aprobada
 * por el generador y se expone de forma tipada.
 *
 * Autoridad: el reloj del mundo es del servidor. Este módulo recibe un instante
 * confirmado y devuelve el tinte que corresponde; nunca avanza ni pausa el
 * tiempo. Si no hay reloj confirmado, no se inventa una hora: la capa se apaga.
 *
 * Por qué una tabla: doc 24 §11 pide no generar versiones nocturnas de cada
 * asset. Un tinte por capas más luces de ventana y farola da el mismo resultado
 * con una fracción del peso y sin romper el pixel art.
 */
import dayNightRaw from './data/day-night.json';
import environmentRaw from './data/environment.json';

export const DAY_NIGHT_FORMAT = 'nemesis.day-night/1';
export const ENVIRONMENT_FORMAT = 'nemesis.environment/1';
export const TIMEZONE = 'America/Havana';

export type DayPhase =
  'late_night' | 'dawn' | 'morning' | 'midday' | 'afternoon' | 'sunset' | 'night';

export interface LightingSample {
  readonly minuteOfDay: number;
  readonly phase: DayPhase;
  readonly label: string;
  readonly ambient: { readonly color: string; readonly alpha: number };
  readonly windowLight: number;
  readonly lampLight: number;
  readonly shadow: {
    readonly alpha: number;
    readonly lengthFactor: number;
    readonly azimuthDeg: number;
  };
  readonly profile: string;
  readonly mode: 'overlay';
}

export interface DayNightTable {
  readonly format: string;
  readonly profile: string;
  readonly timezone: string;
  readonly stepMinutes: number;
  readonly note: string;
  readonly samples: readonly LightingSample[];
}

export interface ClimateProfile {
  readonly id: string;
  readonly name: string;
  readonly coastalExposure: 'none' | 'partial' | 'high';
  readonly relief: 'plain' | 'hills' | 'mountains';
  readonly rainfall: 'low' | 'medium' | 'high';
  readonly wind: 'low' | 'medium' | 'high';
  readonly fog: 'low' | 'medium' | 'high';
  readonly humidity: 'low' | 'medium' | 'high';
  readonly droughtRisk: 'low' | 'medium' | 'high';
  readonly climateZone: string;
  readonly dataProvenance: 'illustrative' | string;
  readonly status: 'pending_simulation' | 'approved' | string;
}

export interface EnvironmentBundle {
  readonly format: string;
  readonly profile: string;
  readonly status: string;
  readonly note: string;
  readonly seasons: {
    readonly climate: readonly ('dry' | 'wet')[];
    readonly calendar: readonly ('winter' | 'spring' | 'summer' | 'autumn')[];
    readonly wetMonths: readonly number[];
    readonly dryMonths: readonly number[];
  };
  readonly weatherKinds: readonly string[];
  readonly disabledWeather: Readonly<Record<string, string>>;
  readonly presets: Readonly<Record<string, WeatherEffect>>;
  readonly profiles: readonly ClimateProfile[];
}

export interface WeatherEffect {
  readonly rainDensity: number;
  readonly fogAlpha: number;
  readonly windSway: number;
  readonly puddleChance: number;
  readonly dust: number;
  readonly tint: { readonly color: string | null; readonly alpha: number };
}

export const DAY_NIGHT = dayNightRaw as unknown as DayNightTable;
export const ENVIRONMENT = environmentRaw as unknown as EnvironmentBundle;

function assertDayNightTable(table: DayNightTable): void {
  if (table.format !== DAY_NIGHT_FORMAT) throw new Error('tabla día/noche con formato inválido');
  if (table.samples.length === 0) throw new Error('tabla día/noche vacía');
  if (1440 % table.stepMinutes !== 0) throw new Error('stepMinutes debe dividir 1440');
  if (table.samples.length !== 1440 / table.stepMinutes) {
    throw new Error('la tabla día/noche no cubre las 24 horas');
  }
}

function assertEnvironment(bundle: EnvironmentBundle): void {
  if (bundle.format !== ENVIRONMENT_FORMAT) throw new Error('paquete de entorno inválido');
  if (bundle.profiles.length === 0) throw new Error('paquete de entorno sin perfiles');
}

assertDayNightTable(DAY_NIGHT);
assertEnvironment(ENVIRONMENT);

/** Minuto local de La Habana, con horario de verano real (zona IANA). */
export function havanaMinuteOfDay(worldTimeMs: number, timeZone = TIMEZONE): number {
  if (!Number.isFinite(worldTimeMs)) throw new Error('worldTimeMs debe ser un instante válido');
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(worldTimeMs));
  const hour = Number(parts.find((part) => part.type === 'hour')?.value ?? '0');
  const minute = Number(parts.find((part) => part.type === 'minute')?.value ?? '0');
  return ((hour % 24) * 60 + minute) % 1440;
}

/** Muestra vigente para un minuto local. Tabla de 10 minutos; sin interpolar. */
export function lightingAtMinute(minuteOfDay: number): LightingSample {
  if (!Number.isFinite(minuteOfDay)) throw new Error('minuto inválido');
  const minute = ((Math.floor(minuteOfDay) % 1440) + 1440) % 1440;
  const index = Math.floor(minute / DAY_NIGHT.stepMinutes) % DAY_NIGHT.samples.length;
  const sample = DAY_NIGHT.samples[index];
  if (!sample) throw new Error(`la tabla día/noche no cubre el minuto ${minute}`);
  return sample;
}

/**
 * Tinte vigente para un instante confirmado del mundo.
 *
 * `null` devuelve `null`: sin reloj del servidor no hay noche inventada.
 */
export function lightingAt(worldTimeMs: number | null | undefined): LightingSample | null {
  if (worldTimeMs === null || worldTimeMs === undefined) return null;
  return lightingAtMinute(havanaMinuteOfDay(worldTimeMs));
}

export function ambientColorNumber(sample: LightingSample): number {
  return Number.parseInt(sample.ambient.color.slice(1), 16);
}

export function windowsLit(sample: LightingSample | null): boolean {
  return sample !== null && sample.windowLight >= 0.5;
}

export function lampsLit(sample: LightingSample | null): boolean {
  return sample !== null && sample.lampLight >= 0.5;
}

/** Estación por mes local, usando los rangos que publica el generador. */
export function seasonAt(worldTimeMs: number): {
  month: number;
  climateSeason: 'dry' | 'wet';
  calendarSeason: 'winter' | 'spring' | 'summer' | 'autumn';
} {
  const month = Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: TIMEZONE, month: '2-digit' })
      .formatToParts(new Date(worldTimeMs))
      .find((part) => part.type === 'month')?.value ?? '1',
  );
  const climateSeason = ENVIRONMENT.seasons.wetMonths.includes(month) ? 'wet' : 'dry';
  const calendarSeason =
    month === 12 || month <= 2
      ? 'winter'
      : month <= 5
        ? 'spring'
        : month <= 8
          ? 'summer'
          : 'autumn';
  return { month, climateSeason, calendarSeason };
}

export function climateProfile(id: string): ClimateProfile | null {
  return ENVIRONMENT.profiles.find((profile) => profile.id === id) ?? null;
}

/**
 * Estado de presentación del clima.
 *
 * Depende del campo `status` del paquete generado: mientras sea
 * `pending_simulation`, el juego no pinta lluvia ni niebla. Así no se presenta
 * un clima inventado como si fuera simulación aprobada.
 */
export function weatherPresentation(): {
  enabled: boolean;
  reason: string | null;
  presets: Readonly<Record<string, WeatherEffect>>;
} {
  const enabled = ENVIRONMENT.status === 'approved';
  return {
    enabled,
    reason: enabled ? null : 'PENDING_SIMULATION',
    presets: ENVIRONMENT.presets,
  };
}

export function weatherSupported(kind: string): boolean {
  return (
    ENVIRONMENT.weatherKinds.includes(kind) && !Object.hasOwn(ENVIRONMENT.disabledWeather, kind)
  );
}
