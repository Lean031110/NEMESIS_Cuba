/**
 * Ciclo de día y noche: derivación visual a partir del reloj global.
 *
 * Regla de autoridad (docs/world y doc 07): este módulo no avanza, pausa ni
 * altera el reloj del mundo. Recibe un instante UTC ya confirmado por el
 * servidor y devuelve un estado visual. Es una función pura: la misma entrada
 * produce la misma salida y no guarda estado.
 *
 * Optimización (doc 24 §11): no se generan versiones nocturnas de cada asset.
 * Se aplica una capa de tinte ambiental y se encienden ventanas y farolas
 * mediante los valores de intensidad. La tabla de 10 minutos se precalcula
 * aquí para que el cliente solo indexe, sin trigonometría por frame.
 *
 * Los valores horarios son TEST_ONLY: `LIGHT-001` está PENDING_OWNER en el
 * registro de parámetros. La forma de la curva es implementación; los umbrales
 * finales requieren aprobación artística.
 */
import { hexToRgb, worldColor } from './palette.mjs';

export const TIMEZONE = 'America/Havana';

export const DAY_PHASES = Object.freeze([
  'late_night',
  'dawn',
  'morning',
  'midday',
  'afternoon',
  'sunset',
  'night',
]);

/** Etiquetas visibles; no introducen horas nuevas, solo nombran la fase. */
export const DAY_PHASE_LABELS = Object.freeze({
  late_night: 'Madrugada',
  dawn: 'Amanecer',
  morning: 'Mañana',
  midday: 'Mediodía',
  afternoon: 'Tarde',
  sunset: 'Atardecer',
  night: 'Noche',
});

/** Límites en minutos locales de America/Havana. TEST_ONLY. */
export const PHASE_BOUNDARIES = Object.freeze([
  { phase: 'late_night', from: 0, to: 300 },
  { phase: 'dawn', from: 300, to: 420 },
  { phase: 'morning', from: 420, to: 660 },
  { phase: 'midday', from: 660, to: 840 },
  { phase: 'afternoon', from: 840, to: 1020 },
  { phase: 'sunset', from: 1020, to: 1140 },
  { phase: 'night', from: 1140, to: 1440 },
]);

/**
 * Fotogramas clave del tinte ambiental. Entre dos claves se interpola en
 * sRGB (suficiente para una capa de color plana) y la tabla resultante se
 * serializa para el cliente.
 */
export const LIGHTING_KEYFRAMES = Object.freeze([
  {
    minute: 0,
    color: worldColor('nightIndigo', 2),
    alpha: 0.5,
    windowLight: 0.9,
    lampLight: 1,
    shadowAlpha: 0.12,
    shadowLength: 1,
    azimuthDeg: 0,
  },
  {
    minute: 300,
    color: worldColor('nightIndigo', 3),
    alpha: 0.42,
    windowLight: 0.65,
    lampLight: 0.85,
    shadowAlpha: 0.14,
    shadowLength: 1.4,
    azimuthDeg: 70,
  },
  {
    minute: 420,
    color: worldColor('shadowViolet', 2),
    alpha: 0.26,
    windowLight: 0.2,
    lampLight: 0.3,
    shadowAlpha: 0.16,
    shadowLength: 1.7,
    azimuthDeg: 95,
  },
  {
    minute: 660,
    color: worldColor('cream', 1),
    alpha: 0.06,
    windowLight: 0,
    lampLight: 0,
    shadowAlpha: 0.18,
    shadowLength: 0.7,
    azimuthDeg: 130,
  },
  {
    minute: 840,
    color: worldColor('white', 2),
    alpha: 0.02,
    windowLight: 0,
    lampLight: 0,
    shadowAlpha: 0.16,
    shadowLength: 0.35,
    azimuthDeg: 180,
  },
  {
    minute: 1020,
    color: worldColor('agedGold', 2),
    alpha: 0.08,
    windowLight: 0.05,
    lampLight: 0,
    shadowAlpha: 0.18,
    shadowLength: 0.8,
    azimuthDeg: 225,
  },
  {
    minute: 1140,
    color: worldColor('coral', 1),
    alpha: 0.22,
    windowLight: 0.35,
    lampLight: 0.45,
    shadowAlpha: 0.15,
    shadowLength: 1.6,
    azimuthDeg: 260,
  },
  {
    minute: 1260,
    color: worldColor('nightIndigo', 2),
    alpha: 0.46,
    windowLight: 0.8,
    lampLight: 0.95,
    shadowAlpha: 0.13,
    shadowLength: 1.1,
    azimuthDeg: 300,
  },
  {
    minute: 1440,
    color: worldColor('nightIndigo', 2),
    alpha: 0.5,
    windowLight: 0.9,
    lampLight: 1,
    shadowAlpha: 0.12,
    shadowLength: 1,
    azimuthDeg: 360,
  },
]);

/** Fase del día para un minuto local. Los límites son inclusivos a la izquierda. */
export function phaseForMinute(minuteOfDay) {
  const minute = ((Math.floor(minuteOfDay) % 1440) + 1440) % 1440;
  for (const entry of PHASE_BOUNDARIES) {
    if (minute >= entry.from && minute < entry.to) return entry.phase;
  }
  return 'night';
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpColor(left, right, t) {
  const from = hexToRgb(left);
  const to = hexToRgb(right);
  return [
    Math.round(lerp(from[0], to[0], t)),
    Math.round(lerp(from[1], to[1], t)),
    Math.round(lerp(from[2], to[2], t)),
  ];
}

function rgbToHex(rgb) {
  return `#${rgb.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
}

/** Interpola el estado visual para un minuto local del día. */
export function lightingForMinute(minuteOfDay) {
  const minute = ((Number(minuteOfDay) % 1440) + 1440) % 1440;
  let left = LIGHTING_KEYFRAMES[0];
  let right = LIGHTING_KEYFRAMES[LIGHTING_KEYFRAMES.length - 1];
  for (let index = 1; index < LIGHTING_KEYFRAMES.length; index += 1) {
    if (minute <= LIGHTING_KEYFRAMES[index].minute) {
      left = LIGHTING_KEYFRAMES[index - 1];
      right = LIGHTING_KEYFRAMES[index];
      break;
    }
  }
  const span = right.minute - left.minute || 1;
  const t = (minute - left.minute) / span;
  const phase = phaseForMinute(minute);
  return {
    minuteOfDay: minute,
    phase,
    label: DAY_PHASE_LABELS[phase],
    ambient: {
      color: rgbToHex(lerpColor(left.color, right.color, t)),
      alpha: Math.round(lerp(left.alpha, right.alpha, t) * 1000) / 1000,
    },
    windowLight: Math.round(lerp(left.windowLight, right.windowLight, t) * 100) / 100,
    lampLight: Math.round(lerp(left.lampLight, right.lampLight, t) * 100) / 100,
    shadow: {
      alpha: Math.round(lerp(left.shadowAlpha, right.shadowAlpha, t) * 1000) / 1000,
      lengthFactor: Math.round(lerp(left.shadowLength, right.shadowLength, t) * 100) / 100,
      azimuthDeg: Math.round(lerp(left.azimuthDeg, right.azimuthDeg, t)),
    },
    profile: 'test-only',
    mode: 'overlay',
  };
}

/**
 * Minuto local de America/Havana para un instante UTC.
 *
 * Usa la zona IANA (TIME-001), nunca un offset fijo: el horario de verano de
 * La Habana cambia dos veces al año.
 */
export function havanaMinuteOfDay(worldTimeMs, timeZone = TIMEZONE) {
  if (!Number.isFinite(worldTimeMs)) throw new Error('worldTimeMs debe ser un instante válido');
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(new Date(worldTimeMs));
  const hour = Number(parts.find((part) => part.type === 'hour')?.value ?? '0');
  const minute = Number(parts.find((part) => part.type === 'minute')?.value ?? '0');
  return ((hour % 24) * 60 + minute) % 1440;
}

/**
 * Estado visual para un instante del reloj global.
 *
 * No muta ni lee estado previo: dos llamadas con el mismo instante devuelven el
 * mismo objeto. El motor puede pausar el render y el tiempo del mundo seguirá
 * avanzando en el servidor.
 */
export function computeLighting(worldTimeMs, options = {}) {
  const minuteOfDay = havanaMinuteOfDay(worldTimeMs, options.timeZone ?? TIMEZONE);
  return { ...lightingForMinute(minuteOfDay), worldTimeMs };
}

/** Tabla precalculada para el cliente: 144 muestras de 10 minutos. */
export function buildDayNightTable(options = {}) {
  const stepMinutes = options.stepMinutes ?? 10;
  if (!Number.isInteger(stepMinutes) || 1440 % stepMinutes !== 0) {
    throw new Error('stepMinutes debe dividir 1440 exactamente');
  }
  const samples = [];
  for (let minute = 0; minute < 1440; minute += stepMinutes) {
    samples.push(lightingForMinute(minute));
  }
  return {
    format: 'nemesis.day-night/1',
    profile: 'test-only',
    timezone: options.timeZone ?? TIMEZONE,
    stepMinutes,
    note: 'Valores TEST_ONLY: LIGHT-001 está PENDING_OWNER. No sustituyen la aprobación artística ni la simulación del servidor.',
    samples,
  };
}

/** Índice de la muestra que corresponde a un minuto local. */
export function tableIndexForMinute(table, minuteOfDay) {
  const minute = ((Math.floor(minuteOfDay) % 1440) + 1440) % 1440;
  const index = Math.floor(minute / table.stepMinutes) % table.samples.length;
  return index;
}

/** Ventanas iluminadas: solo presentación; no cambia el estado de la entidad. */
export function windowsLit(lighting) {
  return lighting.windowLight >= 0.5;
}

/** Farolas encendidas por umbral de intensidad. */
export function lampsLit(lighting) {
  return lighting.lampLight >= 0.5;
}
