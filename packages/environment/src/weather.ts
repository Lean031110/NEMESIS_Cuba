import type { WeatherCondition, WeatherQuery, WeatherSeason, WeatherState } from './types.js';

const HAVANA = 'America/Havana';

function stableHash(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function localParts(
  nowMs: number,
  timeZone: string,
): { year: number; month: number; day: number; hour: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(nowMs));
  const value = (type: string): number =>
    Number(parts.find((part) => part.type === type)?.value ?? '0');
  return { year: value('year'), month: value('month'), day: value('day'), hour: value('hour') };
}

function segmentOf(hour: number): WeatherState['segment'] {
  if (hour < 6) return 'dawn';
  if (hour < 12) return 'morning';
  if (hour < 18) return 'afternoon';
  return 'evening';
}

function seasonOf(month: number): WeatherSeason {
  return month >= 5 && month <= 10 ? 'rainy' : 'dry';
}

function pickCondition(
  season: WeatherSeason,
  segment: WeatherState['segment'],
  roll: number,
): WeatherCondition {
  const table: Record<
    WeatherSeason,
    Record<WeatherState['segment'], readonly WeatherCondition[]>
  > = {
    dry: {
      dawn: ['clear', 'clear', 'partly_cloudy', 'cloudy'],
      morning: ['clear', 'clear', 'partly_cloudy', 'partly_cloudy'],
      afternoon: ['clear', 'partly_cloudy', 'partly_cloudy', 'cloudy'],
      evening: ['clear', 'partly_cloudy', 'cloudy', 'cloudy'],
    },
    rainy: {
      dawn: ['partly_cloudy', 'cloudy', 'cloudy', 'rain'],
      morning: ['clear', 'partly_cloudy', 'cloudy', 'rain'],
      afternoon: ['partly_cloudy', 'cloudy', 'rain', 'storm'],
      evening: ['cloudy', 'cloudy', 'rain', 'rain'],
    },
  };
  const options = table[season][segment];
  return options[Math.floor(roll * options.length)] ?? options[0] ?? 'clear';
}

function temperatureFor(
  month: number,
  hour: number,
  condition: WeatherCondition,
  jitter: number,
): number {
  const monthlyBase = 23 + Math.cos(((month - 8) / 12) * Math.PI * 2) * 4;
  const dailySwing = Math.sin(((hour - 9) / 24) * Math.PI * 2) * 3.5;
  const solar = hour >= 10 && hour <= 16 ? 2 : 0;
  const adjustment = condition === 'rain' ? -2 : condition === 'storm' ? -3 : 0;
  return Math.round(monthlyBase + dailySwing + solar + adjustment + jitter);
}

function summarized(condition: WeatherCondition, temperatureC: number, windKph: number): string {
  const sky: Record<WeatherCondition, string> = {
    clear: 'Cielo despejado',
    partly_cloudy: 'Parcialmente nublado',
    cloudy: 'Nublado',
    rain: 'Lluvia intermitente',
    storm: 'Tormenta eléctrica',
    heat: 'Calor fuerte',
  };
  const comfort =
    temperatureC >= 33
      ? 'con calor bochornoso'
      : temperatureC <= 21
        ? 'con aire fresco'
        : 'con temperatura agradable';
  const wind =
    windKph >= 25 ? 'y viento fresco' : windKph >= 12 ? 'y brisa ligera' : 'y poco viento';
  return `${sky[condition]}, ${temperatureC} °C ${comfort} ${wind}.`;
}

/**
 * Clima determinista por mundo, día y franja. No usa red ni azar global: el
 * mismo instante produce siempre el mismo parte.
 */
export function weatherFor(query: WeatherQuery): WeatherState {
  const timeZone = query.timeZone ?? HAVANA;
  const local = localParts(query.nowMs, timeZone);
  const dayKey = `${local.year}-${String(local.month).padStart(2, '0')}-${String(local.day).padStart(2, '0')}`;
  const segment = segmentOf(local.hour);
  const season = seasonOf(local.month);
  const roll = stableHash(`${query.worldId}:${dayKey}:${segment}:weather`) / 0xffffffff;
  const jitterRoll = stableHash(`${query.worldId}:${dayKey}:${segment}:temp`) / 0xffffffff;
  const jitter = (jitterRoll - 0.5) * 1.6;
  let condition = pickCondition(season, segment, roll);
  const temperatureC = temperatureFor(local.month, local.hour, condition, jitter);
  if (condition === 'clear' && temperatureC >= 33) condition = 'heat';
  const humidity = Math.min(
    96,
    Math.round(
      (season === 'rainy' ? 72 : 58) +
        (condition === 'rain' ? 16 : condition === 'storm' ? 20 : 0) +
        (segment === 'dawn' ? 8 : 0),
    ),
  );
  const windKph = Math.round(
    6 +
      (stableHash(`${dayKey}:${segment}:wind:${query.worldId}`) % 240) / 10 +
      (condition === 'storm' ? 12 : 0),
  );
  return {
    condition,
    season,
    temperatureC,
    humidity,
    windKph,
    summary: summarized(condition, temperatureC, windKph),
    isDaylight: local.hour >= 6 && local.hour < 19,
    dayKey,
    segment,
  };
}
