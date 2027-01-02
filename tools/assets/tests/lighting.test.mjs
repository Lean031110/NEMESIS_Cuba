import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DAY_PHASES,
  LIGHTING_KEYFRAMES,
  PHASE_BOUNDARIES,
  buildDayNightTable,
  computeLighting,
  havanaMinuteOfDay,
  lampsLit,
  lightingForMinute,
  phaseForMinute,
  tableIndexForMinute,
  windowsLit,
} from '../src/lighting.mjs';
import { WORLD_PALETTE, worldColor } from '../src/palette.mjs';

test('cada minuto del día cae en una fase y los límites son exactos', () => {
  const seen = new Set();
  for (let minute = 0; minute < 1440; minute += 1) {
    const phase = phaseForMinute(minute);
    assert.ok(DAY_PHASES.includes(phase));
    seen.add(phase);
  }
  assert.equal(seen.size, DAY_PHASES.length);
  for (const boundary of PHASE_BOUNDARIES) {
    assert.equal(phaseForMinute(boundary.from), boundary.phase);
    if (boundary.to < 1440) assert.notEqual(phaseForMinute(boundary.to), boundary.phase);
  }
  assert.equal(phaseForMinute(-1), 'night');
  assert.equal(phaseForMinute(1440), 'late_night');
});

test('el estado visual es determinista y puro', () => {
  const first = lightingForMinute(725);
  const second = lightingForMinute(725);
  assert.deepEqual(first, second);
  const instant = Date.UTC(2026, 4, 20, 18, 30);
  assert.deepEqual(computeLighting(instant), computeLighting(instant));
});

test('usa America/Havana con horario real, no un offset fijo', () => {
  // Enero: UTC-5. 17:00Z = 12:00 en La Habana.
  assert.equal(havanaMinuteOfDay(Date.UTC(2026, 0, 15, 17, 0)), 12 * 60);
  // Julio: UTC-4. 16:00Z = 12:00 en La Habana.
  assert.equal(havanaMinuteOfDay(Date.UTC(2026, 6, 15, 16, 0)), 12 * 60);
  assert.equal(computeLighting(Date.UTC(2026, 0, 15, 17, 0)).phase, 'midday');
});

test('el tinte nocturno es más intenso que el diurno y enciende luces', () => {
  const night = lightingForMinute(0);
  const midday = lightingForMinute(720);
  assert.ok(night.ambient.alpha > midday.ambient.alpha);
  assert.equal(windowsLit(night), true);
  assert.equal(lampsLit(night), true);
  assert.equal(windowsLit(midday), false);
  assert.equal(lampsLit(midday), false);
  assert.ok(night.shadow.lengthFactor > midday.shadow.lengthFactor);
});

test('el tinte se mantiene dentro de rangos válidos todo el día', () => {
  for (let minute = 0; minute < 1440; minute += 5) {
    const state = lightingForMinute(minute);
    assert.ok(state.ambient.alpha >= 0 && state.ambient.alpha <= 0.6);
    assert.match(state.ambient.color, /^#[0-9a-f]{6}$/);
    assert.ok(state.windowLight >= 0 && state.windowLight <= 1);
    assert.ok(state.lampLight >= 0 && state.lampLight <= 1);
    assert.ok(state.shadow.azimuthDeg >= 0 && state.shadow.azimuthDeg <= 360);
  }
});

test('la tabla precalculada coincide con el cálculo directo y se indexa por minuto', () => {
  const table = buildDayNightTable({ stepMinutes: 10 });
  assert.equal(table.format, 'nemesis.day-night/1');
  assert.equal(table.samples.length, 144);
  assert.deepEqual(table.samples[0], lightingForMinute(0));
  assert.deepEqual(table.samples[72], lightingForMinute(720));
  assert.equal(tableIndexForMinute(table, 0), 0);
  assert.equal(tableIndexForMinute(table, 1440), 0);
  assert.equal(tableIndexForMinute(table, 725), 72);
  assert.throws(() => buildDayNightTable({ stepMinutes: 7 }), /1440/);
});

test('el módulo no muta el instante del reloj global', () => {
  const instant = Date.UTC(2026, 11, 31, 23, 59);
  const state = computeLighting(instant);
  assert.equal(state.worldTimeMs, instant);
  assert.equal(new Date(instant).toISOString(), '2026-12-31T23:59:00.000Z');
});

test('la tabla del cliente cubre todas las fases', () => {
  const table = buildDayNightTable();
  const phases = new Set(table.samples.map((sample) => sample.phase));
  for (const phase of DAY_PHASES) assert.ok(phases.has(phase), `falta ${phase}`);
});

test('cada fotograma clave usa un color definido de la paleta', () => {
  for (const keyframe of LIGHTING_KEYFRAMES) {
    assert.match(keyframe.color, /^#[0-9a-f]{6}$/i, `color inválido en minuto ${keyframe.minute}`);
  }
  for (const [family, colors] of Object.entries(WORLD_PALETTE)) {
    assert.equal(worldColor(family, 0), colors[0]);
    assert.throws(() => worldColor(family, colors.length), /fuera de rango/);
  }
  assert.throws(() => worldColor('familia-inexistente', 0), /desconocida/);
});

test('el atardecer no se pinta de negro', () => {
  const sunset = lightingForMinute(1020);
  assert.equal(sunset.phase, 'sunset');
  assert.notEqual(sunset.ambient.color, '#000000');
  const [red, green, blue] = sunset.ambient.color
    .slice(1)
    .match(/.{2}/g)
    .map((channel) => Number.parseInt(channel, 16));
  assert.ok(red > blue, 'el atardecer debe ser cálido, no frío');
  assert.ok(green > blue);
});
