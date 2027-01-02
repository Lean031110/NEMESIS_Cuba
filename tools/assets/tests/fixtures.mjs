/** Fixtures compartidas por las pruebas; no se publican como recursos reales. */
import { planCity } from '../src/city.mjs';
import { ANIMATION_SET_FORMAT } from '../src/animation.mjs';
import { APPROVED_PROJECTION } from '../src/contract.mjs';

export function deliveryFixture(overrides = {}) {
  return {
    format: 'nemesis.krea-delivery/1',
    id: 'nem.building.residential.medium.house_001',
    name: 'Casa cubana de clase media',
    category: 'building',
    source: 'krea',
    status: 'pending_review',
    image: 'house_001.png',
    license: 'verified',
    provenance: {
      author: 'Krea Agent',
      originUrl: 'https://example.invalid/krea/house_001',
      licenseId: 'LicenseRef-Krea-Original',
      licenseFile: 'LICENSE.txt',
    },
    styleReference: 'docs/art/ART_DIRECTION_BIBLE.md#arquitectura-colonial',
    dimensions: [128, 160],
    render: { projection: APPROVED_PROJECTION, anchor: [64, 120], footprint: [2, 2] },
    variants: [],
    animations: [],
    ...overrides,
  };
}

export function animationFixture() {
  return {
    format: ANIMATION_SET_FORMAT,
    animations: [
      {
        id: 'street-vendor-idle-south',
        state: 'idle',
        direction: 'south',
        fps: 6,
        loop: true,
        anchor: [8, 32],
        frames: [
          { file: 'idle_south_0.png', size: [16, 32], transparent: true },
          { file: 'idle_south_1.png', size: [16, 32], transparent: true },
        ],
      },
    ],
  };
}

export function buildCityPlanFixture() {
  return planCity({ seed: 'fixture', columns: 4, rows: 3, prune: 1 });
}
