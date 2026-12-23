import assert from 'node:assert/strict';
import test from 'node:test';

import {
  clipLineToBox,
  geometryArea,
  geometryBBox,
  geometryLength,
  geometryOverlaps,
  normalizePolygonOrientation,
  pointInGeometry,
  polygonArea,
  ringSelfIntersections,
  ringSignedArea,
  simplifyLine,
  validateArealTopology,
  validateGeometry,
} from '../src/geo/index.mjs';

const SQUARE = [
  [0, 0],
  [10, 0],
  [10, 10],
  [0, 10],
  [0, 0],
];
const HOLE = [
  [4, 4],
  [4, 6],
  [6, 6],
  [6, 4],
  [4, 4],
];

test('valida las seis geometrías GeoJSON admitidas', () => {
  const geometries = [
    { type: 'Point', coordinates: [1, 2] },
    {
      type: 'MultiPoint',
      coordinates: [
        [1, 2],
        [3, 4],
      ],
    },
    {
      type: 'LineString',
      coordinates: [
        [0, 0],
        [1, 1],
      ],
    },
    {
      type: 'MultiLineString',
      coordinates: [
        [
          [0, 0],
          [1, 1],
        ],
        [
          [2, 2],
          [3, 3],
        ],
      ],
    },
    { type: 'Polygon', coordinates: [SQUARE] },
    { type: 'MultiPolygon', coordinates: [[SQUARE]] },
  ];
  for (const geometry of geometries) {
    assert.deepEqual(validateGeometry(geometry), [], geometry.type);
  }
});

test('rechaza anillos abiertos, posiciones duplicadas y aristas insuficientes', () => {
  const open = validateGeometry({
    type: 'Polygon',
    coordinates: [
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
    ],
  });
  assert.ok(open.some((entry) => entry.code === 'GEOMETRY_UNCLOSED_RING'));
  const duplicate = validateGeometry({
    type: 'LineString',
    coordinates: [
      [0, 0],
      [0, 0],
      [1, 1],
    ],
  });
  assert.ok(duplicate.some((entry) => entry.code === 'GEOMETRY_DUPLICATE_POSITION'));
  const short = validateGeometry({ type: 'LineString', coordinates: [[0, 0]] });
  assert.ok(short.some((entry) => entry.code === 'GEOMETRY_TOO_FEW_POSITIONS'));
  const z = validateGeometry({ type: 'Point', coordinates: [1, 2, 3] });
  assert.ok(z.some((entry) => entry.code === 'INVALID_GEOMETRY_COORDINATES'));
});

test('detecta autointersección de anillo', () => {
  const bowtie = [
    [0, 0],
    [10, 10],
    [10, 0],
    [0, 10],
    [0, 0],
  ];
  assert.ok(ringSelfIntersections(bowtie).length > 0);
  assert.deepEqual(ringSelfIntersections(SQUARE), []);
});

test('detecta huecos fuera de la concha y huecos solapados', () => {
  const outside = validateArealTopology({
    type: 'Polygon',
    coordinates: [
      SQUARE,
      [
        [20, 20],
        [20, 21],
        [21, 21],
        [21, 20],
        [20, 20],
      ],
    ],
  });
  assert.ok(outside.some((entry) => entry.code === 'GEOMETRY_HOLE_OUTSIDE_SHELL'));
  const overlapping = validateArealTopology({
    type: 'Polygon',
    coordinates: [
      SQUARE,
      HOLE,
      [
        [5, 5],
        [5, 7],
        [7, 7],
        [7, 5],
        [5, 5],
      ],
    ],
  });
  assert.ok(overlapping.some((entry) => entry.code === 'GEOMETRY_HOLE_OVERLAP'));
});

test('área, longitud y bbox son deterministas', () => {
  const polygon = { type: 'Polygon', coordinates: [SQUARE, HOLE] };
  assert.equal(polygonArea(polygon.coordinates), 96);
  assert.equal(geometryArea(polygon), 96);
  assert.equal(
    geometryLength({
      type: 'LineString',
      coordinates: [
        [0, 0],
        [3, 4],
      ],
    }),
    5,
  );
  assert.deepEqual(geometryBBox(polygon), [0, 0, 10, 10]);
});

test('punto en polígono respeta los huecos', () => {
  const polygon = { type: 'Polygon', coordinates: [SQUARE, HOLE] };
  assert.equal(pointInGeometry([1, 1], polygon), true);
  assert.equal(pointInGeometry([5, 5], polygon), false);
  assert.equal(pointInGeometry([11, 5], polygon), false);
  assert.equal(pointInGeometry([3, 5], polygon), true);
});

test('orientación: exterior antihorario y huecos horarios', () => {
  const clockwise = { type: 'Polygon', coordinates: [[...SQUARE].reverse()] };
  const normalized = normalizePolygonOrientation(clockwise);
  assert.ok(ringSignedArea(normalized.coordinates[0]) > 0);
  const withHole = normalizePolygonOrientation({
    type: 'Polygon',
    coordinates: [SQUARE, [...HOLE].reverse()],
  });
  assert.ok(ringSignedArea(withHole.coordinates[1]) < 0);
});

test('el recorte de líneas no altera la geometría original', () => {
  const line = [
    [-10, 5],
    [20, 5],
  ];
  const parts = clipLineToBox(line, [0, 0, 10, 10]);
  assert.equal(parts.length, 1);
  assert.deepEqual(parts[0], [
    [0, 5],
    [10, 5],
  ]);
  assert.deepEqual(line, [
    [-10, 5],
    [20, 5],
  ]);
  const outside = clipLineToBox(
    [
      [-10, -10],
      [-5, -5],
    ],
    [0, 0, 10, 10],
  );
  assert.deepEqual(outside, []);
});

test('la simplificación conserva los extremos y reduce posiciones', () => {
  const line = [
    [0, 0],
    [1, 0.01],
    [2, 0],
    [3, 0.01],
    [4, 0],
  ];
  const simplified = simplifyLine(line, 0.1);
  assert.deepEqual(simplified, [
    [0, 0],
    [4, 0],
  ]);
});

test('solapamiento real distingue bbox de polígono', () => {
  const a = {
    type: 'Polygon',
    coordinates: [
      [
        [0, 0],
        [10, 0],
        [10, 2],
        [0, 2],
        [0, 0],
      ],
    ],
  };
  const b = {
    type: 'Polygon',
    coordinates: [
      [
        [0, 8],
        [10, 8],
        [10, 10],
        [0, 10],
        [0, 8],
      ],
    ],
  };
  assert.equal(geometryOverlaps(a, b), false);
  const c = {
    type: 'Polygon',
    coordinates: [
      [
        [5, 1],
        [15, 1],
        [15, 3],
        [5, 3],
        [5, 1],
      ],
    ],
  };
  assert.equal(geometryOverlaps(a, c), true);
});

test('un hueco dentro de la caja de un polígono cóncavo pero fuera de su área es inválido', () => {
  const concave = [
    [0, 0],
    [10, 0],
    [10, 3],
    [3, 3],
    [3, 10],
    [0, 10],
    [0, 0],
  ];
  const notch = [
    [5, 5],
    [6, 5],
    [6, 6],
    [5, 6],
    [5, 5],
  ];
  const findings = validateArealTopology({ type: 'Polygon', coordinates: [concave, notch] });
  assert.ok(findings.some((entry) => entry.code === 'GEOMETRY_HOLE_OUTSIDE_SHELL'));
  const valid = validateArealTopology({
    type: 'Polygon',
    coordinates: [
      concave,
      [
        [1, 1],
        [2, 1],
        [2, 2],
        [1, 2],
        [1, 1],
      ],
    ],
  });
  assert.deepEqual(valid, []);
});

test('anillos invertidos: un anillo horario se acepta y se normaliza al orientarlo', () => {
  const clockwise = { type: 'Polygon', coordinates: [[...SQUARE].reverse()] };
  assert.deepEqual(validateGeometry(clockwise), []);
  assert.ok(ringSignedArea(clockwise.coordinates[0]) < 0);
  const normalized = normalizePolygonOrientation(clockwise);
  assert.ok(ringSignedArea(normalized.coordinates[0]) > 0);
  const holeCrossing = validateArealTopology({
    type: 'Polygon',
    coordinates: [
      SQUARE,
      [
        [8, 4],
        [12, 4],
        [12, 6],
        [8, 6],
        [8, 4],
      ],
    ],
  });
  assert.ok(holeCrossing.some((entry) => entry.code === 'GEOMETRY_HOLE_OUTSIDE_SHELL'));
  const bowtie = validateGeometry({
    type: 'Polygon',
    coordinates: [
      [
        [0, 0],
        [10, 10],
        [10, 0],
        [0, 10],
        [0, 0],
      ],
    ],
  });
  assert.ok(bowtie.some((entry) => entry.code === 'GEOMETRY_SELF_INTERSECTION'));
});

test('dos huecos con un borde común no se descartan por área de caja nula', () => {
  const adjacent = HOLE.map(([x, y]) => [x + 2, y]);
  const findings = validateArealTopology({
    type: 'Polygon',
    coordinates: [SQUARE, HOLE, adjacent],
  });
  assert.ok(findings.some((f) => f.code === 'GEOMETRY_HOLE_OVERLAP'));
});
