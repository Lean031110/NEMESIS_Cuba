import type { AmbientEvent, AmbientQuery, AmbientState } from './types.js';
import { weatherFor } from './weather.js';

const QUIET_PLACES = new Set(['casa', 'consultorio', 'biblioteca', 'iglesia']);

const CATALOG: Readonly<Record<string, readonly AmbientEvent[]>> = Object.freeze({
  bodega: [
    { id: 'amb-bodega-peso', kind: 'sound', label: 'Se oye el peso de la balanza.' },
    { id: 'amb-bodega-cola', kind: 'crowd', label: 'La cola avanza despacio.' },
    { id: 'amb-bodega-radio', kind: 'sound', label: 'Una radio suena bajito.' },
  ],
  escuela: [
    { id: 'amb-escuela-recreo', kind: 'crowd', label: 'Se escucha el recreo.' },
    { id: 'amb-escuela-tiza', kind: 'sound', label: 'La tiza marca el pizarrón.' },
  ],
  consultorio: [
    { id: 'amb-consultorio-turno', kind: 'crowd', label: 'Alguien espera su turno.' },
    { id: 'amb-consultorio-alcohol', kind: 'smell', label: 'Huele a alcohol.' },
  ],
  parque: [
    { id: 'amb-parque-arboles', kind: 'animal', label: 'Unos pájaros cruzan los árboles.' },
    { id: 'amb-parque-banco', kind: 'sound', label: 'Cruje un banco al sentarse alguien.' },
  ],
  calle: [
    { id: 'amb-calle-bicitaxi', kind: 'transport', label: 'Pasa un bicitaxi.' },
    { id: 'amb-calle-motor', kind: 'transport', label: 'Se oye un motor viejo.' },
    { id: 'amb-calle-charla', kind: 'crowd', label: 'Dos vecinos conversan en la puerta.' },
  ],
  casa: [
    { id: 'amb-casa-friendo', kind: 'smell', label: 'Huele a algo frito.' },
    { id: 'amb-casa-persiana', kind: 'sound', label: 'La persiana golpea con el viento.' },
  ],
});

function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 0x01000193);
  }
  return value >>> 0;
}

function eventsFor(query: AmbientQuery, crowd: AmbientState['crowd']): AmbientEvent[] {
  const weather = weatherFor(query);
  const pool = CATALOG[query.placeKind] ?? CATALOG['calle'] ?? [];
  const chosen = pool.filter((event) => event.kind !== 'crowd' || crowd !== 'empty');
  const offset =
    hash(`${query.worldId}:${query.placeId}:${weather.dayKey}`) % Math.max(1, chosen.length);
  const ordered = [...chosen.slice(offset), ...chosen.slice(0, offset)];
  const active = ordered.slice(0, crowd === 'busy' ? 2 : 1);
  if (weather.condition === 'storm') {
    return [{ id: 'amb-storm-trueno', kind: 'sound', label: 'Truena a lo lejos.' }, ...active];
  }
  if (weather.condition === 'rain') {
    return [{ id: 'amb-rain-goteo', kind: 'sound', label: 'Gotea sobre el techo.' }, ...active];
  }
  return active;
}

/** Ambiente local determinista; no simula personas ni ejecuta acciones. */
export function ambientFor(query: AmbientQuery): AmbientState {
  const weather = weatherFor(query);
  const quiet = QUIET_PLACES.has(query.placeKind);
  const roll = hash(`${query.worldId}:${query.placeId}:${weather.dayKey}:${weather.segment}`) % 100;
  const crowd: AmbientState['crowd'] =
    !weather.isDaylight || quiet
      ? roll < 70
        ? 'quiet'
        : 'empty'
      : roll < 20
        ? 'empty'
        : roll < 75
          ? 'quiet'
          : 'busy';
  const noise: AmbientState['noise'] =
    weather.condition === 'storm' ? 'high' : crowd === 'busy' ? 'medium' : 'low';
  return {
    placeKind: query.placeKind,
    crowd,
    noise,
    events: eventsFor(query, crowd),
    weather,
  };
}
