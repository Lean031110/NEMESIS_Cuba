# Procedimiento de integración de #160–#163 y #159

**Estado:** ejecutado el 31/12 UTC con la autorización del propietario
publicada en #164. El procedimiento se conserva como registro histórico de las
reglas aplicadas. `main` pasó de `d1a0ccd544dacbda7a48448fe2db0c02d40f7abc` a
`507aaee0d9bdcaedb58f2e7b3dbf38ffd5f81736` tras #173 y #160–#163; #159 es la
última PR de la secuencia y se fusiona cuando su CI esté verde. El historial
real de SHA, conflictos y fusiones está en la última sección.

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

## Historial real de la integración (31/12 UTC)

| PR | Rama | SHA validado (CI 19/19 `success`, `CLEAN`) | Integración en `main` |
|---|---|---|---|
| #173 | `fix/e2e-browser-stability` | `46f7b2cf208a3712c098555dd9d368365185039f` | squash `3628b3cc7b595fe855de15d055ba23096dc483d3` |
| #160 | `feat/housing-category-profiles` | merge de `main` `3628b3cc` → `d7a2c971e167a189bae0a85f4241edea2eaf9812` | squash `6b0f5ccf98c80c1baacd795e1f1c9f029d9642e8` |
| #161 | `fix/decoration-footprints-anchors` | merge de `main` `6b0f5ccf` → `1578be11c5becd597a2b9046d4f7cad6b0c3694c` | squash `4891d0c62578049e62576c6aed6808128af8964d` |
| #162 | `docs/vehicle-inventory` | merge de `main` `4891d0c6` → `29375c142cacbadfca17312028ce0f93dbee270a` | squash `7e4ddd9a3555d18075461bd0fd29fbf6903a0628` |
| #163 | `perf/android-readiness` | merge de `main` `7e4ddd9a` → `e8045c89ee82eede37e984e5d61c47d7c0a14011` | squash `507aaee0d9bdcaedb58f2e7b3dbf38ffd5f81736` |
| #159 | `docs/status-phase2-integrated` | HEAD con este historial; CI propia sobre el SHA nuevo | pendiente al escribir esta sección; squash final anotado en #164 |

- **#173 fue una PR previa necesaria**: la CI de #160 falló por dos causas
  reales (fallos E2E de `destino-toque` e `interior-bodega`, y la prueba de TTL
  de notificaciones de 60 ms) y por `npm audit --audit-level=high`. Se corrigió
  en #173, no con reintentos ni timeouts más largos. El primer intento de #173
  (`60dbeb64`) falló en `npm audit` y en `notification_check`; corregido en
  `ff0a82a1` y `46f7b2cf`, validado de nuevo en CI.
- **#160:** merge con `main` `3628b3cc` sin conflictos; local `npm ci` limpio,
  `scenes:check` OK, contenido 18/18 y `assetConsumers` 22/22. CI del merge
  19/19 `success` (18 comprobaciones reales + CodeRabbit `SKIPPED`).
- **#161:** merge con `main` `6b0f5ccf`; conflictos en
  `apps/web/src/game/territory/assetConsumers.test.ts` (se conservan
  `DECORATION_FOOTPRINTS_PX`, `HOUSING_VISUAL_TIERS` y
  `listPlayableSceneIds`/`loadPlayableScene`),
  `tools/world-content/tests/scene-content.test.mjs` (se conservan las pruebas
  de decoración y vivienda) y `playable-scenes.json` (regenerado con
  `npm run scenes:export`; `content sha256`
  `3f03004575c6b0efcce845ed1fa691a0b1695385c7dc7b9e1b82849ab80fdf39`). Local:
  contenido 19/19, `assetConsumers` + `sceneModel` 53/53, `scenes:check` OK.
  CI del merge 19/19 `success`.
- **#162:** merge con `main` `4891d0c6`; conflicto solo en las importaciones de
  `assetConsumers.test.ts`, resuelto conservando ambos lados. Local:
  `assetConsumers` 24/24, `scenes:check` OK. CI del merge 19/19 `success`.
- **#163:** merge con `main` `7e4ddd9a` sin conflictos. Local: `perfProbe`,
  `InteriorScene`, `sceneAssets`, `stressPlanning` y `assetConsumers` 54/54,
  `scenes:check` OK. CI del merge 19/19 `success`.
- **#159:** actualiza este historial y `CURRENT_STATUS.md`; su CI se ejecuta
  sobre el SHA nuevo antes de fusionar. No se hizo force-push, no se saltó
  protección alguna, no se reutilizó CI de SHA anteriores y no se publicó nada.
