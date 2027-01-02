/**
 * Estaciones y clima: configuración técnica por región.
 *
 * ADVERTENCIA DE DATOS: los perfiles de este archivo son ILUSTRATIVOS
 * (`dataProvenance: illustrative`, `status: pending_simulation`). No son
 * meteorología oficial ni sustituyen a INSMET (doc 26 §6). No hay parámetros
 * climáticos aprobados (`WEATHER-001` PENDING_SIMULATION), así que en modo
 * `production` el sistema responde deshabilitado y solo `preview` devuelve
 * efectos. El motor puede así construir y probar la capa visual sin presentar
 * datos inventados como reales.
 *
 * Cuba tiene estación lluviosa y seca, no cuatro estaciones térmicas: se
 * distingue `climateSeason` (wet/dry) de la etiqueta de calendario, y la nieve
 * está desactivada porque no corresponde al clima del juego.
 */
import { createRng, mixSeed } from './rng.mjs';

export const ENVIRONMENT_FORMAT = 'nemesis.environment/1';

export const CLIMATE_SEASONS = Object.freeze(['dry', 'wet']);

export const WEATHER_KINDS = Object.freeze([
  'clear',
  'cloudy',
  'rain',
  'storm',
  'windy',
  'fog',
  'drought',
  'snow',
]);

const EXPLICITLY_DISABLED_WEATHER = Object.freeze({
  snow: 'Cuba no tiene nieve estacional; el tipo existe por completitud y está desactivado.',
});

/** Etiquetas de calendario, solo para texto de interfaz. */
export const CALENDAR_SEASONS = Object.freeze(['winter', 'spring', 'summer', 'autumn']);

export const BIAS = Object.freeze(['low', 'medium', 'high']);

/**
 * Perfiles ilustrativos por provincia y municipio especial.
 *
 * `coastalExposure` describe la exposición del litoral provincial, no la de una
 * zona jugable concreta: VIS-001 exige declarar `environment_profile` por
 * asentamiento o chunk, y GEO-001 sigue pendiente.
 */
export const CLIMATE_PROFILES = Object.freeze({
  'cu-pinar-del-rio': profile(
    'Pinar del Río',
    'partial',
    'mountains',
    'medium',
    'medium',
    'high',
    'high',
    'low',
  ),
  'cu-artemisa': profile(
    'Artemisa',
    'high',
    'hills',
    'medium',
    'medium',
    'medium',
    'high',
    'medium',
  ),
  'cu-la-habana': profile(
    'La Habana',
    'high',
    'plain',
    'medium',
    'medium',
    'medium',
    'high',
    'medium',
  ),
  'cu-mayabeque': profile('Mayabeque', 'high', 'plain', 'medium', 'high', 'low', 'high', 'medium'),
  'cu-matanzas': profile('Matanzas', 'high', 'plain', 'medium', 'high', 'low', 'high', 'medium'),
  'cu-villa-clara': profile(
    'Villa Clara',
    'partial',
    'hills',
    'medium',
    'medium',
    'medium',
    'high',
    'medium',
  ),
  'cu-cienfuegos': profile(
    'Cienfuegos',
    'high',
    'plain',
    'medium',
    'medium',
    'medium',
    'high',
    'medium',
  ),
  'cu-sancti-spiritus': profile(
    'Sancti Spíritus',
    'partial',
    'mountains',
    'high',
    'medium',
    'high',
    'high',
    'low',
  ),
  'cu-ciego-de-avila': profile(
    'Ciego de Ávila',
    'high',
    'plain',
    'medium',
    'high',
    'low',
    'medium',
    'medium',
  ),
  'cu-camaguey': profile('Camagüey', 'high', 'plain', 'medium', 'high', 'low', 'medium', 'high'),
  'cu-las-tunas': profile('Las Tunas', 'high', 'plain', 'low', 'high', 'low', 'medium', 'high'),
  'cu-holguin': profile('Holguín', 'high', 'hills', 'medium', 'high', 'low', 'medium', 'high'),
  'cu-granma': profile('Granma', 'high', 'mountains', 'high', 'medium', 'medium', 'high', 'low'),
  'cu-santiago-de-cuba': profile(
    'Santiago de Cuba',
    'high',
    'mountains',
    'high',
    'medium',
    'high',
    'high',
    'low',
  ),
  'cu-guantanamo': profile('Guantánamo', 'high', 'mountains', 'low', 'high', 'low', 'low', 'high'),
  'cu-isla-de-la-juventud': profile(
    'Isla de la Juventud',
    'high',
    'plain',
    'medium',
    'high',
    'low',
    'high',
    'medium',
  ),
});

function profile(name, coastalExposure, relief, rainfall, wind, fog, humidity, droughtRisk) {
  return Object.freeze({
    id: null,
    name,
    coastalExposure,
    relief,
    rainfall,
    wind,
    fog,
    humidity,
    droughtRisk,
    climateZone: 'tropical_wet_dry',
    dataProvenance: 'illustrative',
    status: 'pending_simulation',
  });
}

export function listClimateProfileIds() {
  return Object.keys(CLIMATE_PROFILES).sort((a, b) => a.localeCompare(b));
}

export function getClimateProfile(id) {
  const profile = CLIMATE_PROFILES[id];
  return profile ? { ...profile, id } : null;
}

/** Estación climática cubana por mes (1–12). Nov–Abr seca, May–Oct lluviosa. */
export function climateSeasonForMonth(month) {
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error('month debe ser un entero entre 1 y 12');
  }
  return month >= 5 && month <= 10 ? 'wet' : 'dry';
}

/** Etiqueta de calendario (hemisferio norte). No implica clima templado. */
export function calendarSeasonForMonth(month) {
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error('month debe ser un entero entre 1 y 12');
  }
  if (month === 12 || month <= 2) return 'winter';
  if (month <= 5) return 'spring';
  if (month <= 8) return 'summer';
  return 'autumn';
}

/** Mes local de America/Havana para un instante UTC. */
export function havanaMonth(worldTimeMs, timeZone = 'America/Havana') {
  const formatter = new Intl.DateTimeFormat('en-GB', { timeZone, month: '2-digit' });
  const value = formatter
    .formatToParts(new Date(worldTimeMs))
    .find((part) => part.type === 'month');
  return Number(value?.value ?? '1');
}

export function seasonAt(worldTimeMs) {
  const month = havanaMonth(worldTimeMs);
  return {
    month,
    climateSeason: climateSeasonForMonth(month),
    calendarSeason: calendarSeasonForMonth(month),
  };
}

/** Presets visuales por tipo de tiempo. Todos los efectos están en [0,1]. */
export const WEATHER_EFFECTS = Object.freeze({
  clear: Object.freeze({
    rainDensity: 0,
    fogAlpha: 0,
    windSway: 0.12,
    puddleChance: 0,
    dust: 0,
    tint: Object.freeze({ color: null, alpha: 0 }),
  }),
  cloudy: Object.freeze({
    rainDensity: 0,
    fogAlpha: 0.04,
    windSway: 0.2,
    puddleChance: 0,
    dust: 0,
    tint: Object.freeze({ color: '#8b877e', alpha: 0.08 }),
  }),
  rain: Object.freeze({
    rainDensity: 0.5,
    fogAlpha: 0.06,
    windSway: 0.3,
    puddleChance: 0.4,
    dust: 0,
    tint: Object.freeze({ color: '#33406b', alpha: 0.12 }),
  }),
  storm: Object.freeze({
    rainDensity: 1,
    fogAlpha: 0.1,
    windSway: 0.9,
    puddleChance: 0.8,
    dust: 0,
    tint: Object.freeze({ color: '#141d33', alpha: 0.24 }),
  }),
  windy: Object.freeze({
    rainDensity: 0,
    fogAlpha: 0,
    windSway: 0.85,
    puddleChance: 0,
    dust: 0.25,
    tint: Object.freeze({ color: null, alpha: 0 }),
  }),
  fog: Object.freeze({
    rainDensity: 0,
    fogAlpha: 0.35,
    windSway: 0.05,
    puddleChance: 0,
    dust: 0,
    tint: Object.freeze({ color: '#c4c0b6', alpha: 0.18 }),
  }),
  drought: Object.freeze({
    rainDensity: 0,
    fogAlpha: 0,
    windSway: 0.15,
    puddleChance: 0,
    dust: 0.35,
    tint: Object.freeze({ color: '#d9b44a', alpha: 0.07 }),
  }),
  snow: Object.freeze({
    rainDensity: 0,
    fogAlpha: 0,
    windSway: 0,
    puddleChance: 0,
    dust: 0,
    tint: Object.freeze({ color: null, alpha: 0 }),
  }),
});

const BIAS_FACTOR = Object.freeze({ low: 0.55, medium: 1, high: 1.5 });

function clamp01(value) {
  return Math.min(1, Math.max(0, Math.round(value * 1000) / 1000));
}

export function weatherSupported(kind) {
  return WEATHER_KINDS.includes(kind) && !Object.hasOwn(EXPLICITLY_DISABLED_WEATHER, kind);
}

/**
 * Resuelve los efectos visuales para un perfil y un tiempo.
 *
 * @param {string} profileId id territorial del catálogo administrativo
 * @param {string} kind tipo de tiempo
 * @param {{season?:'dry'|'wet', mode?:'preview'|'production'}} options
 */
export function resolveWeatherEffects(profileId, kind, options = {}) {
  const profile = getClimateProfile(profileId);
  if (profile === null) {
    return { enabled: false, reason: 'UNKNOWN_CLIMATE_PROFILE', effects: null, profile: null };
  }
  if (!WEATHER_KINDS.includes(kind)) {
    return { enabled: false, reason: 'UNKNOWN_WEATHER_KIND', effects: null, profile };
  }
  if (!weatherSupported(kind)) {
    return {
      enabled: false,
      reason: 'WEATHER_NOT_APPLICABLE',
      message: EXPLICITLY_DISABLED_WEATHER[kind],
      effects: null,
      profile,
    };
  }
  const mode = options.mode ?? 'preview';
  if (mode === 'production' && profile.status !== 'approved') {
    return {
      enabled: false,
      reason: 'PENDING_SIMULATION',
      message: 'WEATHER-001 no está aprobado; el efecto climático permanece desactivado.',
      effects: null,
      profile,
    };
  }
  const season = options.season ?? 'dry';
  const preset = WEATHER_EFFECTS[kind];
  const rainFactor = BIAS_FACTOR[profile.rainfall] ?? 1;
  const windFactor = BIAS_FACTOR[profile.wind] ?? 1;
  const fogFactor = BIAS_FACTOR[profile.fog] ?? 1;
  const effects = {
    rainDensity: clamp01(preset.rainDensity * (season === 'wet' ? rainFactor : rainFactor * 0.6)),
    fogAlpha: clamp01(preset.fogAlpha * fogFactor),
    windSway: clamp01(preset.windSway * windFactor),
    puddleChance: clamp01(preset.puddleChance * (season === 'wet' ? rainFactor : rainFactor * 0.5)),
    dust: clamp01(preset.dust * (season === 'dry' ? (BIAS_FACTOR[profile.droughtRisk] ?? 1) : 0.4)),
    tint: preset.tint,
    // Las versiones nocturnas de un asset no se generan: el tinte y las luces
    // se aplican por capas sobre el mismo sprite.
    overlayOnly: true,
  };
  return {
    enabled: true,
    mode,
    reason: null,
    profile,
    season,
    kind,
    effects,
    note:
      mode === 'preview'
        ? 'Vista previa con datos ilustrativos; no representa una predicción real.'
        : 'Perfil aprobado.',
  };
}

/**
 * Tiempo simulado determinista por perfil, estación y bloque horario.
 *
 * Es el modo `simulated` de doc 26 §6, no un dato oficial. Nunca se presenta
 * como observación actual.
 */
export function pickSimulatedWeather(profileId, options = {}) {
  const profile = getClimateProfile(profileId);
  if (profile === null) throw new Error(`perfil climático desconocido: ${profileId}`);
  const season = options.season ?? 'dry';
  const hourBucket = Number.isFinite(options.hourBucket)
    ? Math.floor(options.hourBucket)
    : Math.floor((options.worldTimeMs ?? 0) / 3_600_000);
  const rng = createRng(mixSeed(options.seed ?? 'nemesis-weather', profileId, season, hourBucket));
  const weights = [
    ['clear', 40],
    ['cloudy', 22],
    ['rain', season === 'wet' ? 20 * (BIAS_FACTOR[profile.rainfall] ?? 1) : 5],
    ['storm', season === 'wet' ? 6 * (BIAS_FACTOR[profile.rainfall] ?? 1) : 1],
    ['windy', 8 * (BIAS_FACTOR[profile.wind] ?? 1)],
    ['fog', 5 * (BIAS_FACTOR[profile.fog] ?? 1)],
    ['drought', season === 'dry' ? 6 * (BIAS_FACTOR[profile.droughtRisk] ?? 1) : 0],
  ];
  const total = weights.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = rng.next() * total;
  for (const [kind, weight] of weights) {
    roll -= weight;
    if (roll <= 0) return kind;
  }
  return 'clear';
}

/** Paquete de entorno consumible por el cliente. */
export function buildEnvironmentBundle() {
  return {
    format: ENVIRONMENT_FORMAT,
    profile: 'illustrative',
    status: 'pending_simulation',
    note: 'Perfiles climáticos ilustrativos por provincia. No son observaciones de INSMET ni parámetros aprobados (WEATHER-001 PENDING_SIMULATION).',
    sources: [
      'docs/26_ENGINE_WORLD_SIMULATION_AI_NPC_WEATHER.md §6',
      'docs/art/SEASONAL_SYSTEM.md',
      'docs/art/WEATHER_SYSTEM.md',
    ],
    seasons: {
      climate: [...CLIMATE_SEASONS],
      calendar: [...CALENDAR_SEASONS],
      wetMonths: [5, 6, 7, 8, 9, 10],
      dryMonths: [11, 12, 1, 2, 3, 4],
    },
    weatherKinds: [...WEATHER_KINDS],
    disabledWeather: EXPLICITLY_DISABLED_WEATHER,
    presets: WEATHER_EFFECTS,
    profiles: listClimateProfileIds().map((id) => getClimateProfile(id)),
  };
}
