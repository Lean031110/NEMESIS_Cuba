# Assets generados — NÉMESIS CUBA

## Licencia obligatoria

Todos los assets originales registrados en este directorio se rigen por `LicenseRef-Nemesis-Cuba-Assets-1.0`.

- Texto completo: [`LICENSES/NEMESIS-CUBA-ASSET-LICENSE-1.0.md`](../../LICENSES/NEMESIS-CUBA-ASSET-LICENSE-1.0.md).
- Resumen para colaboradores y agentes: [`ASSET_LICENSE.md`](../../ASSET_LICENSE.md).
- Cada asset debe declarar `licenseId`, `licenseFile`, `embeddedDistribution=true` y `standaloneRedistribution=false` en el manifiesto, además de la licencia equivalente en el registro y, para atlas PNG, en su JSON.

Permite el uso comercial solo cuando el recurso está integrado en el videojuego oficial NÉMESIS CUBA, sus clientes web/móviles/APK, actualizaciones, servicios y promociones oficiales. Prohíbe su distribución independiente, extracción para reutilizarlo o uso en otros proyectos. Los assets de terceros mantienen su licencia original.

## Tanda 2026-12-23 (PNG con metadatos)

Producida por `tools/asset-production/produce.mjs`. Cada PNG tiene su JSON de atlas/animación junto al archivo y su ficha en `tools/assets-gallery/manifest.json` y `tools/world-content/content/assets/registry.json`.

- `tilesets/caribbean-terrain-v002.png` — 15 materiales 16×16 con centros sin costuras y 16 máscaras de transición.
- `props/urban-props-v002.png` — 32 props de mobiliario, vegetación, parque y ambiente.
- `buildings/community-prefabs-v002.png` — 23 prefabs VIS-001 (15 arquetipos y 8 diseños de vivienda).
- `characters/citizens-atlas-v002.png` — 8 ciudadanos con animaciones.
- `vehicles/vehicles-v001.png` — 8 vehículos en 4 orientaciones.
- `interiors/furniture-atlas-v001.png` — 24 muebles reutilizables.
- `effects/ambient-fx-v001.png` — 16 efectos ambientales ligeros.
- `ui/icons-v001.png` — 32 iconos de teléfono, HUD y economía.

Estado (fase 2, 2026-12-25): todos en `draft`, `owner-review-required`, `distributionReady=false`. La licencia está asignada, pero la revisión de derechos de cada recurso sigue pendiente. Terreno (15/15 familias), props (32/32 frames) e interiores (24/24 muebles en 5 plantillas) están `integrated` con consumidor real y pruebas; edificios, ciudadanos, vehículos, efectos e iconos están `partially-integrated` con el alcance exacto en `tools/assets-gallery/manifest.json` (`integrationNotes`). Los PNG no cambiaron respecto al 2026-12-23; solo se regeneraron metadatos y catálogos. Los SVG de la tanda 2026-12-22 son `not-integrated`. Detalle en `docs/art/ASSET_INTEGRATION_STATUS.md` y `docs/art/INTERIORS_SYSTEM.md`.

No edites a mano los PNG, JSON ni manifiestos: se regeneran con `node tools/asset-production/produce.mjs` y se verifican con `node tools/asset-production/verify-determinism.mjs` y `node tools/assets-gallery/validate.mjs`. Procedimiento completo en [`docs/art/ASSET_PRODUCTION_GUIDE.md`](../../docs/art/ASSET_PRODUCTION_GUIDE.md).

## Tanda 2026-12-22 (SVG de legado)

Tiles 16×16, ocho props urbanos, seis fachadas conceptuales y ocho poses frontales idle 16×32. Se conservan sin cambios como legado en `draft`; no son autotiles, prefabs ni animaciones aprobadas.
