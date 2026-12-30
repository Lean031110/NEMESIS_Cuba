# Procedimiento de integración de #160–#163 y #159

**Estado:** preparado, no ejecutado. Ninguna PR está fusionada ni autorizada para
fusionar. `main` debe permanecer en
`d1a0ccd544dacbda7a48448fe2db0c02d40f7abc` hasta que el propietario autorice la
integración.

La trazabilidad independiente se conserva: cada fase tiene su rama y su PR, y
no se cierra ni se elimina ninguna. La PR #164
(`integrate/phase2-evolution-2026-12-29`) es solo la referencia de que las
cuatro fases funcionan juntas; no se usa para fusionar de una vez sin
autorización expresa.

## Reglas de la integración

- No fusionar sin autorización explícita del propietario.
- No reutilizar resultados de CI de un SHA anterior para justificar un SHA
  nuevo. Si una rama cambia, hay que ejecutar sus comprobaciones locales y
  esperar la CI del HEAD nuevo.
- No debilitar pruebas, no ocultar fallos y no cambiar dependencias para
  conseguir un resultado verde.
- No hacer force-push ni reescribir historia. Los conflictos se resuelven en la
  rama de la PR y conservando los cambios de ambos lados.
- Si cambia la fuente de contenido de escenas, se edita
  `tools/world-content/content/playable-scenes/scenes.json` (nunca el JSON
  generado a mano) y se ejecuta `npm run scenes:export`.
- No reutilizar resultados de escritorio o CI como medición de Android físico.
- Assets: se mantiene `draft`, `owner-review-required`,
  `distributionReady=false` y el gate cerrado. Validar técnicamente un atlas no
  aprueba derechos de distribución.
- No aplicar migraciones ni desplegar desde este procedimiento.

## Orden acordado

1. **#160 · Fachadas por categoría** (`feat/housing-category-profiles`).
2. **#161 · Huellas y anclajes** (`fix/decoration-footprints-anchors`).
3. **#162 · Inventario de vehículos** (`docs/vehicle-inventory`).
4. **#163 · Sonda de rendimiento y preparación Android** (`perf/android-readiness`).
5. **#159 · Actualización documental final** (`docs/status-phase2-integrated`).

## Comprobaciones por PR

Antes de cada integración y sobre el HEAD exacto que se va a fusionar:

```bash
npm ci
npm run typecheck
npm run lint
npm run format:check
npm run scenes:check
npm run design:check
npx --workspace @nemesis/web vitest run \
  src/game/territory/assetConsumers.test.ts \
  src/game/territory/sceneModel.test.ts \
  src/game/perfProbe.test.ts \
  src/game/interiors/InteriorScene.test.ts \
  src/game/sceneAssets.test.ts \
  src/game/territory/stressPlanning.test.ts
node --test \
  tools/world-content/tests/scene-content.test.mjs \
  tools/world-content/tests/territory-ids.test.mjs
node tools/assets-gallery/validate.mjs
node --test tools/assets-gallery/validate.test.mjs tools/assets-gallery/distribution-gate.test.mjs
```

Y la CI completa (19 comprobaciones) en el SHA nuevo. `CodeRabbit` aparece
`SKIPPED` y no se cuenta como revisión técnica satisfactoria.

Puntos específicos a revisar en cada paso:

- **#160:** `housingCategory` validado en `parseSceneConfig`,
  `validateSceneConfig`, el paquete de escenas y `scene-export`; la categoría
  no cambia `x`, `y`, `width`, `height`, colisión ni profundidad; la fachada
  tiene fallback al arquetipo y, si falta el atlas o el frame, al dibujo
  geométrico.
- **#161:** huellas y anclajes de props, vehículos y mobiliario verificados
  contra el alfa real de los PNG a `TILE_SCALE=2`; ninguna decoración sale de
  la escena; las posiciones lógicas del mundo y la geometría autoritativa del
  servidor no cambian.
- **#162:** inventario real de 8 celdas consumidas y 24 sin consumidor; las
  columnas 0/2 y 1/3 son dibujos idénticos (dos dibujos por modelo, no cuatro);
  los vehículos son decoración estática, sin conducción ni colisión simuladas.
- **#163:** lectura de `globalThis.performance.memory` con `null` si no existe;
  ventana nueva al entrar y salir de un interior; timestamp regresivo no
  invalida la referencia; la sonda no añade listeners, timers ni trabajo pesado
  por frame; `window.__NEMESIS_PERF__` desaparece al destruir la aplicación.
  La medición en dispositivo Android físico sigue pendiente de hardware real.
- **#159:** actualizar el estado con los SHA realmente fusionados, sin
  presentar como abiertas PR ya integradas; ejecutar CI sobre el SHA final.

## Pasos para cada PR cuando se autorice

1. `git fetch origin`; confirmar `main` actual, estado, base y HEAD de la PR.
2. Integrar `main` actualizado en la rama de la PR (merge, no rebase forzado).
   Si hay conflicto, conservar ambos cambios y regenerar `playable-scenes.json`
   con `npm run scenes:export`.
3. Ejecutar las comprobaciones de la sección anterior sobre el SHA resultante y
   hacer push.
4. Esperar la CI completa del SHA nuevo; comprobar Quality Gate, CodeQL y las 5
   ventanas E2E. Si falla, corregir y repetir desde el paso 3.
5. Solo con autorización del propietario, fusionar la PR. Anotar el SHA de
   merge y no cerrar la rama hasta que el propietario lo decida.
6. Para la PR siguiente, repetir desde el paso 1 con el `main` ya actualizado.
   No dar por válida la CI anterior de esa rama.
7. Al final, en #159, actualizar `docs/status/CURRENT_STATUS.md` y cualquier
   enlace de estado con los SHA reales, y ejecutar su CI antes de fusionarla.

La PR #164 se mantiene en borrador como referencia conjunta y puede
actualizarse con las ramas corregidas; no se fusiona por esta vía.
