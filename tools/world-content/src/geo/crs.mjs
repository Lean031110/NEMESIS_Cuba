// Sistemas de coordenadas para el registro geográfico.
//
// Estrategia nacional (docs/geography/GEOSPATIAL_DATA_MODEL.md):
//
//   fuente        EPSG:4326 (WGS84, longitud/latitud, grados)
//   almacenamiento EPSG:4326 para la geometría de fuente, sin tocar
//   procesamiento  UTM por zona (EPSG:32616 / 32617 / 32618 en Cuba) para
//                  distancias, áreas y topología métrica
//   mundo          marco local ENU en metros, anclado al origen del paquete
//   escena         metros del mundo menos el origen de la escena
//   pantalla       píxeles = metros de escena × pixelsPerUnit
//
// Cuba abarca las zonas UTM 16, 17 y 18. No se usa una sola proyección para
// todo el país porque el extremo occidental y el oriental quedan a más de 6°
// del meridiano central. Para la vista nacional se usa Web Mercator, que es
// conforme y adecuado para teselas, con la advertencia de que su escala
// vertical no es métrica.
//
// Este módulo no adivina unidades: recibe y devuelve grados o metros según la
// función. Nunca se mezclan coordenadas de pantalla con coordenadas geográficas.

export const WGS84 = Object.freeze({
  name: 'WGS84',
  epsg: 4326,
  semiMajorAxis: 6_378_137,
  flattening: 1 / 298.257223563,
});

export const WEB_MERCATOR = Object.freeze({
  name: 'WebMercator',
  epsg: 3857,
  radius: 6_378_137,
  maxLatitude: 85.0511287798066,
});

export const UTM_ZONES_CUBA = Object.freeze([16, 17, 18]);

export const UTM_SCALE_FACTOR = 0.9996;
export const UTM_FALSE_EASTING = 500_000;
export const UTM_FALSE_NORTHING_SOUTH = 10_000_000;

const E2 = WGS84.flattening * (2 - WGS84.flattening);
const E_PRIME2 = E2 / (1 - E2);
const A = WGS84.semiMajorAxis;

export function utmZoneForLongitude(longitude) {
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw new RangeError(`longitud fuera de rango: ${longitude}`);
  }
  return Math.min(60, Math.max(1, Math.floor((longitude + 180) / 6) + 1));
}

export function utmCentralMeridian(zone) {
  return (zone - 1) * 6 - 180 + 3;
}

export function utmEpsg(zone, northern = true) {
  if (!Number.isInteger(zone) || zone < 1 || zone > 60) {
    throw new RangeError(`zona UTM inválida: ${zone}`);
  }
  return (northern ? 32600 : 32700) + zone;
}

/** Longitud/latitud (grados) a UTM (metros). */
export function wgs84ToUtm(longitude, latitude, zone = utmZoneForLongitude(longitude)) {
  if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) {
    throw new RangeError('coordenada no finita');
  }
  const phi = (latitude * Math.PI) / 180;
  const lambda = (longitude * Math.PI) / 180;
  const lambda0 = (utmCentralMeridian(zone) * Math.PI) / 180;
  const sinPhi = Math.sin(phi);
  const cosPhi = Math.cos(phi);
  const tanPhi = Math.tan(phi);

  const N = A / Math.sqrt(1 - E2 * sinPhi * sinPhi);
  const T = tanPhi * tanPhi;
  const C = E_PRIME2 * cosPhi * cosPhi;
  const Aa = cosPhi * (lambda - lambda0);
  const M =
    A *
    ((1 - E2 / 4 - (3 * E2 ** 2) / 64 - (5 * E2 ** 3) / 256) * phi -
      ((3 * E2) / 8 + (3 * E2 ** 2) / 32 + (45 * E2 ** 3) / 1024) * Math.sin(2 * phi) +
      ((15 * E2 ** 2) / 256 + (45 * E2 ** 3) / 1024) * Math.sin(4 * phi) -
      ((35 * E2 ** 3) / 3072) * Math.sin(6 * phi));

  const easting =
    UTM_FALSE_EASTING +
    UTM_SCALE_FACTOR *
      N *
      (Aa +
        ((1 - T + C) * Aa ** 3) / 6 +
        ((5 - 18 * T + T * T + 72 * C - 58 * E_PRIME2) * Aa ** 5) / 120);

  let northing =
    UTM_SCALE_FACTOR *
    (M +
      N *
        tanPhi *
        (Aa ** 2 / 2 +
          ((5 - T + 9 * C + 4 * C * C) * Aa ** 4) / 24 +
          ((61 - 58 * T + T * T + 600 * C - 330 * E_PRIME2) * Aa ** 6) / 720));

  if (latitude < 0) northing += UTM_FALSE_NORTHING_SOUTH;
  return { easting, northing, zone, hemisphere: latitude < 0 ? 'S' : 'N' };
}

/** UTM (metros) a longitud/latitud (grados). */
export function utmToWgs84(easting, northing, zone, northern = true) {
  if (!Number.isFinite(easting) || !Number.isFinite(northing)) {
    throw new RangeError('coordenada no finita');
  }
  const x = easting - UTM_FALSE_EASTING;
  const y = northern ? northing : northing - UTM_FALSE_NORTHING_SOUTH;
  const M = y / UTM_SCALE_FACTOR;
  const e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
  const mu = M / (A * (1 - E2 / 4 - (3 * E2 ** 2) / 64 - (5 * E2 ** 3) / 256));

  const phi1 =
    mu +
    ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) +
    ((21 * e1 ** 2) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) +
    ((151 * e1 ** 3) / 96) * Math.sin(6 * mu) +
    ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu);

  const sinPhi1 = Math.sin(phi1);
  const cosPhi1 = Math.cos(phi1);
  const tanPhi1 = Math.tan(phi1);
  const C1 = E_PRIME2 * cosPhi1 * cosPhi1;
  const T1 = tanPhi1 * tanPhi1;
  const N1 = A / Math.sqrt(1 - E2 * sinPhi1 * sinPhi1);
  const R1 = (A * (1 - E2)) / (1 - E2 * sinPhi1 * sinPhi1) ** 1.5;
  const D = x / (N1 * UTM_SCALE_FACTOR);

  const latitude =
    (phi1 -
      ((N1 * tanPhi1) / R1) *
        (D ** 2 / 2 -
          ((5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * E_PRIME2) * D ** 4) / 24 +
          ((61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * E_PRIME2 - 3 * C1 * C1) * D ** 6) /
            720)) *
    (180 / Math.PI);

  const longitude =
    ((D -
      ((1 + 2 * T1 + C1) * D ** 3) / 6 +
      ((5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * E_PRIME2 + 24 * T1 * T1) * D ** 5) / 120) /
      cosPhi1) *
      (180 / Math.PI) +
    utmCentralMeridian(zone);

  return { longitude, latitude };
}

/** Longitud/latitud a Web Mercator (metros). */
export function wgs84ToWebMercator(longitude, latitude) {
  const clamped = Math.max(-WEB_MERCATOR.maxLatitude, Math.min(WEB_MERCATOR.maxLatitude, latitude));
  const x = (WEB_MERCATOR.radius * longitude * Math.PI) / 180;
  const y = WEB_MERCATOR.radius * Math.log(Math.tan(Math.PI / 4 + (clamped * Math.PI) / 360));
  return { x, y };
}

/** Web Mercator (metros) a longitud/latitud. */
export function webMercatorToWgs84(x, y) {
  const longitude = (x / WEB_MERCATOR.radius) * (180 / Math.PI);
  const latitude =
    (2 * Math.atan(Math.exp(y / WEB_MERCATOR.radius)) - Math.PI / 2) * (180 / Math.PI);
  return { longitude, latitude };
}

/**
 * Marco local ENU en metros.
 *
 * El origen se declara una vez por paquete. `toLocal` resta el origen UTM, de
 * modo que las coordenadas del mundo son pequeñas, estables y aptas para
 * física 2D. La curvatura terrestre en un paquete de pocos kilómetros queda
 * muy por debajo de la precisión de los datos de origen.
 */
export function createLocalFrame({ longitude, latitude, zone = utmZoneForLongitude(longitude) }) {
  const origin = wgs84ToUtm(longitude, latitude, zone);
  const frame = {
    kind: 'local-enu',
    zone,
    epsg: utmEpsg(zone),
    origin: {
      longitude,
      latitude,
      easting: origin.easting,
      northing: origin.northing,
    },
    /** Grados -> metros locales. */
    toLocal(point) {
      const projected = wgs84ToUtm(point.longitude, point.latitude, zone);
      return {
        x: projected.easting - origin.easting,
        y: projected.northing - origin.northing,
      };
    },
    /** Metros locales -> grados. */
    toGeo(point) {
      const projected = utmToWgs84(point.x + origin.easting, point.y + origin.northing, zone, true);
      return { longitude: projected.longitude, latitude: projected.latitude };
    },
    /** GeoJSON en grados -> GeoJSON en metros locales. */
    toLocalGeometry(geometry) {
      return transformGeometry(geometry, (position) =>
        frame.toLocal({ longitude: position[0], latitude: position[1] }),
      );
    },
    /** GeoJSON en metros locales -> GeoJSON en grados. */
    toGeoGeometry(geometry) {
      return transformGeometry(geometry, (position) => {
        const geo = frame.toGeo({ x: position[0], y: position[1] });
        return { x: geo.longitude, y: geo.latitude };
      });
    },
  };
  return Object.freeze(frame);
}

/**
 * Transforma una geometría GeoJSON con una función posición -> {x, y}.
 * Conserva el tipo y no muta la entrada.
 */
export function transformGeometry(geometry, callback) {
  const walk = (value) => {
    if (Array.isArray(value) && value.length === 2 && typeof value[0] === 'number') {
      const next = callback([value[0], value[1]]);
      return [next.x, next.y];
    }
    if (Array.isArray(value)) return value.map(walk);
    return value;
  };
  return { type: geometry.type, coordinates: walk(geometry.coordinates) };
}

/** Redondeo de una geometría a milímetros (3 decimales de metro). */
export function quantizeMeters(geometry, decimals = 3) {
  const factor = 10 ** decimals;
  return transformGeometry(geometry, (position) => ({
    x: Math.round(position[0] * factor) / factor,
    y: Math.round(position[1] * factor) / factor,
  }));
}

/** Metros por grado de longitud y latitud en una latitud dada (aprox. WGS84). */
export function metersPerDegree(latitude) {
  const phi = (latitude * Math.PI) / 180;
  const meridional = ((A * (1 - E2)) / (1 - E2 * Math.sin(phi) ** 2) ** 1.5) * (Math.PI / 180);
  const primeVertical =
    (A / Math.sqrt(1 - E2 * Math.sin(phi) ** 2)) * Math.cos(phi) * (Math.PI / 180);
  return { meridional, primeVertical };
}

/**
 * Error de escala aproximado de UTM respecto a la superficie en un punto.
 * Devuelve la diferencia relativa (adimensional). Se usa en pruebas y en el
 * informe de precisión, no para corregir coordenadas.
 */
export function utmScaleError(longitude, latitude, zone = utmZoneForLongitude(longitude)) {
  const phi = (latitude * Math.PI) / 180;
  const deltaLambda = ((longitude - utmCentralMeridian(zone)) * Math.PI) / 180;
  const cosPhi = Math.cos(phi);
  // Aproximación de primer orden del factor de escala de Transverse Mercator.
  const k = UTM_SCALE_FACTOR * (1 + (cosPhi ** 2 * deltaLambda ** 2) / 2);
  return k - 1;
}

/** BBox [oeste, sur, este, norte] en grados a partir de puntos. */
export function geoBBox(points) {
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const point of points) {
    if (point.longitude < box[0]) box[0] = point.longitude;
    if (point.latitude < box[1]) box[1] = point.latitude;
    if (point.longitude > box[2]) box[2] = point.longitude;
    if (point.latitude > box[3]) box[3] = point.latitude;
  }
  return box;
}

export function bboxCenter(box) {
  return { longitude: (box[0] + box[2]) / 2, latitude: (box[1] + box[3]) / 2 };
}

/** Distancia geodésica aproximada (haversine) en metros. */
export function haversineMeters(a, b) {
  const radius = 6_371_008.8;
  const phi1 = (a.latitude * Math.PI) / 180;
  const phi2 = (b.latitude * Math.PI) / 180;
  const dPhi = phi2 - phi1;
  const dLambda = ((b.longitude - a.longitude) * Math.PI) / 180;
  const h = Math.sin(dPhi / 2) ** 2 + Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda / 2) ** 2;
  return 2 * radius * Math.asin(Math.min(1, Math.sqrt(h)));
}
