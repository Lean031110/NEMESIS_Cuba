import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  CLIMATE_PROFILES,
  WEATHER_KINDS,
  buildEnvironmentBundle,
  calendarSeasonForMonth,
  climateSeasonForMonth,
  getClimateProfile,
  havanaMonth,
  listClimateProfileIds,
  pickSimulatedWeather,
  resolveWeatherEffects,
  seasonAt,
  weatherSupported,
} from '../src/weather.mjs';

const reference = JSON.parse(
  readFileSync(
    new URL(
      '../../world-content/reference/cuba-administrative/cuba-administrative.json',
      import.meta.url,
    ),
    'utf8',
  ),
);

function provinceIds() {
  const cuba = reference.locations.find((location) => location.id === 'cu');
  return reference.locations
    .filter((location) => location.parentId === cuba?.id || location.parentId === 'cu')
    .filter((location) => location.id !== 'cu')
    .map((location) => location.id)
    .sort();
}

test('hay un perfil por provincia y municipio especial del catálogo', () => {
  assert.deepEqual(listClimateProfileIds(), provinceIds());
  assert.equal(listClimateProfileIds().length, 16);
  for (const id of listClimateProfileIds()) {
    const profile = getClimateProfile(id);
    assert.equal(profile.id, id);
    assert.ok(profile.name.length > 0);
    assert.equal(profile.dataProvenance, 'illustrative');
    assert.equal(profile.status, 'pending_simulation');
  }
  assert.equal(getClimateProfile('cu-narnia'), null);
});

test('los perfiles no son todos iguales: no se asume un clima único', () => {
  const signatures = new Set(
    Object.values(CLIMATE_PROFILES).map(
      (profile) =>
        `${profile.coastalExposure}|${profile.relief}|${profile.rainfall}|${profile.wind}|${profile.fog}|${profile.humidity}|${profile.droughtRisk}`,
    ),
  );
  assert.ok(signatures.size >= 8, `solo ${signatures.size} combinaciones distintas`);
});

test('estación climática cubana y etiqueta de calendario son conceptos distintos', () => {
  assert.equal(climateSeasonForMonth(5), 'wet');
  assert.equal(climateSeasonForMonth(10), 'wet');
  assert.equal(climateSeasonForMonth(11), 'dry');
  assert.equal(climateSeasonForMonth(1), 'dry');
  assert.equal(calendarSeasonForMonth(1), 'winter');
  assert.equal(calendarSeasonForMonth(7), 'summer');
  assert.throws(() => climateSeasonForMonth(13), /entre 1 y 12/);
  const season = seasonAt(Date.UTC(2026, 7, 1, 16, 0));
  assert.equal(season.month, 8);
  assert.equal(season.climateSeason, 'wet');
  assert.equal(season.calendarSeason, 'summer');
  assert.equal(havanaMonth(Date.UTC(2026, 0, 1, 4, 0)), 12);
});

test('la nieve existe como tipo pero está desactivada para Cuba', () => {
  assert.ok(WEATHER_KINDS.includes('snow'));
  assert.equal(weatherSupported('snow'), false);
  const result = resolveWeatherEffects('cu-la-habana', 'snow');
  assert.equal(result.enabled, false);
  assert.equal(result.reason, 'WEATHER_NOT_APPLICABLE');
});

test('en producción el clima sigue desactivado mientras el parámetro esté pendiente', () => {
  const production = resolveWeatherEffects('cu-camaguey', 'rain', { mode: 'production' });
  assert.equal(production.enabled, false);
  assert.equal(production.reason, 'PENDING_SIMULATION');
  const preview = resolveWeatherEffects('cu-camaguey', 'rain', { mode: 'preview', season: 'wet' });
  assert.equal(preview.enabled, true);
  assert.ok(preview.effects.rainDensity > 0);
  assert.equal(preview.effects.overlayOnly, true);
});

test('los efectos se mantienen en rango y dependen de la región', () => {
  const wetEast = resolveWeatherEffects('cu-guantanamo', 'rain', { season: 'wet' });
  const wetWest = resolveWeatherEffects('cu-sancti-spiritus', 'rain', { season: 'wet' });
  assert.ok(wetWest.effects.rainDensity > wetEast.effects.rainDensity);
  for (const id of listClimateProfileIds()) {
    for (const kind of WEATHER_KINDS) {
      const result = resolveWeatherEffects(id, kind, { season: 'wet' });
      if (!result.enabled) continue;
      for (const key of ['rainDensity', 'fogAlpha', 'windSway', 'puddleChance', 'dust']) {
        assert.ok(result.effects[key] >= 0 && result.effects[key] <= 1, `${id}/${kind}/${key}`);
      }
    }
  }
});

test('la sequía no se propone en estación lluviosa', () => {
  for (const id of listClimateProfileIds()) {
    for (let bucket = 0; bucket < 200; bucket += 1) {
      const kind = pickSimulatedWeather(id, { season: 'wet', hourBucket: bucket, seed: 's' });
      assert.notEqual(kind, 'drought', `${id} propuso sequía en estación lluviosa`);
    }
  }
});

test('el tiempo simulado es determinista y etiquetado como simulación', () => {
  const first = pickSimulatedWeather('cu-holguin', { season: 'dry', hourBucket: 5, seed: 'x' });
  const second = pickSimulatedWeather('cu-holguin', { season: 'dry', hourBucket: 5, seed: 'x' });
  assert.equal(first, second);
  assert.ok(WEATHER_KINDS.includes(first));
  const bundle = buildEnvironmentBundle();
  assert.equal(bundle.format, 'nemesis.environment/1');
  assert.equal(bundle.profile, 'illustrative');
  assert.equal(bundle.status, 'pending_simulation');
  assert.equal(bundle.profiles.length, 16);
  assert.ok(bundle.sources.length > 0);
  assert.throws(() => pickSimulatedWeather('cu-narnia'), /desconocido/);
});
