# Plan de finalización del sistema de assets 2D

Fecha: 2026-12-23. Rama: `feat/assets-gallery-generated-foundation` (PR #122).
Referencia de partida: `dd93ecb6` tras sincronizar con la rama remota; base
`origin/main` = `387e84ac`.

Este documento inventaría los recursos, fija el estado real de integración,
registra los problemas encontrados y las soluciones aplicadas o pendientes, y
sirve de lista de aceptación. La validación técnica no equivale a aprobación
artística ni legal: todos los recursos siguen en `draft`,
`licenseStatus=owner-review-required` y `redistributionAllowed=false`.

## 1. Inventario de recursos

Fuente canónica: `tools/assets-gallery/manifest.json` (catálogo visual) y
`tools/world-content/content/assets/registry.json` (registro). El productor
`tools/asset-production/produce.mjs` escribe ambos.

| Recurso | Formato | Tamaño | Peso PNG+JSON | Estado | Integración |
|---|---|---|---|---|---|
| `terrain-caribbean-v002` | PNG + JSON | 15 filas × 20 cols, celda 16×16 | 91 452 + 8 637 B | `draft` | `integrated` |
| `props-urban-v002` | PNG + JSON | 24 frames en cuadrícula | 5 614 + 6 240 B | `draft` | `partially-integrated` |
| `buildings-community-v002` | PNG + JSON | 20 prefabs VIS-001 | 9 295 + 5 756 B | `draft` | `partially-integrated` |
| `characters-citizens-v002` | PNG + JSON | 8 ciudadanos × animaciones | 33 941 + 4 091 B | `draft` | `partially-integrated` |
| `vehicles-cuban-v001` | PNG + JSON | 8 modelos × 4 orientaciones | 6 693 + 5 234 B | `draft` | `partially-integrated` |
| `interiors-furniture-v001` | PNG + JSON | 24 muebles | 2 484 + 6 693 B | `draft` | `prepared` |
| `effects-ambient-v001` | PNG + JSON | 16 efectos | 1 563 + 1 441 B | `draft` | `prepared` |
| `ui-icons-v001` | PNG + JSON | 32 iconos | 3 129 + 2 322 B | `draft` | `prepared` |
| `generated-ground-tileset-v001` | SVG | 128×128 | — | `draft` | `not-integrated` |
| `generated-urban-props-v001` | SVG | 256×96 | — | `draft` | `not-integrated` |
| `generated-cuban-buildings-v001` | SVG | 192×128 | — | `draft` | `not-integrated` |
| `generated-citizens-v001` | SVG | 128×256 | — | `draft` | `not-integrated` |

Total en `assets/generated/`: 240 533 B (incluye README y los 4 SVG de legado).
Los 8 atlas PNG suman 154 171 B; sus 8 JSON suman 40 414 B.

### Contenido de los atlas nuevos

- Terreno: 15 materiales (césped, tierra, jardín, madera interior, patio,
  baldosa comercial, hidráulico, adoquín, acera, bordillo, asfalto, arena,
  orilla, agua, ruta). Cada familia tiene 4 centros sin costuras y 16 máscaras
  de transición (0–15) en columnas 4–19, con bits `N=1, E=2, S=4, W=8`.
- Props: 24 frames (palmas, árbol, arbusto, jardineras, banco, farola, papelera,
  parada, señal, valla, fuente, buzón, mesa exterior, silla, kiosco, puesto de
  mercado, caja, columna, roca, hierba, tendedera, mesa de dominó).
- Edificios: 20 prefabs (15 arquetipos de servicios y vivienda más 5 niveles VIS-001),
  con huella, ancla y pivote declarados.
- Ciudadanos: 8 personajes con filas de animación `idle-*`, `walk-*`,
  `interact-*`, `sit-*`, `phone-*` en cuatro direcciones.
- Vehículos: 8 modelos en cuatro orientaciones.
- Interiores, efectos e interfaz: preparados, sin consumidor de juego todavía.

## 2. Estado real de integración

Estados posibles y no equivalentes: `produced`, `validated`,
`partially-integrated`, `integrated`, `prepared`, `approved`.

| Familia | Estado | Evidencia de consumo |
|---|---|---|
| Terreno | `integrated` | `terrainAutotile.ts` construye la cuadrícula y elige centro o máscara; `drawTerritoryScene.ts` estampa los frames en una `RenderTexture`; `terrainAutotile.test.ts`, `assetConsumers.test.ts` |
| Props | `partially-integrated` | 7 de 24 frames usados en el piloto (incluida la farola `street-lamp`); helpers en `decorationSprites.ts`; `decorationSprites.test.ts`, `assetConsumers.test.ts` |
| Edificios | `partially-integrated` | 7 de 20 arquetipos usados en el piloto (bodega, consultorio, escuela, mercado, casa, delegación, parque); `buildings-community-v002` |
| Ciudadanos | `partially-integrated` | `idle` y `walk` en cuatro direcciones vía `actorState.ts` y `actor.ts`; `interact`, `sit` y `phone` preparados sin estado de juego que los active |
| Vehículos | `partially-integrated` | 3 almendrones decorativos, un solo modelo y orientación este/oeste; sin colisión ni mecánica de conducción |
| Interiores | `prepared` | No existe escena interior jugable en el piloto |
| Efectos | `prepared` | Sin capas de clima/partículas activas |
| Interfaz | `prepared` | La UI usa `packages/design-system/Icon.tsx`; falta plan de sustitución |
| SVG de legado | `not-integrated` | Se conservan como referencia histórica |

`approved` no aplica a ningún recurso: requiere autorización expresa del
titular y no se ha concedido.

## 3. Problemas encontrados y soluciones

| # | Problema | Solución | Archivos |
|---|---|---|---|
| 1 | `format:check` fallaba por 4 JSON de atlas y el manifiesto | El productor serializa con Prettier (`resolveConfig` + `format`) antes de escribir; se regeneró el catálogo | `tools/asset-production/lib/pixel.mjs`, `produce.mjs` |
| 2 | Reproducibilidad no comprobada | Verificación automática de dos ejecuciones y comparación SHA-256 | `tools/asset-production/verify-determinism.mjs`, CI |
| 3 | Autotiling declarado en JSON pero no usado en la escena | Cuadrícula de celdas, prioridad de materiales, bordes de 1 px, máscara 0–15, estampado en `RenderTexture` y fallback `Graphics` | `terrainAutotile.ts`, `drawTerritoryScene.ts` |
| 4 | Farola invisible: `drawDecorationSprite` devolvía `false` para `lamp` pese a existir `street-lamp` | Se eliminó la exclusión y se conectó al frame del atlas | `decorationSprites.ts`, `drawTerritoryScene.ts` |
| 5 | El estado `idle` alternaba sprites de direcciones distintas | Columna fija de reposo por orientación (S:0, N:6, E:10, W:14); los frames de caminata ciclan por dirección | `actorState.ts`, `actor.ts` |
| 6 | Estados de integración inflados | Manifiesto y registro con estados honestos, notas de alcance y consumidores verificables | `produce.mjs`, `manifest.json`, `registry.json` |
| 7 | Validador permisivo | Comprueba máscaras 0–15 y píxeles de borde, frames, pivotes, huellas, procedencia, licencia, consumidor y pruebas, huérfanos y desajustes con el registro | `validate.mjs`, `validate.test.mjs` |
| 8 | Sin protección de distribución | Gate independiente que bloquea el deploy oficial mientras haya recursos de ejecución sin aprobar; CI y previews no lo ejecutan | `distribution-gate.mjs`, `deploy-cloudflare.yml` |
| 9 | 7 vulnerabilidades de dependencias (2 críticas: `tinypool`/`vitest` 3.x) | Actualización coordinada de `vitest` y `@vitest/coverage-v8` a 4.1.12 y `vitest` explícito en la raíz; `npm audit` queda en 0 | `package.json`, `package-lock.json`, workspaces |
| 10 | `.hud-vitals` interceptaba el toque de `destination-cancel` | `.hud-vitals { pointer-events: none; }` sin quitar eventos a los botones | `apps/web/src/styles.css` |
| 11 | Galería sin explorador de sprites ni máscaras | Vista de frames a 1×/2×/3×, máscaras 0–15 con leyenda, comparación por categoría, estados/licencia/procedencia, filtro parcial | `tools/assets-gallery/index.html`, `gallery.js`, `gallery.css` |
| 12 | Sin evidencia visual para revisión artística | `review-sheets.mjs` genera hojas por familia en `docs/art/evidence/review-*.png`; `visual-check.mjs` amplía capturas | `review-sheets.mjs`, `visual-check.mjs`, `docs/art/evidence/` |
| 13 | Documentación dispersa o desactualizada | Este plan, guía de producción, estados, derechos y README actualizados | `docs/art/*`, `docs/status/CURRENT_STATUS.md`, README de assets y galería |

## 4. Dependencias entre tareas

1. Serialización Prettier → reproducibilidad → validación estable.
2. Metadatos de atlas (frames, máscaras, pivotes) → autotiling y máquina de
   estados → pruebas de consumidor → estados honestos del manifiesto.
3. Estados honestos → validador → gate de distribución → deploy.
4. Catálogo y metadatos → galería → capturas y hojas de revisión.
5. Licencia del titular → validación de campos → gate → aprobación manual.

## 5. Criterios de aceptación

| Criterio | Estado | Evidencia |
|---|---|---|
| Generador determinista | Cumplido en local | `node tools/asset-production/verify-determinism.mjs` |
| JSON generado con formato correcto | Cumplido en local | `FORMAT_BASE=origin/main npm run format:check` |
| Atlas PNG válidos y metadatos coherentes | Cumplido en local | `validate.mjs` (PASS) y `validate.test.mjs` (20 pruebas con negativas) |
| Terreno y transiciones funcionales | Cumplido en local | Simulación de cobertura y `RenderTexture`; capturas de escena del E2E |
| Edificios integrados | Parcial | 7 de 20 arquetipos en el piloto, documentado |
| Ciudadanos con estados coherentes | Parcial | `idle`/`walk` reales; `interact`/`sit`/`phone` preparados |
| Props conectados (farola incluida) | Parcial | 7 de 24 frames; farola corregida y probada |
| Vehículos con alcance documentado | Parcial | 1 modelo decorativo en 2 orientaciones |
| Galería completa | Cumplido en local | `visual-check.mjs` en 5 viewports + comprobaciones de detalle |
| Validador reforzado y pruebas negativas | Cumplido en local | `validate.test.mjs` |
| Licencias coherentes | Cumplido en local; aprobación pendiente | `validate.mjs`, `LICENSE`, `ASSET_LICENSE.md` |
| Protección de distribución | Cumplido en local | `distribution-gate.mjs`, `distribution-gate.test.mjs`, workflow de deploy |
| Auditoría de dependencias | Cumplido en local | `npm audit` = 0 vulnerabilidades |
| Rendimiento medido | Parcial (local, sin dispositivo físico) | Sección 6 y `ASSET_PRODUCTION_GUIDE.md` |
| Documentación actualizada | Cumplido en local | Este plan y guía |
| Build, typecheck, lint, formato, design check | Cumplido en local | Ver sección 7 |
| Pruebas web, tools, edge y design-system | Cumplido en local | Ver sección 7 |
| E2E remoto y CI verde | Pendiente de publicar la rama | Se consulta tras el push |
| Aprobación artística y legal (`approved`) | Pendiente del titular | No se autoconcede |

## 6. Rendimiento y dispositivos modestos

Mediciones locales sobre el build de producción (`npm run build`, 2026-12-23):

- `assets/generated/`: 240 533 B totales (8 PNG: 154 171 B; 8 JSON: 40 414 B;
  4 SVG de legado sin consumidor + README).
- `apps/web/dist/` total: 2 525 981 B.
- JS emitido: 28 archivos, 2 221 609 B (607 960 B gzip).
- CSS emitido: 5 archivos, 128 615 B (21 373 B gzip).
- Recursos gráficos incluidos en el build: 5 PNG (146 995 B, 89 206 B gzip)
  y 4 JSON (25 867 B, 3 831 B gzip). Los 5 PNG son terreno, props, edificios,
  ciudadanos y vehículos; interiores, efectos e iconos no entran en el bundle
  porque no tienen consumidor.
- Estrategia: cada PNG y su JSON se cargan una sola vez en la escena con
  `sceneAssets.ts`; `textureAtlas.ts` registra los frames una vez; si falta
  un archivo o su JSON, el dibujo geométrico mantiene la escena jugable y el
  fallo queda en `canvas.dataset.assetsFailed`. La galería y la validación se
  ejecutan fuera del runtime del juego.

Procedimiento reproducible para dispositivo físico y perfilado:

1. `npm run build` y servir `apps/web/dist` en el dispositivo o en red local.
2. Abrir el barrio con las herramientas de desarrollo remotas de Chrome.
3. Anotar `performance.timing` (o la entrada `navigation`), memoria JS
   (`performance.memory` en Chromium), `canvas.dataset.assetsLoaded`,
   `canvas.dataset.assetsFailed` y el valor publicado en `canvas.dataset.sceneFps`.
4. Repetir con red lenta simulada (3G) y con un atlas bloqueado desde el
   bloqueo de peticiones; la escena debe seguir mostrando el fallback.
5. Registrar los valores por dispositivo; los datos de este documento son de
   escritorio/VM y no sustituyen la prueba en teléfono real.

No se ha probado en un teléfono físico en esta sesión.

## 7. Verificación local

Comandos ejecutados sobre el árbol final antes del commit:

- `FORMAT_BASE=origin/main npm run format:check`
- `npm run lint`, `npm run typecheck`, `npm run design:check`
- `npm run build`
- `npm test -w apps/web -- --run` (460/460)
- `npm test -w @nemesis/domain -- --run` (49/49) y `@nemesis/runtime` (75/75)
- `node --test tools/assets-gallery/validate.test.mjs tools/assets-gallery/distribution-gate.test.mjs` (20/20)
- `npm run test:tools` (8), `npm run test:edge` (10), `npm run test:design-system` (4)
- `node tools/assets-gallery/validate.mjs`
- `node tools/asset-production/verify-determinism.mjs`
- `node tools/assets-gallery/visual-check.mjs` (5 viewports + detalle)
- `node tools/assets-gallery/review-sheets.mjs`
- `npm audit` (0 vulnerabilidades)

Los resultados definitivos y el estado de CI se registran en la PR #122 tras
publicar el commit final; este documento no usa ejecuciones de commits
anteriores como evidencia del estado final.

## 8. Riesgos y pendientes

- **Aprobación artística y legal**: todos los recursos siguen en `draft`,
  `owner-review-required`, `distributionReady=false`. El deploy oficial queda
  bloqueado por el gate hasta que el titular apruebe cada recurso con
  evidencia. Los previews de QA no pasan por el gate.
- **Edificios**: los prefabs son completos con huella/ancla/pivote; aún no
  hay piezas separadas intercambiables (fachada, tejado, puerta, ventana) ni
  variantes regionales por provincia o municipio. La arquitectura de
  variantes por arquetipo y nivel está preparada para añadirlas.
- **Vehículos**: solo se usa un almendrón decorativo en dos orientaciones;
  faltan colisiones, mecánicas de conducción y el resto de modelos.
- **Interiores, efectos e interfaz**: preparados; su integración depende
  de escenas y componentes que aún no existen.
- **Dispositivo físico**: no se ha medido en teléfono Android real; queda el
  procedimiento de la sección 6.
- **E2E remoto**: la ejecución de los cinco viewports debe confirmarse en CI
  sobre el SHA publicado.
- **Legado SVG**: se conserva sin integrar; puede retirarse o migrarse cuando
  el titular lo decida.
