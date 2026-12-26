# Registro de producción — fase 2 del barrio (2026-12-25)

Actualizado: 2026-12-25. La tanda de arte no cambió: los PNG de los 8 atlas
son idénticos a los del 2026-12-23 (mismo SHA-256). Se actualizaron los
metadatos de estado de integración y se regeneró el catálogo con
`node tools/asset-production/produce.mjs` (`PRODUCED 8 asset atlases`).

## Qué cambió en el catálogo

- `terrain-caribbean-v002`: las 15 familias pasan a `integrated`
  (`families[].integrationStatus`), con notas de su consumidor real.
- `props-urban-v002`: `integrated` (32/32 props con consumidor en el piloto).
- `interiors-furniture-v001`: `integrated` (24/24 muebles en 5 plantillas de
  interior explorables).
- `buildings-community-v002`, `characters-citizens-v002`,
  `vehicles-cuban-v001`, `effects-ambient-v001`, `ui-icons-v001`:
  `partially-integrated` con alcance exacto en `integrationNotes`.
- Todos siguen `status=draft`, `licenseStatus=owner-review-required`,
  `embeddedDistribution=true`, `standaloneRedistribution=false` y
  `distributionReady=false`. Ningún recurso está `approved`.
- `manifest.updatedAt=2026-12-25`.

## Verificación

```bash
npm run build -w @nemesis/domain
node tools/asset-production/produce.mjs
node tools/assets-gallery/validate.mjs                          # PASS, 12 assets
node --test tools/assets-gallery/validate.test.mjs \
  tools/assets-gallery/distribution-gate.test.mjs               # 36/36
node tools/asset-production/verify-determinism.mjs              # PASS, 22 archivos
```

Resultados de la sesión del 2026-12-25: validación PASS; `assets:test` 36/36;
determinismo PASS (22 archivos); `npm audit --audit-level=high` 0
vulnerabilidades; build y typecheck OK; pruebas web 500/500 (59 archivos).

## Evidencia y límites

- Las hojas `review-*.png`, `gallery-*.png`, `game-*.png` y
  `performance-local.json` existentes corresponden a la tanda anterior; en
  este entorno sin Chromium instalado no se pudieron regenerar. Se regeneran
  con `assets:review-sheets`, `assets:visual-check` y `assets:performance`
  cuando hay navegador; la CI/E2E puede generar además `interior-bodega.png`.
- No se probó en teléfono Android físico ni se midieron FPS reales en
  dispositivo. La guía reproducible está en
  `docs/art/ASSET_SYSTEM_FINALIZATION_PLAN.md`.
- La aprobación artística y de derechos sigue correspondiendo al titular.
