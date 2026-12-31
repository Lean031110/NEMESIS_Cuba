# Plan de finalización del sistema de assets 2D

Fecha: 2026-12-24. Rama: `feat/assets-gallery-generated-foundation` (PR #122,
Draft). Referencia de partida: `e91b08654c2956064bb9ec4c6e0217937070de39`; base
`origin/main` = `387e84ac`.

Este documento inventaría los recursos, fija el estado real de integración,
registra los problemas encontrados y las soluciones aplicadas o pendientes, y
sirve de lista de aceptación. La validación técnica no equivale a aprobación
artística ni legal: todos los recursos siguen en `draft`,
`licenseStatus=owner-review-required`, `embeddedDistribution=true`,
`standaloneRedistribution=false` y `distributionReady=false`.

## 1. Inventario de recursos

Fuente canónica: `tools/assets-gallery/manifest.json` (catálogo visual) y
`tools/world-content/content/assets/registry.json` (registro). El productor
`tools/asset-production/produce.mjs` escribe ambos.

| Recurso | Formato | Tamaño | Peso PNG+JSON | Estado | Integración |
|---|---|---|---|---|---|
| `terrain-caribbean-v002` | PNG + JSON | 15 filas × 20 cols, celda 16×16 | 91 452 + 9 399 B | `draft` | `partially-integrated` (6/15 familias) |
| `props-urban-v002` | PNG + JSON | 32 frames (8×4) | 7 172 + 8 377 B | `draft` | `partially-integrated` (7/32) |
| `buildings-community-v002` | PNG + JSON | 23 prefabs (4×6) | 16 529 + 7 218 B | `draft` | `partially-integrated` (7/23) |
| `characters-citizens-v002` | PNG + JSON | 8 ciudadanos, 29 columnas | 42 316 + 4 665 B | `draft` | `partially-integrated` |
| `vehicles-cuban-v001` | PNG + JSON | 8 modelos × 4 orientaciones | 9 122 + 5 399 B | `draft` | `partially-integrated` (1 modelo) |
| `interiors-furniture-v001` | PNG + JSON | 24 muebles | 2 484 + 6 858 B | `draft` | `prepared` |
| `effects-ambient-v001` | PNG + JSON | 16 efectos | 1 563 + 1 606 B | `draft` | `prepared` |
| `ui-icons-v001` | PNG + JSON | 32 iconos | 3 129 + 2 487 B | `draft` | `prepared` |
| `generated-ground-tileset-v001` | SVG | 128×128 | — | `draft` | `not-integrated` |
| `generated-urban-props-v001` | SVG | 256×96 | — | `draft` | `not-integrated` |
| `generated-cuban-buildings-v001` | SVG | 192×128 | — | `draft` | `not-integrated` |
| `generated-citizens-v001` | SVG | 128×256 | — | `draft` | `not-integrated` |

Total en `assets/generated/`: 266 393 B (incluye README y los 4 SVG de legado).
Los 8 atlas PNG suman 173 767 B; sus 8 JSON suman 46 009 B.

### Contenido de los atlas nuevos

- Terreno: 15 materiales. Cada familia tiene 4 centros sin costuras y 16
  máscaras de transición (0–15) en columnas 4–19, con bits `N=1, E=2, S=4,
  W=8`. Cada familia declara `integrationStatus` (`integrated` para `grass`,
  `dirt`, `sidewalk`, `asphalt`, `water`, `sand`; `prepared` para las otras 9).
- Props: 32 frames (palmas, árbol, arbusto, jardineras, banco, farola,
  papelera, parada, señal, valla, fuente, buzón, mesa exterior, silla, kiosco,
  puesto de mercado, caja, jarra, roca, hierba, tendedera, mesa de dominó,
  hidrante, columpio, tobogán y nuevos elementos de calle, parque y comercio).
- Edificios: 23 prefabs (15 arquetipos de servicios y vivienda más 8 diseños
  de vivienda: 5 categorías VIS-001, repartida, portal y escalonada), con
  variación determinista de tejado, cornisa, persianas, toldos y detalles; la
  variante se registra en los metadatos. Siguen siendo prefabs completos sin
  piezas modulares separadas ni arquitectura provincial verificada.
- Ciudadanos: 8 personajes. `idle` usa 2 poses propias por orientación
  (S: 0–1, N: 23–24, E: 25–26, W: 27–28), separadas de `walk` (S: 2–5,
  N: 6–9, E: 10–13, W: 14–17). `interact`, `sit` y `phone` quedan preparados.
- Vehículos: 8 modelos en cuatro orientaciones, con luces, ventanas, ruedas y
  detalles por variante.
- Interiores, efectos e interfaz: preparados, sin consumidor de juego.

## 2. Estado real de integración

Estados posibles y no equivalentes: `produced`, `validated`,
`partially-integrated`, `integrated`, `prepared`, `approved`.

| Familia | Estado | Evidencia de consumo |
|---|---|---|
| Terreno | `partially-integrated` | `terrainAutotile.ts` construye la cuadrícula y elige centro o máscara; `drawTerritoryScene.ts` estampa en `RenderTexture` con capa inferior; 6 de 15 familias se usan en barrio urbano y costa; `terrainAutotile.test.ts`, `assetConsumers.test.ts` |
| Props | `partially-integrated` | 7 de 32 frames usados en el piloto (`palm-large`, `palm-small`, `street-lamp`, `laundry-line`, `crate`, `market-stall`, `domino-table`); decisión real en `decorationSpritePlan`; `decorationSprites.test.ts`, `assetConsumers.test.ts` |
| Edificios | `partially-integrated` | 7 de 23 prefabs usados en el piloto (bodega, consultorio, escuela, mercado, casa, delegación, parque); huella, ancla, pivote, posición y profundidad probadas en `assetConsumers.test.ts` |
| Ciudadanos | `partially-integrated` | Reposo direccional de 2 poses y `walk` de 4 frames por dirección vía `actorState.ts` y `actor.ts`; `actorState.test.ts`, `assetConsumers.test.ts`; `interact`, `sit` y `phone` preparados sin estado de juego que los active |
| Vehículos | `partially-integrated` | 3 almendrones decorativos, un solo modelo y orientación este/oeste; `decorationSpritePlan` y `assetConsumers.test.ts`; sin colisión ni conducción |
| Interiores | `prepared` | No existe escena interior jugable en el piloto |
| Efectos | `prepared` | Sin capas de clima/partículas activas |
| Interfaz | `prepared` | La UI usa `packages/design-system/Icon.tsx`; falta plan de sustitución |
| SVG de legado | `not-integrated` | Se conservan como referencia histórica |

`approved` no aplica a ningún recurso: requiere autorización expresa del
titular y no se ha concedido.

## 3. Problemas encontrados y soluciones

| # | Problema | Solución | Archivos |
|---|---|---|---|
| 1 | Contradicción de licencia: `redistribution=false` fijo frente a `true` al aprobar | Modelo separado en `embeddedDistribution=true` y `standaloneRedistribution=false`, más `commercialUse`, `modification`, `thirdPartyReuse`, `aiTraining`; campo obsoleto rechazado; aprobación exige `rights-cleared`, revisor, fecha y evidencia | `tools/world-content/src/assets.mjs`, `produce.mjs`, `validate.mjs`, `manifest.json`, `registry.json` |
| 2 | Gate podía pasar con registro incompleto o PNG alterado con hash antiguo | Gate independiente que recalcula SHA-256 y decodifica el PNG, valida PNG+JSON, metadatos, manifiesto↔registro, licencia, alcance, prohibición independiente, aprobación, revisor, evidencia y dimensiones; pruebas con PNG real mutado | `distribution-gate.mjs`, `distribution-gate.test.mjs` |
| 3 | `npm run deploy:edge` evitaba el gate | `predeploy:edge` ejecuta el gate antes de `deploy:edge`; prueba que exige el script y el paso en el workflow; documentada la diferencia staging público frente a preview QA | `package.json`, `deploy-cloudflare.yml`, `CLOUDFLARE_DEPLOYMENT.md` |
| 4 | Pruebas de consumo solo comprobaban metadatos | Pruebas por consumidor sobre PNG y JSON reales: terreno (cuadrícula, máscara, frames Phaser, transiciones, cobertura sin huecos, fallback), props (correspondencia, sprite, fallback), edificios (prefab, ancla/huella, posición, profundidad), ciudadanos (frames, orientación, reposo, caminar, estados futuros) y vehículos (modelo, orientación, posición, límites) | `assetConsumers.test.ts`, `decorationSprites.ts`, `drawTerritoryScene.ts`, `terrainAutotile.test.ts`, `actorState.test.ts` |
| 5 | Huecos reales en máscaras recortadas del autotiling | Capa inferior opaca (`underlayFrame`) del material vecino antes de cada máscara; detectado por la prueba de cobertura con PNG real | `drawTerritoryScene.ts`, `terrainAutotile.test.ts` |
| 6 | Playa y arena se solapaban por redondeo de celdas | `cellRangeForRect` redondea límites para no solapar celdas; prueba de la plantilla costera con `sand`/`water` visibles | `terrainAutotile.ts`, `terrainAutotile.test.ts` |
| 7 | `idle` norte/este/oeste usaba el inicio de `walk` | 2 poses propias de reposo por orientación en columnas 23–28, separadas de caminata; atlas de 29 columnas | `produce.mjs`, `actorState.ts`, `actor.ts`, `actorState.test.ts` |
| 8 | Validador permisivo y pruebas negativas que duplicaban columnas | Valida 16 máscaras, bordes, esquinas, transparencia, centro, límites, pivotes, huellas, hashes, metadatos, huérfanos y registro; pruebas que mutan píxeles reales del PNG y del fixture del repositorio | `validate.mjs`, `validate.test.mjs` |
| 9 | Arte repetitivo y props limitados | 8 props nuevos (32 total), 3 diseños de vivienda (23 prefabs), variación de fachadas/tejados/balcones/comercios y detalles de vehículos; sin salir de VIS-001 | `produce.mjs`, hojas `review-*.png` |
| 10 | Hojas de revisión sin captura real de escena | `review-sheets.mjs` incrusta la captura Phaser real del E2E junto a 1×/2×/3× y transparencia | `review-sheets.mjs`, `docs/art/evidence/review-*.png` |
| 11 | Sin medición reproducible de carga y red lenta | `performance-check.mjs` mide bytes/gzip de assets y build, carga normal, 3G simulada (400 ms/50 kB/s), memoria JS, 600 celdas en canvas y fallo al bloquear props; guarda JSON | `performance-check.mjs`, `docs/art/evidence/performance-local.json` |
| 12 | CI sin auditoría de dependencias | Paso `npm run audit:deps` (`npm audit --audit-level=high`), sin actualizaciones forzadas | `.github/workflows/ci.yml`, `package.json` |
| 13 | Documentación desincronizada | AGENTS, licencias, avisos, README, guía de producción, integración, derechos, estado y despliegue alineados con código y pruebas | `AGENTS.md`, `ASSET_LICENSE.md`, `docs/art/*`, `docs/status/CURRENT_STATUS.md` |

## 4. Criterios de aceptación

| Criterio | Estado | Evidencia |
|---|---|---|
| Contratos de licencia sin contradicciones | Cumplido en local | `validate.mjs`, `validate.test.mjs` (casos draft, aprobado, sin evidencia, redistribución independiente, contradicción, campo obsoleto) |
| Gate resistente a bypass | Cumplido en local | `distribution-gate.test.mjs`, guard de scripts/workflow |
| Pruebas de consumo real | Cumplido en local | `assetConsumers.test.ts` (18 pruebas con PNG/JSON reales) |
| Autotiling validado con PNG reales | Cumplido en local | `terrainAutotile.test.ts` (7 pruebas, cobertura y 16 máscaras) |
| Estados de actores correctos | Cumplido en local | `actorState.test.ts` (reposo direccional propio y caminata) |
| Catálogo y documentación coherentes | Cumplido en local | Generador determinista + documentos sincronizados |
| Galería funcional | Cumplido en local | `visual-check.mjs` en 5 viewports + detalle (96 frames, máscaras, animación) |
| Revisión visual de todas las familias | Parcial (automática) | `review-*.png` regeneradas con escena real; falta revisión artística humana |
| Rendimiento y límites documentados | Parcial (local, sin teléfono físico) | Sección 5 y `performance-local.json` |
| Pruebas y workflows en verde sobre SHA final | BLOQUEADO en `3512aa25` | CI, PG17/18, P1, P2 y economía pasaron; `Chromium headless · 5 viewports` falló en la verificación de backoff de `/ready` (intervalos `960, 1265, 17 ms`). Corregido el monitor y añadida prueba de regresión en el siguiente commit; se debe exigir CI verde en el nuevo SHA. |
| Aprobación artística y legal (`approved`) | Pendiente del titular | No se autoconcede |

## 5. Rendimiento y dispositivos modestos

Mediciones locales (`2026-12-24`) con `npm run build -w @nemesis/web` y
`node tools/assets-gallery/performance-check.mjs`, Chromium headless en VM
(viewport 390×844). Datos completos en
`docs/art/evidence/performance-local.json`:

- `assets/generated/`: 266 393 B totales (8 PNG: 173 767 B; 8 JSON: 46 009 B;
  4 SVG de legado + README).
- `apps/web/dist/` total: 2 736 853 B (790 613 B gzip).
- JS emitido: 28 archivos, 2 404 075 B (662 135 B gzip); el chunk de juego
  `GameView` es 1 639,55 kB (453,98 kB gzip) porque incluye Phaser.
- CSS: 5 archivos, 128 615 B (21 121 B gzip).
- Recursos de ejecución en el build: 5 PNG (166 591 B, 100 505 B gzip) y
  5 JSON (35 058 B, 5 566 B gzip). Interiores, efectos e iconos no entran en
  el bundle porque no tienen consumidor.
- Carga en Chromium normal: 5/5 recursos, 0 fallos, 63,4 ms; composición de
  600 celdas 32×32 en canvas 2D: 8,2 ms; memoria JS reportada por
  `performance.memory`: 10 000 000 B (valor cuantizado del navegador).
- Red lenta simulada (CDP: 400 ms de latencia, 50 kB/s de bajada): 5/5
  recursos, 0 fallos, 6 197,5 ms; composición 7,8 ms.
- Fallback: al bloquear `urban-props-v002.png`, cargan 4/5 recursos y el fallo
  del PNG de props queda registrado sin romper el resto; en el juego las
  capas sin recurso usan el dibujo geométrico y `canvas.dataset.assetsFailed`.
- Decodificación: `decodeMs` 0–0,1 ms porque `createImageBitmap` ya decodifica
  al crear el bitmap; la carga incluye descarga y decodificación real.
- Límites de la medición: no es un teléfono Android físico, no mide GPU real
  (headless usa SwiftShader), `performance.memory` está cuantizada y la
  composición en canvas es un proxy local del estampado, no los FPS de
  `NeighborhoodScene`. Los FPS reales se leen en `canvas.dataset.sceneFps`
  durante la exploración; el E2E local/remoto no se ejecutó en esta sesión
  porque falta PostgreSQL en el entorno.
- Estrategia: cada PNG y JSON se carga una sola vez (`sceneAssets.ts`);
  `textureAtlas.ts` registra los frames una vez; si falta un archivo o su
  JSON, el dibujo geométrico mantiene la escena jugable.

Procedimiento reproducible para teléfono físico (versión ampliada con la sonda
`window.__NEMESIS_PERF__`, escenarios y hoja de registro en
`docs/operations/ANDROID_DEVICE_BENCHMARK.md`):

1. `npm run build -w @nemesis/web` y servir el build (o usar staging).
2. Abrir el barrio en Chrome Android con depuración remota.
3. Anotar entrada `navigation` (DOMContentLoaded/load), memoria JS si está
   disponible, `canvas.dataset.assetsLoaded`, `assetsFailed` y `sceneFps`
   tras 10 s de exploración.
4. Repetir con red 3G lenta y con un atlas bloqueado desde DevTools; verificar
   que la escena sigue mostrando el fallback.
5. Repetir en al menos un Android modesto; registrar modelo, versión de
   Android, navegador y valores.

**Pendiente expreso:** no se ha probado en teléfono físico ni se han medido
FPS reales en dispositivo; no se inventan resultados.

## 6. Verificación local

Comandos ejecutados sobre el árbol final:

- `FORMAT_BASE=origin/main npm run format:check` (61 archivos correctos)
- `npm run build -w @nemesis/web`
- `npm test -w apps/web -- --run` (476/476)
- `node --test tools/assets-gallery/validate.test.mjs tools/assets-gallery/distribution-gate.test.mjs` (36/36)
- `node tools/assets-gallery/validate.mjs` (PASS, 12 assets)
- `node tools/asset-production/verify-determinism.mjs` (PASS, 22 archivos)
- `npm run test:tools`, `npm run test:edge`, `npm run test:design-system`
- `npm run audit:deps` (0 vulnerabilidades)
- `node tools/assets-gallery/visual-check.mjs` (5 viewports + detalle)
- `node tools/assets-gallery/review-sheets.mjs` (hojas por familia)
- `node tools/assets-gallery/performance-check.mjs`

Notas de entorno: el `npm install --no-package-lock` local con Node 24/npm 11
instaló dos versiones de Vite (7.3.8 en `apps/web` y 8.4.6 en la raíz), por lo
que `typecheck` falla solo en `vite.config.ts` por tipos incompatibles de
plugins; el código fuente de la app no presenta errores de tipos. La CI usa
`npm ci` con el lockfile. No se modificó `package-lock.json`.

## 7. Riesgos y pendientes

- **CI remota**: la ejecución `Chromium headless · 5 viewports` del SHA `3512aa25` falló en una ráfaga de sondeos `/ready` (`960, 1265, 17 ms`). Se corrigió la carrera de `pendingProbe` para que no salte el backoff y se añadió una prueba determinista; el nuevo SHA debe completar todos los workflows antes de cerrar la fase.

- **Aprobación artística y legal**: todos los recursos siguen en `draft`; el
  gate bloquea el deploy oficial de staging hasta la aprobación del titular.
- **Edificios**: prefabs completos con variación de fachada, sin piezas
  modulares separadas ni variantes provinciales verificadas.
- **Vehículos**: un solo modelo decorativo en dos orientaciones; sin colisión
  ni conducción.
- **Interiores, efectos e interfaz**: preparados; dependen de escenas y
  componentes que aún no existen.
- **Dispositivo físico**: falta medir en Android real y confirmar FPS/memoria.
- **E2E local/remoto**: no ejecutado en esta sesión (requiere PostgreSQL); se
  confirma en CI sobre el SHA publicado.
- **Legado SVG**: se conserva sin integrar.
