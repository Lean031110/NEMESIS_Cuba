# Integración del pack visual de la PR #2 — 2026-12-12

## Resumen ejecutivo

El pack visual de la PR #2 queda importado y consumible por el juego con un
contrato verificable. La integración usa **313 recursos visuales + 8 archivos
de metadatos = 321 archivos**. Los cuatro iconos NEM rechazados
(`UI-MISC-025`, `UI-MISC-026`, `UI-MISC-027`, `UI-MISC-028`) **no forman parte
del pack**: no se copian, no se registran y no se cargan.

Los 313 visuales están técnicamente aprobados y verificados por SHA-256. La
publicación/distribución sigue bloqueada por la licencia del pack (F0-003): el
registro de procedencia está en revisión y no existe firma del propietario. Por
eso el manifiesto declara `distributionReady: false` y el flag de runtime nace
en `off`.

## Base y fuentes

| Dato | Valor |
| --- | --- |
| `main` base | `ffb1331` (`Merge pull request #43`) |
| PR de assets | #2, rama `art/visual-foundation-pack-2026-12-04` |
| Lock de origen | `tools/asset-integration/asset-pack.lock.json` |
| Manifiesto de runtime | `apps/web/src/game/assets/pack.generated.json` |
| Rama de integración | `feat/asset-pack-integration-2026-12-12` |

## Contrato del pack

1. **Lock**: fuente de verdad con `id`, `assetId`, `publicPath`, `sha256`,
   `bytes`, `width`, `height`, `category`, `kind` y metadatos relacionados.
2. **Runtime**: `pack.generated.json` se genera desde el lock y se sincroniza
   con una prueba. No se edita a mano.
3. **Carga**: `loadPack.ts` descarga cada archivo, calcula SHA-256 y solo crea
   un `Blob`/`Image` si coincide. Un fallo aísla el recurso y usa el fallback;
   no rompe la pantalla. La UI pide un asset por ID (`usePackAsset`); no baja
   los 260 iconos para pintar uno.
4. **Categorías**: el flag `VITE_ASSET_PACK` (`off`, `ui`, `world`, `all`)
   enciende solo lo que se está integrando. `off` es el valor por defecto.
5. **Rechazos**: el importador falla si aparece cualquier `UI-MISC-025..028` o
   si un registro visual no está `APPROVED`.

## Recursos por categoría y consumidor

| Categoría | Archivos | Consumidor | Estado de integración |
| --- | ---: | --- | --- |
| `brand` | 3 | `BrandMark`, favicon del portal | Isotipo aplicado en login; masters disponibles |
| `ui-icons` | 260 | `PackIcon`; dock de `PhoneShell`; accesos de `HomeApp` | 12 iconos colocados; los 260 cargables por ID |
| `nine-slice` | 41 | `NineSliceFrame`; CSS generado | HUD usa `ui-kit-048`; 41 clases disponibles |
| `props` | 6 | `drawApprovedProps` | Palma, farola, banco, papelera, parada y arbusto |
| `emotes` | 2 | `registerEmoteTextures` / `showEmote` | Emote al tocar un NPC |
| `wind` | 1 | `registerWind` | Hojas de viento animadas en la escena |
| **Total visual** | **313** | | |
| `ui/icon-master` | 4 | Maestros de iconos; sidecar de `ui-icons` | Cargados y verificados |
| `ui/component-meta` | 1 | Sidecar de `nine-slice` | Cargado y verificado |
| `sprites/emotes` | 2 | Atlas de emotes | Cargados y usados por frames |
| `clima/viento` | 1 | Atlas de viento | Cargado y usado por frames |
| **Total metadatos** | **8** | | |

Los 313 visuales tienen un consumidor de categoría declarado en
`ASSET_CONSUMERS`. Que un icono no esté colocado todavía en una pantalla no
significa que esté fuera del pack: se puede consumir con
`<PackIcon assetId="…" />` sin añadir otro pipeline.

## Integración visual aplicada

- **Marca**: `BrandMark` usa `brand/logo` (isotipo 64) y su `srcSet` 8x con el
  maestro 512. El portal usa el isotipo como favicon. No se creó un logo
  alternativo.
- **Teléfono**: el dock de `PhoneShell` y los accesos de `HomeApp` usan
  `PackIcon`; si el flag está apagado conservan el glifo textual.
- **HUD**: `NineSliceFrame` pinta el marco `ui-kit-048` en el panel de HUD; si
  no hay asset, mantiene el borde CSS actual.
- **Mundo**: la escena del primer barrio dibuja props aprobados (`palm`,
  `lamp`, `bench`, `trash`, `bus-stop`, `bush`). Los tipos sin sprite siguen
  usando el dibujo vectorial de respaldo. Se añadieron ocho decoraciones
  nuevas al contenido del barrio piloto.
- **Emotes**: al seleccionar un NPC se muestra un emote 16×16 acorde a su
  actividad. La carga es perezosa: no se descarga el atlas hasta el primer
  toque.
- **Viento**: seis hojas animadas reciclan el atlas de 4 frames; es ambiente,
  no gameplay.
- **Tipos de escena**: `packages/domain/src/scene.ts` acepta `bench`, `trash`,
  `bus-stop` y `bush` con huellas explícitas, para que el contenido y el
  renderizado compartan contrato.

## Licencias y procedencia

- Los 313 visuales están `APPROVED` en el catálogo técnico, pero **no** están
  aprobados para distribución.
- El registro de procedencia permanece en revisión (F0-003). No se inventaron
  autorías ni licencias.
- `distributionReady: false` en el lock y en el manifiesto de runtime.
- Cualquier publicación del pack requiere la firma del propietario y la
  actualización del registro; hasta entonces el flag debe quedar en `off` en
  producción.

## Evidencias visuales

- [Pack apagado — dock con glifos](evidence/asset-pack-off-apps.png)
- [Pack encendido — dock con iconos del pack](evidence/asset-pack-on-apps.png)
- [Pack encendido — barrio con props](evidence/asset-pack-on-barrio.png)
- [Pack encendido — isotipo en el acceso](evidence/asset-pack-on-brand.png)

## Pruebas

| Prueba | Comando | Resultado |
| --- | --- | --- |
| Importador y lock | `node --test tools/asset-integration/import-pack.test.mjs` | 6/6 |
| Catálogo, hashes y fallback | `npm test -w @nemesis/web -- --run src/game/assets/assetPack.test.ts` | 11/11 |
| Escena y mobiliario | `npm test -w @nemesis/web -- --run src/game/territory/sceneModel.test.ts` | 31/31 |
| Typecheck web | `npm run typecheck -w @nemesis/web` | OK |
| E2E de assets (Chromium) | `node tools/asset-integration/e2e-assets.mjs` | 321 archivos con hash, isotipo 64/512, 6 muestras decodificadas |
| E2E completo | `E2E_VIEWPORTS=360x640 npm run test:e2e` | OK con `VITE_ASSET_PACK=all` |
| Formato de contenido | `npm run scenes:check` | OK |

El E2E de assets compila con `VITE_ASSET_PACK=all`, sirve `apps/web/dist` y
comprueba que cada archivo del lock responde 200 con su SHA-256, que el isotipo
se pinta desde el pack y que un icono, un 9-slice, un prop, un emote y el viento
decodifican en Chromium.

## Límites conocidos

- Solo 12 de los 260 iconos están colocados en el dock/home. El resto está
  disponible por ID; no se inventaron pantallas nuevas para “usar todo”.
- El 9-slice tiene 41 clases generadas; el HUD usa una. Las demás quedan listas
  para las PR de pantallas.
- Los emotes se disparan al tocar un NPC; no hay todavía un sistema de chat
  social que los use.
- El viento es ambiente y no tiene efecto de gameplay.
- El pack sigue sin aprobación de distribución; el flag `off` es obligatorio
  fuera de desarrollo/staging controlado.

## Rollback

Poner `VITE_ASSET_PACK=off` y reconstruir la web. El juego vuelve a los glifos,
bordes y dibujos vectoriales anteriores sin borrar el pack ni el lock.

## Archivos principales

- `tools/asset-integration/import-pack.mjs`
- `tools/asset-integration/asset-pack.lock.json`
- `tools/asset-integration/e2e-assets.mjs`
- `apps/web/src/game/assets/`
- `apps/web/src/game/NeighborhoodScene.ts`
- `apps/web/src/game/territory/drawTerritoryScene.ts`
- `packages/domain/src/scene.ts`
- `apps/web/src/game/territory/data/playable-scenes.json`
