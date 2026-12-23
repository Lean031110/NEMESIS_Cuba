# Catálogo de assets

Herramienta local de revisión y QA del catálogo visual.

## Uso

```bash
# desde la raíz del repositorio
python3 -m http.server 8765
# abrir http://localhost:8765/tools/assets-gallery/
```

La galería muestra los recursos reales del manifiesto (`manifest.json`), con
filtros por categoría, estado e integración. Incluye:

- Diagnóstico de hashes duplicados, recursos sin metadatos, aprobaciones
  prematuras y archivos que no cargan.
- Ficha técnica por recurso: dimensiones, cuadrícula, frames, tamaño, SHA-256,
  procedencia, derechos, versión y escena donde se usa.
- Reproducción de animaciones declaradas en el atlas.
- Vista de repetición 3×3 de cada material del tileset.

## Generar recursos

```bash
npm run build -w @nemesis/domain
node tools/asset-production/produce.mjs
```

El generador es determinista y reescribe el manifiesto y las fichas nuevas del
registro canónico sin tocar los recursos históricos.

## Validar

```bash
node tools/assets-gallery/validate.mjs
node --test tools/assets-gallery/validate.test.mjs
```

El validador no sustituye la revisión legal ni artística: no aprueba derechos
ni marca recursos como `approved`.

## Verificación visual

Con Chromium de Playwright instalado (`npx playwright install chromium`):

```bash
node tools/assets-gallery/visual-check.mjs
```

Recorre los cinco viewports, exige 12 tarjetas, 0 desbordamiento, 0 imágenes
rotas y 0 errores de consola, comprueba la repetición 3×3 y que la animación
cambie de frame, y guarda capturas en `docs/art/evidence/`.
