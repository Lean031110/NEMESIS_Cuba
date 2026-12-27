# Catálogo de assets

Herramienta local de revisión y QA del catálogo visual.

## Licencia

Los assets originales del proyecto se catalogan bajo `LicenseRef-Nemesis-Cuba-Assets-1.0`. El permiso comercial se limita al uso y distribución integrada en el videojuego oficial NÉMESIS CUBA y sus materiales oficiales; no permite redistribución independiente ni reutilización en otros proyectos. Consulta [la política](../../ASSET_LICENSE.md) y [el texto completo](../../LICENSES/NEMESIS-CUBA-ASSET-LICENSE-1.0.md).

Los assets de terceros deben conservar su licencia original. Asignar la licencia del proyecto no sustituye la revisión de procedencia ni la evidencia de derechos.

## Uso

```bash
# desde la raíz del repositorio
python3 -m http.server 8765
# abrir http://localhost:8765/tools/assets-gallery/
```

La galería muestra los recursos reales del manifiesto (`manifest.json`), con filtros por categoría, estado de integración (incluido `partially-integrated`) y búsqueda. Incluye:

- Diagnóstico de hashes duplicados, recursos sin metadatos, aprobaciones prematuras, integraciones sin prueba y archivos que no cargan.
- Ficha técnica por recurso: dimensiones, cuadrícula, frames, tamaño, SHA-256, procedencia, proveedor, licencia, derechos, distribución independiente, validación, notas de alcance, consumidor, pruebas y versión.
- Explorador de frames individuales a 1×/2×/3× sobre fondo de tablero.
- Repetición de variantes de centro del tileset y vista de cada máscara de transición 0–15 con leyenda de bits N/E/S/W.
- Reproducción de animaciones declaradas en el atlas.
- Comparación con otros recursos y versiones de la misma categoría.

## Generar recursos

```bash
npm run build -w @nemesis/domain
node tools/asset-production/produce.mjs
```

El generador es determinista, aplica automáticamente `LicenseRef-Nemesis-Cuba-Assets-1.0`, reescribe `tools/assets-gallery/manifest.json` y añade fichas al registro canónico sin borrar los recursos históricos.

## Validar y comprobar

```bash
node tools/assets-gallery/validate.mjs
node --test tools/assets-gallery/validate.test.mjs tools/assets-gallery/distribution-gate.test.mjs
node tools/asset-production/verify-determinism.mjs
node tools/assets-gallery/visual-check.mjs     # 5 viewports + capturas (requiere Chromium)
node tools/assets-gallery/review-sheets.mjs    # hojas review-*.png por familia
node tools/assets-gallery/performance-check.mjs # pesos, gzip, carga, 3G y memoria local
node tools/assets-gallery/distribution-gate.mjs # bloquea deploy sin aprobación; rojo hasta entonces
```

El gate de distribución se ejecuta en el workflow de deploy y en `npm run deploy:edge` (vía `predeploy:edge`), no en la CI normal ni en previews de QA. Los scripts `npm run assets:test`, `assets:distribution-gate`, `assets:reproducibility`, `assets:visual-check`, `assets:review-sheets` y `assets:performance` agrupan estos comandos. `npm run audit:deps` comprueba vulnerabilidades altas/críticas en CI sin actualizaciones forzadas.

## Aceptación visual del titular

`owner-approvals.json` registra la aceptación visual provisional de la primera versión jugable, separada del estado legal y técnico. Cada entrada guarda el `assetId`, archivo, `sha256`, proveedor, procedencia, titular (`holder`), fecha, alcance y la referencia al comentario de GitHub del titular. Solo aplica a los atlas PNG aceptados; los SVG históricos y los placeholders de código quedan excluidos.

El productor y el validador aplican esa aceptación al metadato `ownerVisualReview` del manifiesto y del registro canónico. La aceptación se conserva al regenerar si el `assetId`, el archivo, el `sha256`, el proveedor y la procedencia siguen siendo idénticos; si cambia el hash, desaparece el archivo o cambia la procedencia, la aceptación queda invalidada y el validador lo informa. `ownerVisualReview` no cambia `status`, `licenseStatus`, `integrationStatus` ni `distributionReady`: los recursos siguen en `draft`, `owner-review-required` y `distributionReady=false`, y el gate de distribución sigue cerrado.

La licencia usa `embeddedDistribution=true` y `standaloneRedistribution=false`; el campo obsoleto `redistribution` se rechaza. Una aprobación futura exige `status=approved`, `licenseStatus=rights-cleared`, `distributionReady=true`, `integrationStatus=integrated`, `validationStatus=validated`, `reviewedBy`, `reviewedAt` y `licenseEvidence`. `approved` representa elegibilidad completa para distribución, no solo aceptación artística; los recursos `prepared` o `partially-integrated` no cumplen ese contrato.

El validador comprueba que la licencia coincida en manifiesto, registro y JSON de los atlas. No sustituye la revisión legal ni artística, no demuestra titularidad y no aprueba derechos ni marca recursos como `approved`.

## Verificación visual

Con Chromium de Playwright instalado (`npx playwright install chromium`):

```bash
node tools/assets-gallery/visual-check.mjs
```

Recorre los cinco viewports, exige 12 tarjetas, 0 desbordamiento, 0 imágenes rotas y 0 errores de consola, comprueba la repetición 3×3 y que la animación cambie de frame, y guarda capturas en `docs/art/evidence/`.
