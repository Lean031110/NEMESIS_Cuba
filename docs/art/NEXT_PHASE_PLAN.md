# Plan de la siguiente fase

**Estado:** el rendimiento en dispositivo físico sigue sin medirse. La sonda y
el procedimiento están preparados; ver `docs/operations/ANDROID_DEVICE_BENCHMARK.md`.
No se presentan resultados de hardware inventados ni de emulador.

## 1. Rendimiento y dispositivos

Objetivo: medir antes de optimizar. No hay resultados de Android físico; el
`performance-local.json` existente es de Chromium headless en escritorio.

- Sonda real `apps/web/src/game/perfProbe.ts`: FPS/frame time p50/p95/máximo y
  frames lentos por escena, heap vía `performance.memory` (o `null` si no
  existe), contadores de escena; accesible en `window.__NEMESIS_PERF__` y en
  `canvas.dataset` del barrio.
- Prueba en Android físico (gama modesta y media) con el procedimiento de
  `docs/operations/ANDROID_DEVICE_BENCHMARK.md`:
  - FPS con el barrio completo, con interiores abiertos y con muchos NPC.
  - Memoria JS/GPU antes y después de entrar y salir de un interior 10 veces.
  - Tiempo de carga inicial de `/juego` y de la primera entrada en un interior.
  - Uso de red al pedir `game:interiors` y su JSON.
- Fugas: comprobar texturas, frames registrados, listeners de puntero/teclado,
  `RenderTexture`, colecciones `#leaves`/`#ripples`/`#transients` y escenas tras
  ciclos repetidos (prueba de 10 ciclos en `InteriorScene.test.ts` y
  `sceneAssets.test.ts`). El atlas interior ya se libera al salir; el barrio no
  se destruye.
- Escenas con muchos objetos y NPC: `stressPlanning.test.ts` cubre de forma
  determinista 1800 decoraciones, 600 edificios y 600 celdas; los NPC reales se
  miden en dispositivo con `actors` y la lista del servidor.
- Registrar los resultados en un documento nuevo con dispositivo, navegador y
  huella del build; no mezclarlos con pruebas de escritorio.

## 2. Biblioteca gráfica

Recursos del proyecto sin consumidor real en las escenas jugables actuales:

- **Edificios `buildings-community-v002`** (23 frames): sin uso en las escenas
  actuales `cafeteria`, `hospital`, `postal` y el frame literal `casa` (las
  casas eligen una de las 8 fachadas `vivienda-*`). Cualquier uso nuevo exige
  una escena o un arquetipo autorizado; no inventar fachadas provinciales.
- **Efectos `effects-ambient-v001`** (16 frames): sin consumidor `rain-a`,
  `rain-b`, `puddle`, `smoke-a`, `smoke-b`, `selection-ring`, `reward-a`,
  `reward-b` y `leaf-pile`. Usar un frame exige una mecánica o un estado real
  ya existente en los contratos; nada de clima o recompensas simulados.
- **Iconos `ui-icons-v001`** (32 frames): en Phaser solo se usa `door`; la UI
  React usa `packages/design-system`. Un icono nuevo en el mundo debe
  corresponder a un objeto o marcador con contrato real.
- **Vehículos `vehicles-cuban-v001`** (32 celdas: 8 modelos × 4 columnas de
  orientación declarada `south`, `east`, `north`, `west`; celda 32×32, ancla
  (16, 28); los consumidores registran cada celda como frame `fila:columna`):
  el contenido jugable actual (4 escenas) consume 8 celdas:
  - `barrio-primer-encuentro` (6 coches): `almendron` este `0:1`, `car-modern`
    oeste `1:3`, `van` este `6:1`, `motorcycle` oeste `2:3`, `bicycle` este
    `3:1` y `tricycle` norte `4:2`.
  - `costa-sintetica`: `service-vehicle` oeste `7:3` (la calle vertical está en
    x=260 y el coche en x=120, así que `vehicleOrientationForPoint` devuelve la
    orientación por defecto horizontal).
  - `zona-comercial-sintetica`: `tricycle` este `4:1`.
  Quedan 24 celdas sin consumidor: las 4 de `guagua` (`5:0`..`5:3`), 3 de
  `service-vehicle` (`7:0`..`7:2`), 2 de `tricycle` (`4:0`, `4:3`) y 3 de cada
  uno de `almendron`, `car-modern`, `motorcycle`, `bicycle` y `van`.
  El arte real solo distingue dos dibujos por modelo: las columnas 0 y 2
  (`south`/`north`) son idénticas píxel a píxel (vista vertical) y las columnas
  1 y 3 (`east`/`west`) también (vista horizontal); no hay espejado ni
  frente/trasera distintos. La dirección declarada y la columna se eligen por
  paridad del color y la calle, pero el dibujo no cambia entre las dos columnas
  del mismo eje. No son vehículos jugables: son decoración estática sin
  conducción ni colisión. Un uso nuevo exige mecánica y consumidor reales.
  `assetConsumers.test.ts` recalcula las celdas consumidas y la simetría del
  arte desde los datos y el PNG reales.
- **Props, interiores, terreno y ciudadanos**: los frames declarados en su
  consumidor tienen uso en el piloto según el manifiesto; mantener sus
  fallbacks geométricos.
- Cada consumidor nuevo se documenta en `docs/art/ASSET_INTEGRATION_STATUS.md`
  y en el manifiesto, con prueba que compruebe que el frame pedido existe en
  la textura registrada. Todos los recursos siguen en `draft`,
  `owner-review-required`, `distributionReady=false` hasta aprobación expresa.

## 3. Sistema de interiores: evaluación de ampliación

Separación que se mantiene: la posición exterior es autoritativa del servidor;
la posición interior es local de representación y no se persiste ni se
sincroniza entre jugadores. No existe multijugador de interiores.

- **Plantillas reutilizables:** el modelo actual (`INTERIOR_TEMPLATES`,
  `FURNITURE_SPECS`, `buildInteriorLayout`) ya describe dimensiones en celdas,
  suelo, muebles con huella/colisión e interactuables por contrato. Ampliar
  exige: validar cada plantilla contra el atlas, comprobar entrada/salida y
  alcanzabilidad con `findInteriorPath`, y añadir pruebas de colisión.
- **Distribución modular de mobiliario:** evaluar un catálogo de piezas por
  zona (mostrador, estantería, consulta, aula, dormitorio) con posiciones
  declarativas por plantilla; la huella y la colisión siguen saliendo de
  `FURNITURE_SPECS`. Evitar duplicar plantillas completas por cada variante.
- **Edificios con diferentes dimensiones:** el tamaño ya es
  `columns × rows` en celdas de 32 px; un edificio grande debe seguir cabiendo
  en la cámara con `INTERIOR_ZOOM` y bordes definidos, y la puerta se deriva
  del edificio real. Medir memoria antes de añadir plantillas grandes.
- **Carga eficiente:** mantener precarga perezosa por grupo y liberación al
  salir; si se añaden atlas por categoría, liberar solo el grupo usado y
  conservar el terreno. No compartir posiciones interiores con el servidor.

## 4. UX-001 (#138)

La PR #138 sigue siendo independiente y no está incluida en la #141. La
compatibilidad actual ya está comprobada: mundo como superficie principal, HUD
de interior compacto, centro de aplicaciones independiente que no destruye el
mundo ni el interior, y suspensión de la entrada del interior cuando Mundo no
está activo. La continuación de UX-001 va en su propia rama y no debe mezclar
sus cambios con esta PR.
