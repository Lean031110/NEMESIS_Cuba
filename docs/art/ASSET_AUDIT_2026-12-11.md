# Auditoría integral de assets — PR #2

- **Fecha:** 2026-12-11 (America/Havana)
- **Rama de auditoría:** `audit/assets-review-2026-12-11`
- **Base histórica de la auditoría:** `main` en `d93bb5a0e27cca015977f7b5478de839dc830225` (ejecución original)
- **Main actual tras la integración de la PR #43:** `ffb133182dff1106b03e816789fd5e1c05a79174`
- **HEAD de esta rama:** el commit que contiene este informe; el SHA final se registra en la descripción de la PR #59 y en `git rev-parse HEAD`.
- **PR auditada:** [#2](https://github.com/Lean031110/NEMESIS_Cuba/pull/2), Draft, `art/visual-foundation-pack-2026-12-04` en `dd7a20eecf0f1a7c3f4e100f7b2f18c7df2e2785`, base `feature/phase-a-foundation` en `3d48639fe8e629ed34a9fbd763df4d9cb8d6bacb`
- **Catálogo auditado:** `assets/catalog/ASSET_CATALOG.json`, versión `2026-12-05.7`, `contenido_sha256` `7e9369fcc9da7bc2e47c65675a4fc6ea8faab09198354019e6d30a2a12afe26e`
- **Manifiesto reproducible:** `docs/art/asset-audit-2026-12-11.manifest.json` (SHA-256 `2c6c52e6cf53832365287c79d5b54c37b3ea813f7028f36cda5cbaa5ecf510cd`)
- **Resumen tabular:** `docs/art/asset-audit-2026-12-11.csv` (SHA-256 `b5cc34eed499158820aefc0991b7142587b26c7037c43a17a281ee401e1f4b26`)
- **Stub de registro:** `docs/art/asset-registry-stub-2026-12-11.json` (SHA-256 `bf66243ff0a7fcb307e40de465cc42ea77e8466bd1af84a943062c81975efb31`)
- **Herramientas:** `tools/asset-audit/`

> **Nota de actualización (2026-12-11).** La auditoría original se ejecutó sobre `main@d93bb5a`. La rama se rebasó después sobre `main@ffb13318`, que ya integra la PR #43. Se conserva `d93bb5a` como base histórica de la evidencia y se añade el Anexo D con la situación posterior a #43. La única corrección de datos respecto a la primera entrega es la clasificación de procedencia: 571 recursos quedan como procedencia declarada, no verificada, porque la PR #2 no incluye el generador que la demuestre.

La PR #2 no se ha modificado. La rama de arte se usó solo como fuente de lectura. No se tocaron `main`, las PR #37/#40/#41/#42/#43/#44, el runtime, `services/api`, `services/worker`, migraciones, `package.json`, `package-lock.json` ni workflows.

---

## 1. Resumen ejecutivo

El paquete de la PR #2 es **técnicamente sólido y visualmente desigual**. Los 844 recursos registrados existen, se abren y tienen hashes reproducibles. La integridad del catálogo coincide. No hay referencias rotas, imágenes corruptas, píxeles magenta, archivos mayores de 400 KB ni duplicados no justificados.

La calidad para producto no es uniforme:

- **383 recursos (45,4 %)** son aptos para integración interna en la primera versión: todo el sistema de iconos, el kit 9-slice, los props urbanos, los emotes, el viento y la marca/portal.
- **190 recursos (22,5 %)** son válidos pero necesitan corrección: suelos, autotiles, interiores, fachadas, capas del jugador, clima, teléfono y marketing.
- **186 recursos (22,0 %)** quedan pendientes de revisión humana o de promoción: las muestras maestras y las hojas de QA. Varias muestras son **mejores que los assets de producción** y deben evaluarse como candidatas.
- **18 recursos (2,1 %)** deben recrearse: los 5 NPC de producción y sus 5 atlas (siluetas idénticas), los 7 vehículos de producción y una hoja de muestra completamente transparente.
- **67 recursos (7,9 %)** se rechazan para producto y se conservan como archivo: los 3 conceptos de identidad descartados, 4 iconos de la moneda NEM no aprobada, el logotipo legado y una hoja de revisión obsoleta.

Hallazgos críticos:

1. **Los 5 NPC de producción son variantes de paleta, no personajes distintos.** Las cinco hojas comparten exactamente la misma máscara alfa (`8a05e347…`); sus notas de catálogo incluso dicen «base NPC variante de paleta». Las 4 muestras de NPC sí tienen siluetas distintas (`58c796f6…`, `c90736cc…`, `bee6042f…`, `a1e9134a…`).
2. **El primer barrio jugable no tiene arte de edificios.** El paquete aporta iconos y un kit genérico de fachadas, pero no prefabs de bodega, consultorio, escuela, parque, mercado, casa ni delegación. Tampoco cubre las 5 categorías de vivienda VIS-001.
3. **El jugador necesita correcciones.** `player-trabajar` es idéntico a `player-interactuar`; `player-sentado-lateral` reutiliza un frame de `player-idle-left`; el ciclo lateral solo tiene 2 poses únicas de 4.
4. **Los ICO declaran más resoluciones de las que contienen.** Ambos favicon ICO son una sola imagen de 16×16, aunque el catálogo declara `16-256 multires` y `16/32/48`.
5. **La licencia de distribución sigue pendiente.** Los 844 recursos son originales del proyecto y propietarios, pero ningún asset está autorizado para publicación externa hasta resolver el gate F0-003.
6. **Hoy no hay integración real.** `main` dibuja el barrio con Phaser Graphics y no referencia ningún archivo del paquete. Las 20 entradas del registro de PR #43 siguen siendo `code-drawn-placeholder` con `file: null`.

Conclusión operativa: se puede empezar la integración interna con los 383 aprobados y un adaptador de registro, pero **no se debe presentar el paquete como arte final del barrio** hasta recrear NPC/vehículos, resolver fachadas y prefabs, corregir jugador e ICO, y cerrar la licencia.

---

## 2. Alcance y método

### 2.1 Qué se auditó

- Los **844 recursos registrados** en el catálogo de la PR #2.
- Los **855 archivos** del árbol `assets/` + `brand/`: 844 registrados + 11 no registrados y exentos por política (4 documentos, el propio catálogo y 6 hojas/SVG de revisión).
- El árbol materializado de la PR #2 contiene **896 archivos**: 855 de `assets/` + `brand/` y 41 no gráficos (`tools/art`, `docs/art`, avisos y licencia). Los 41 no se auditaron como assets, pero se usaron como evidencia de procedencia y de pipeline.
- Revisión visual por categoría mediante **44 hojas de categoría, 38 hojas de frames GIF y 5 hojas de resoluciones ICO** (87 hojas temporales, más el manifiesto de cobertura). Se rasterizaron los **24 SVG** y se decodificaron los **114 frames** de los 38 GIF. No se versionan.

### 2.2 Cómo se auditó

La herramienta `tools/asset-audit/audit_assets.py` abre cada archivo, mide formato, dimensiones, tamaño, alfa y SHA-256, y aplica comprobaciones específicas:

- existencia, legibilidad y formato real frente al declarado;
- dimensiones reales frente a las declaradas y convenciones por categoría;
- duplicados exactos por SHA-256 y alias declarados;
- transparencia total o casi total, y píxeles magenta;
- atlas: imagen, `meta.size`, frames dentro del lienzo, frames vacíos, frames de tamaño variable y animaciones declaradas;
- ciclos de caminata con menos frames únicos de los esperados;
- acciones duplicadas y reutilización de frames entre acciones del jugador;
- hash de la máscara alfa de los NPC para detectar recolores;
- resoluciones reales de los ICO frente a las declaradas, con extracción y decodificación de cada tamaño embedded;
- decodificación de todos los frames GIF, no solo el primero;
- rasterización temporal de los SVG para la revisión visual;
- archivos en disco no registrados;
- integridad canónica del catálogo (`contenido_sha256`, ids y rutas únicos, total);
- clasificación explícita de procedencia para las 44 categorías, sin valor por defecto.

La validación posterior (`validate_manifest.py`) vuelve a comprobar que cada entrada del manifiesto corresponde al mismo ID, ruta, categoría, formato, dimensiones y procedencia del registro original; que ids y rutas son únicos; que el SHA-256, el tamaño y las dimensiones se reproducen; que los totales cuadran; que la lista de archivos no registrados y exentos se recalcula desde el árbol; y que ningún `APPROVED` tiene procedencia desconocida. Las 7 pruebas negativas/de detección demuestran que rechaza IDs cambiados, rutas cruzadas, duplicados, categorías sin clasificar, archivos inesperados, categorías modificadas e ICO incompletos; las 4 pruebas restantes son controles positivos (manifiesto válido, parseo de tamaños ICO, decodificación de GIF y aceptación de ICO completo).

### 2.3 Diferencia con la auditoría interna de la PR #2

La PR #2 ya incluye `tools/art/audit_visual.py` y `docs/art/QA_VISUAL_AUDIT_DATA.json`. Esa auditoría valida existencia, formato, dimensiones, tamaño, alfa, magenta, duplicados y atlas de forma general. **No comprueba** siluetas de NPC, acciones duplicadas, multiresolución de ICO, frames variables de vehículos ni atlas de capas sin animaciones. Por eso su resultado `PASS` no contradice los hallazgos de este informe: mide otra cosa.

---

## 3. Inventario y clasificación

### 3.1 Totales

| Métrica | Valor |
|---|---:|
| Recursos registrados y revisados | 844 |
| Archivos del árbol de assets inspeccionados | 855 |
| Archivos no registrados | 11 (todos exentos) |
| Archivos no registrados inesperados | 0 |
| Tamaño total | 3.391.924 bytes (~3,4 MB) |
| Archivo mayor | 324.861 bytes (< 400 KB) |
| Recursos con archivo existente | 844 / 844 |
| Recursos ilegibles o corruptos | 0 |
| Referencias rotas | 0 |
| Diferencias de formato | 0 |
| Diferencias de dimensiones declaradas | 0 |
| Píxeles magenta | 0 |
| Archivos > 400 KB | 0 |
| Duplicados exactos | 1 (alias declarado) |
| Catálogo `contenido_sha256` | Coincide |
| SVG válidos y rasterizados | 24 / 24 |
| GIF válidos | 38 / 38 |
| Frames GIF decodificados | 114 / 114 |
| ICO revisados | 5; los 5 tamaños embedded se extraen y decodifican |
| ICO con resoluciones declaradas incompletas | 2 |
| Categorías con procedencia explícita | 44 / 44 |

### 3.2 Clasificación global

| Estado | Recursos | % |
|---|---:|---:|
| `APPROVED` | 383 | 45,4 % |
| `CORREGIR` | 190 | 22,5 % |
| `PENDIENTE` | 186 | 22,0 % |
| `RECHAZADO` | 67 | 7,9 % |
| `RECREAR` | 18 | 2,1 % |
| **Total** | **844** | **100 %** |

`APPROVED` significa **apto para integración interna según esta auditoría**. La aprobación final del titular sigue siendo obligatoria para los 844. Ningún recurso es `distribution_ready`: todos tienen `license_status = proprietary_project_distribution_license_pending` y `publication_blocker = license_distribution_pending_F0-003`.

### 3.3 Resultados por categoría

| Categoría | Total | APP | COR | REC | RCH | PEN |
|---|---:|---:|---:|---:|---:|---:|
| `brand/emblem` | 25 | 24 | 1 | 0 | 0 | 0 |
| `brand/emblem-master` | 2 | 2 | 0 | 0 | 0 | 0 |
| `brand/logo` | 28 | 26 | 1 | 0 | 0 | 1 |
| `brand/logo-legacy` | 1 | 0 | 0 | 0 | 1 | 0 |
| `brand/logo-master` | 11 | 11 | 0 | 0 | 0 | 0 |
| `brand/material` | 11 | 0 | 10 | 0 | 0 | 1 |
| `brand/paleta` | 1 | 1 | 0 | 0 | 0 | 0 |
| `clima/ciclo-horario` | 11 | 0 | 11 | 0 | 0 | 0 |
| `clima/guia` | 1 | 1 | 0 | 0 | 0 | 0 |
| `clima/lluvia` | 11 | 0 | 11 | 0 | 0 | 0 |
| `clima/niebla` | 4 | 0 | 4 | 0 | 0 | 0 |
| `clima/preview` | 2 | 0 | 0 | 0 | 0 | 2 |
| `clima/viento` | 2 | 2 | 0 | 0 | 0 | 0 |
| `metadata/atlas` | 2 | 0 | 0 | 2 | 0 | 0 |
| `samples/arquitectura` | 45 | 0 | 0 | 0 | 0 | 45 |
| `samples/clima` | 7 | 0 | 0 | 0 | 0 | 7 |
| `samples/escenas` | 11 | 0 | 0 | 0 | 0 | 11 |
| `samples/hojas-contacto` | 1 | 0 | 0 | 0 | 0 | 1 |
| `samples/identidad` | 61 | 0 | 0 | 0 | 61 | 0 |
| `samples/personajes` | 59 | 0 | 0 | 1 | 0 | 58 |
| `samples/ui` | 2 | 0 | 0 | 0 | 0 | 2 |
| `samples/vehiculos` | 29 | 0 | 0 | 0 | 0 | 29 |
| `sprites/emotes` | 4 | 4 | 0 | 0 | 0 | 0 |
| `sprites/npc` | 8 | 0 | 0 | 8 | 0 | 0 |
| `sprites/player` | 6 | 0 | 6 | 0 | 0 | 0 |
| `sprites/player-layers` | 34 | 0 | 34 | 0 | 0 | 0 |
| `sprites/preview` | 4 | 0 | 0 | 0 | 0 | 4 |
| `sprites/vehiculos` | 7 | 0 | 0 | 7 | 0 | 0 |
| `tilesets/autotiles` | 48 | 0 | 48 | 0 | 0 | 0 |
| `tilesets/fachadas` | 27 | 0 | 27 | 0 | 0 | 0 |
| `tilesets/interiores` | 20 | 0 | 20 | 0 | 0 | 0 |
| `tilesets/preview` | 8 | 0 | 0 | 0 | 0 | 8 |
| `tilesets/props` | 6 | 6 | 0 | 0 | 0 | 0 |
| `tilesets/terrain` | 12 | 0 | 12 | 0 | 0 | 0 |
| `ui/component` | 41 | 41 | 0 | 0 | 0 | 0 |
| `ui/component-meta` | 1 | 1 | 0 | 0 | 0 | 0 |
| `ui/icon-app` | 120 | 120 | 0 | 0 | 0 | 0 |
| `ui/icon-edificio` | 48 | 48 | 0 | 0 | 0 | 0 |
| `ui/icon-estado` | 44 | 44 | 0 | 0 | 0 | 0 |
| `ui/icon-hud` | 52 | 48 | 0 | 0 | 4 | 0 |
| `ui/icon-master` | 4 | 4 | 0 | 0 | 0 | 0 |
| `ui/mockup` | 12 | 0 | 0 | 0 | 0 | 12 |
| `ui/phone` | 5 | 0 | 5 | 0 | 0 | 0 |
| `ui/preview` | 6 | 0 | 0 | 0 | 1 | 5 |
| **Total** | **844** | **383** | **190** | **18** | **67** | **186** |

---

## 4. Recursos válidos para la primera versión jugable

### 4.1 Aprobados de uso directo (383)

**Interfaz y HUD — 306 recursos (301 visuales + 5 metadatos)**

- `ui/icon-app`: 30 glifos × 4 tamaños (16/32/48/64) = 120.
- `ui/icon-edificio`: 12 glifos × 4 tamaños (12/24/36/48) = 48.
- `ui/icon-hud`: 12 glifos × 4 tamaños = 48 (se excluyen los 4 NEM).
- `ui/icon-estado`: 11 glifos × 4 tamaños = 44.
- `ui/icon-master`: 4 JSON de metadatos maestros de glifos.
- `ui/component`: 41 piezas 9-slice (paneles, botones, campos, badges, barras, separadores, tooltips, modales, listas).
- `ui/component-meta`: 1 JSON de metadatos.

**Mundo y personajes — 12 recursos (9 visuales + 3 metadatos)**

- `tilesets/props`: palma, farola, banco, papelera, arbusto y parada de guagua = 6.
- `sprites/emotes`: 2 hojas + 2 atlas JSON.
- `clima/viento`: 1 hoja + 1 atlas JSON.

**Marca y portal — 64 recursos (63 visuales + 1 metadato)**

- `brand/emblem`: 24 PNG/ICO derivados del emblema elegido (se excluye el ICO defectuoso).
- `brand/emblem-master`: 2 SVG maestros.
- `brand/logo`: 26 exportaciones del sistema actual (se excluye el ICO defectuoso y la hoja de contacto).
- `brand/logo-master`: 11 SVG maestros.
- `brand/paleta`: 1 JSON de tokens.

**Metadatos de integración — 10 recursos (9 ya contados en los bloques anteriores + 1 de clima)**

- 5 de UI (4 `ui/icon-master` + 1 `ui/component-meta`), 3 de mundo (2 atlas de emotes + 1 atlas de viento), 1 de marca (`brand/paleta`) y 1 de clima (`clima/guia`).
- De los 383 `APPROVED`, **373 son imágenes** y **10 son metadatos**. El stub exporta **372 imágenes** porque excluye el alias duplicado `favicon.svg`.

**Total: 383.**

### 4.2 Qué se puede integrar ya, con adaptador

- **Teléfono y HUD:** los sets de iconos y el kit 9-slice son la parte más madura. Se pueden mapear a las apps y estados del juego sin retocar arte.
- **Decoración del barrio:** palma, farola, banco, papelera, arbusto y parada son directamente colocables en escena.
- **Emotes y viento:** hojas pequenas, transparentes y legibles.
- **Marca/PWA/portal:** el emblema y el sistema de logotipo están listos para portal y favicon, salvo el ICO.
- **No se incluyen aquí** suelos, autotiles, fachadas, interiores, jugador, NPC, vehículos ni clima: están en `CORREGIR`, `RECREAR` o `PENDIENTE`.

---

## 5. Recursos que necesitan corrección (190)

| Grupo | Recursos | Problema | Corrección necesaria |
|---|---:|---|---|
| `tilesets/autotiles` | 48 | Mascaras 16-blob funcionales, bordes duros y dithering irregular. | Suavizar uniones, revisar las 48 combinaciones en escena y documentar el orden de capas. |
| `sprites/player-layers` | 34 | Frames correctos, pero 6 atlas (`sombrero`, `baston`, `calzado-negro`, `calzado-blanco`, `gorra`, `mochila`) no declaran animaciones. | Añadir animaciones por dirección/pose o un adaptador que las derive del atlas base. |
| `tilesets/fachadas` | 27 | Kit plano, sin profundidad 3/4; el test de calle muestra piezas flotantes y balcones desalineados. Faltan arquetipos de los 7 lugares. | Reglas de ensamblaje, sombra/oclusión, cornisa y balcón coherentes; crear prefabs por arquetipo. |
| `tilesets/interiores` | 20 | Mobiliario básico y reconocible; sin colisiones ni capas declaradas. | Acabado, sombras, capas y colisiones; validar escala 16×32 del jugador. |
| `tilesets/terrain` | 12 | Suelos planos y repetitivos; `asfalto` y `acera` casi sin textura. | Textura, variantes y transiciones; validar repetición 3×3 (sin costuras). |
| `brand/material` | 10 | Marketing provisional; `fondo-portal` es 100 % semitransparente. | Arte final de portada/banner y decidir si el fondo es overlay o imagen base. |
| `clima/ciclo-horario` | 11 | Overlays de tinte plano; falta prueba de contraste con la escena. | Ajustar curvas, dithering y legibilidad de ventanas encendidas. |
| `clima/lluvia` | 11 | Lluvia ligera con 679 px visibles (0,074 %); lluvia fuerte con 2.352 px (0,255 %). | Subir densidad de lluvia ligera y validar salpicaduras/charcos en movimiento. |
| `sprites/player` | 6 | `trabajar` = `interactuar`; `sentado-lateral` reutiliza un frame de `idle-left`; caminar lateral con 2 poses únicas de 4. | Separar acciones, añadir frames laterales y actualizar atlas. |
| `ui/phone` | 5 | Cascaron plano y barras muy simples; `phone-shell` es un rectángulo redondeado. | Acabado de marco, cámara, status bar y navegación. |
| `clima/niebla` | 4 | Alfa bajo; puede desaparecer en pantallas pequenas. | Subir densidad/contraste y probar en 360×640. |
| `brand/emblem` | 1 | ICO de una sola resolución 16×16. | Generar ICO multiresolución real. |
| `brand/logo` | 1 | ICO de una sola resolución 16×16. | Generar ICO multiresolución real. |

Incidencia transversal: 216 recursos no declaran `dimensions` en el catálogo (61 identidad, 59 personajes, 45 arquitectura, 29 vehículos, 11 escenas, 7 clima, 2 UI, 1 legado, 1 hoja). No impide usar el archivo, pero rompe la trazabilidad y la validación automática. Debe corregirse el catálogo, no los assets.

---

## 6. Recursos que deben recrearse (18)

### 6.1 NPC de producción (10)

- `assets/sprites/npc-vendedor/npc-vendedor-sheet.png` y su atlas.
- `assets/sprites/npc-estudiante/npc-estudiante-sheet.png` y su atlas.
- `assets/sprites/npc-trabajador/npc-trabajador-sheet.png` y su atlas.
- `assets/sprites/npc-medico/npc-medico-sheet.png` y su atlas.
- `assets/sprites/npc-chofer/npc-chofer-sheet.png` y su atlas.

**Evidencia:** las 5 hojas comparten la misma máscara alfa `8a05e3472ac8e927…`; los archivos pesan 1.365–1.415 bytes. Son variantes de paleta sobre la misma silueta. La propia nota de `npc-chofer-sheet.png` dice «base NPC variante de paleta». El manual `nmart_humanoid.py` exige que los NPC se diferencien por silueta, ropa, pelo, proporciones y accesorios, no solo por color. Las 4 muestras de NPC sí cumplen: `npc-vendedor-muestra` `58c796f6…`, `npc-estudiante-muestra` `c90736cc…`, `npc-medico-muestra` `bee6042f…`, `npc-chofer-muestra` `a1e9134a…`.

**Decisión:** recrear los 5 NPC con siluetas propias usando `nmart_humanoid` y las muestras como referencia. Los atlas actuales quedan acoplados a los sprites recoloreados y no deben promoverse.

### 6.2 Vehículos de producción (7)

- `veh-guagua-48x24.png`, `veh-almendron-24x12.png`, `veh-moto-24x12.png`, `veh-bici-24x12.png`, `veh-triciclo-24x16.png`, `vehiculos-sheet.png`, `vehiculos-atlas.json`.

**Evidencia:** son sprites de perfil, muy pequenos y simples (guagua = caja con ventanas; almendrón = silueta mínima). No siguen la cámara 3/4 de la dirección de arte. Las muestras `almendron-3q` y `lada-3q` están modeladas en 3/4 y son visualmente superiores. El atlas usa frames de tamaños variables, lo cual es válido en Phaser, pero no compensa la falta de calidad.

**Decisión:** recrear los vehículos de producción a partir del lenguaje de las muestras 3/4, o promover las muestras tras revisión.

### 6.3 Hoja de muestra transparente (1)

- `assets/samples/personajes/player-muestra-calzado-negro-sheet.png` es 100 % transparente (0 px visibles). Es un fallo de generación de la muestra, no del asset de producción. Recrear la hoja o corregir el generador.

---

## 7. Recursos rechazados para producto (67)

| Grupo | Recursos | Motivo |
|---|---:|---|
| `samples/identidad` | 61 | Tres conceptos descartados (Ventanita, Tocororo, Malecón) frente al emblema seleccionado. Se conservan como archivo histórico. |
| `ui/icon-hud` NEM | 4 | Glifos de la moneda NEM, no aprobada como activo de producto. No usar hasta decisión del titular. |
| `brand/logo-legacy` | 1 | Logotipo legado sustituido por el sistema actual. Solo comparación. |
| `ui/preview` hoja maestra | 1 | `hoja-maestra-revision.png` es histórica y obsoleta (629 recursos, lotes 1-7). El punto de entrada vigente es `hoja-maestra-muestras.png`. |

Ninguno se elimina. La decisión es «no usar en producto», no «borrar».

---

## 8. Recursos pendientes (186)

| Grupo | Recursos | Estado |
|---|---:|---|
| `samples/arquitectura` | 45 | Mejor kit de fachadas del paquete; pendiente de revisión humana y cierre. |
| `samples/personajes` | 58 | Jugador y 4 NPC con siluetas distintas y ciclos de 4 frames; pendiente de promoción. |
| `samples/vehiculos` | 29 | Vehículos 3/4 superiores a producción; pendiente de promoción. |
| `samples/escenas` | 11 | Escenas de validación; referencia visual, no runtime. |
| `samples/clima` | 7 | Pruebas de reconstrucción climática. |
| `samples/ui` | 2 | Mockups de referencia. |
| `samples/hojas-contacto` | 1 | Hoja maestra de muestras. |
| `clima/preview` | 2 | Hojas de QA. |
| `sprites/preview` | 4 | Hojas de QA. |
| `tilesets/preview` | 8 | Hojas de QA. |
| `ui/mockup` | 12 | Mockups de diseno; no runtime. |
| `ui/preview` | 5 | Hojas de QA. |
| `brand/logo` hoja de sistema | 1 | Hoja de contacto; referencia. |
| `brand/material` hoja | 1 | Hoja de contacto; referencia. |

**Recomendación:** priorizar la revisión de `samples/arquitectura`, `samples/personajes` y `samples/vehiculos`. Son la evidencia de que el pipeline puede producir el estándar correcto y cubren carencias de producción.

---

## 9. Duplicados, referencias y archivos no registrados

- **Duplicado exacto:** `brand/logos/favicon.svg` == `brand/logos/nemesis-cuba-emblem-selected.svg` (`b2b29deb2f294b31…`). Es un alias intencional declarado en `tools/art/audit_exceptions.json`; se conserva. No es un recurso distinto.
- **Duplicados no justificados:** 0.
- **Referencias rotas:** 0. Los 844 registros apuntan a archivos existentes.
- **Archivos no registrados:** 11, todos exentos:
  - `assets/catalog/ASSET_CATALOG.json`
  - `assets/README.md`, `assets/samples/README.md`
  - `brand/BRAND.md`, `brand/IDENTITY_MANUAL.md`
  - 6 hojas/SVG de `assets/previews/` (incluye las 3 variantes de camino y la hoja comparativa)
- **Archivos no registrados inesperados:** 0.
- **Variantes innecesarias:** no se detectaron variantes de tamaño injustificadas. Los sets de iconos (4 tamaños), logotipo (múltiples tamaños), vehículos (x2/x4/x6) y materiales v1/v2 responden a usos reales. Las únicas variantes sobrantes son los 3 conceptos de identidad, ya rechazados.

---

## 10. Licencias y procedencia

### 10.1 Situación

- **844 / 844** declaran `licencia: propietario (proyecto)` y procedencia original.
- **0** recursos declaran terceros; no se encontró evidencia de assets de terceros.
- **0** recursos con procedencia desconocida.
- **0** recursos con licencia de tercero pendiente de verificar.
- **18** recursos requieren recreación por calidad, no por licencia.
- **62** recursos son archivo histórico (legado + conceptos), no producto.

Clases de procedencia en el manifiesto:

| Clase | Recursos |
|---|---:|
| `original_verified_owner_selected` (emblema elegido por el titular + exportaciones) | 27 |
| `original_verified_project_pipeline` (generador reproducible en `tools/art/`) | 184 |
| `original_declared_project_pipeline` (solo declarada en el catálogo; sin generador en la PR #2) | 571 |
| `original_legacy_archive` (legado/conceptos conservados) | 62 |

La clasificación es explícita para las **44 categorías**. `audit_assets.py` y `validate_manifest.py` fallan si aparece una categoría sin clase; no existe el valor por defecto `original_declared_project_pipeline` que tenía la primera versión. Los **571** recursos declarados no se presentan como verificados.

### 10.2 Evidencia revisada

- `LICENSE`: propietario, todos los derechos reservados; la licencia de distribución sigue pendiente (gate F0-003).
- `NOTICE.md` y `THIRD_PARTY_NOTICES.md`: declaran que no se incorporan assets de terceros.
- `tools/art/`: generadores reproducibles para el emblema elegido, el clima de producción y las muestras (`gen_emblema_exports.py`, `gen_muestra_*.py`, `hojas_contacto.py`). Las categorías de producción de UI, sprites, tilesets, marca/logotipo, paleta, material, `metadata/atlas` y `clima/guia` **no tienen generador en la PR #2**; quedan como procedencia declarada.
- Metadatos de imagen: no hay rastros de Midjourney, Stable Diffusion, Adobe, Canva ni similares; no hay fuentes ni binarios de terceros.
- `tools/art/audit_exceptions.json`: justifica el único alias.

### 10.3 Discrepancia entre el registro de `main` y `LICENSE`

El registro existente de `main` (`tools/world-content/content/assets/registry.json`) usa `LicenseRef-Nemesis-Proprietary` con `commercialUse: true` y `modification: true`. El texto canónico de `LICENSE` **no concede** una licencia general de uso, copia, modificación o distribución; solo autoriza lo imprescindible para desarrollo, pruebas y auditoría por el titular y sus agentes.

Para no ampliar derechos por accidente, el stub usa `commercialUse: false`, `modification: false`, `redistribution: false`, `attribution: false`, `distribution_ready: false` y `publication_blocker: license_distribution_pending_F0-003`. La discrepancia queda registrada en `licenseDecision` dentro del stub. No se modifica `LICENSE` ni el registro de `main`; la decisión legal sigue pendiente del titular (F0-003).

### 10.4 Conclusión de licencia

No hay un problema de autoría detectado, pero **sí hay un gate de distribución abierto**. Ningún recurso debe publicarse fuera del repositorio, venderse ni distribuirse hasta que el titular resuelva la licencia. `APPROVED` en este informe significa «apto para integración interna», nunca «listo para distribución pública».

---

## 11. Compatibilidad con el pipeline del juego

### 11.1 Estado actual

| Punto | Observación |
|---|---|
| `main` actual (`ffb13318`, con #43) | `NeighborhoodScene` delega en `drawTerritoryScene`; el terreno, las carreteras, los parques y los edificios siguen dibujándose con Phaser Graphics. No referencia PNG/JSON del paquete. |
| Base histórica (`d93bb5a`) | La ejecución original de esta auditoría se hizo aquí; se conserva como evidencia y no se reescribe. |
| PR #37 | Contrato `docs/world-content/CONTRACTS.md` 2.0.0. El demo usa referencias sintéticas; declara que ningún binario viene de la PR #2. |
| PR #43 | Integrada en `main@ffb13318`. `tools/world-content/content/assets/registry.json` (`nemesis.asset-registry/1`): 20 entradas, todas `code-drawn-placeholder`, `file: null`, `sha256: null`, `status: draft`. |
| PR #2 | Catálogo propio v2 (`ASSET_CATALOG.json`), no el formato de registro de PR #43. |

**Conclusión:** hoy hay **0 / 844** recursos consumidos por el runtime. La integración exige un adaptador de catálogo a registro. La integración de #43 no cambia esa conclusión: el territorio sigue dibujándose por código y el registro sigue en placeholders.

### 11.2 Contrato de adaptación propuesto

`tools/asset-audit/pipeline_compat.json` contiene el mapeo completo. `tools/asset-audit/export_registry_stub.py` genera un stub con el contrato real de `main`: `format: nemesis.asset-registry/1`, `version: 1.0.0` y `assets`. El resultado son **372 assets** (369 `image` + 3 `sprite-sheet`) y **10 metadatos** fuera de `assets`; todas las entradas salen con `status: review`. El stub está en `docs/art/asset-registry-stub-2026-12-11.json` y no se aplica a la PR #43.

Antes/después del contrato:

| Aspecto | Primera versión | Versión corregida |
|---|---|---|
| Campo raíz | `entries` | `assets` |
| Cabecera | `schema` sin `version` | `format` + `version` |
| Tipos | 14 kinds personalizados (`brand-emblem`, `icon`, `weather-overlay`, `ui-component`, etc.) | Solo `image` y `sprite-sheet` |
| IDs | IDs originales en mayúsculas, p. ej. `BRD-EMBLEM-016` | Kebab-case determinista, p. ej. `brd-emblem-016`; colisiones detectadas |
| Metadatos | Mezclados con imágenes o con kinds inventados | `metadata[]` separado, con `relatedAssetId` para atlas |
| Validación | `INVALID_REGISTRY` / tipos e IDs inválidos | 0 hallazgos de severidad error con `validateAssetRegistry()` real |

Conteo exacto de incompatibilidades: **antes** 382/382 IDs no kebab-case y 382/382 entradas con un kind no permitido (14 kinds distintos); **después** 0/372 IDs incompatibles y 0/372 entradas con kind incompatible (solo `image` y `sprite-sheet`).

Reglas clave:

- `id` → `assetId`, `path` → `file`, `sha256` → `sha256`; se conserva `catalogId` y `catalogCategory` para trazabilidad.
- `licencia` conservadora: `LicenseRef-Nemesis-Proprietary` con `commercialUse: false`, `modification: false`, `redistribution: false`.
- `status` inicial siempre `review`; **nunca** `approved` automático.
- No se exportan `PENDIENTE`, `RECREAR` ni `RECHAZADO`.
- El alias `favicon.svg` se excluye del stub y se conserva en el manifiesto.
- Los samples y previews no se exportan como assets de runtime.
- Una entrada por archivo físico; los atlas JSON y demás metadatos se registran en `metadata[]`, no como imágenes.

### 11.3 Primer barrio jugable

El primer barrio (`packages/domain/src/neighborhood.ts`) necesita 7 lugares y 6 NPC. Cobertura real:

| Lugar | Iconos PR #2 | Prefab de edificio | Estado |
|---|---|---|---|
| Bodega La Esquina | `icon-bodega`, `edificio-bodega-edificio` | No existe | `CORREGIR` |
| Consultorio 28 | `icon-salud`, `edificio-policlinico` | No existe | `CORREGIR` |
| Escuela República | `icon-educacion`, `edificio-escuela` | No existe | `CORREGIR` |
| Parque Central | `edificio-parque` | No existe; props sí | `CORREGIR` |
| Mercado Agropecuario | `icon-mercado`, `edificio-mercado-edificio` | No existe | `CORREGIR` |
| Casa de Barrio | `icon-vivienda` | No existe; faltan 5 niveles VIS-001 | `CORREGIR` |
| Delegación Municipal | `edificio-oficina` | No existe | `CORREGIR` |

**NPC:**

| Seed | Trabajo | Mejor match PR #2 | Cobertura |
|---|---|---|---|
| Marta | Bodega | `npc-vendedor` | Parcial |
| Ernesto | Escuela | — | Sin coincidencia |
| Yolanda | Consultorio | `npc-medico` | Parcial |
| Nena | Parque | — | Sin coincidencia |
| Pablo | Casa de Barrio | — | Sin coincidencia |
| Lucía | Escuela | `npc-estudiante` | Parcial |

Faltan maestro, vecina y músico. Los 5 NPC de producción son recolores, así que ni siquiera los 3 matches parciales son aceptables como arte final.

### 11.4 Escenas, terreno y carga

- **Suelos y calles:** `tilesets/terrain` y `tilesets/autotiles` cubren adoquín, acera, asfalto, mosaico, césped, patio y agua. Son compatibles con el modelo de escena, pero necesitan acabado.
- **Props:** aprobados; cubren palma, farola, banco, papelera, arbusto y parada. Faltan tendedero, cajas, carretilla y mesa de dominó que usan las escenas de referencia.
- **Clima:** overlays y lluvia compatibles con el perfil de entorno; requieren adaptador y ajuste visual.
- **Vehículos:** no compatibles con la cámara 3/4; recrear.
- **Carga eficiente:** 3,4 MB total, 844 archivos, máximo 325 KB. Es viable cargar por categoría/distrito. Los iconos ya están en hojas maestras; conviene empaquetar por set (apps, HUD, estados, edificios) y cargar bajo demanda. Los atlas de sprites son pequeños y válidos, salvo los problemas indicados.

---

## 12. Riesgos y prioridades

### P0 — bloqueantes de producto

1. **Licencia de distribución pendiente.** Sin ella no hay publicación externa posible.
2. **NPC recoloreados.** El primer barrio necesita personajes distintos; los actuales son el mismo cuerpo con otra paleta.
3. **Sin prefabs de los 7 lugares ni de las 5 categorías VIS-001.** El arte de edificios no existe; el kit de fachadas no sustituye un prefab.
4. **Sin integración real.** 0/844 recursos consumidos; el registro de PR #43 sigue en placeholders.

### P1 — correcciones antes de una vertical slice presentable

5. ICO de favicon con una sola resolución.
6. Acciones duplicadas del jugador y ciclo lateral de 2 poses.
7. Atlas de capas sin animaciones.
8. Fachadas planas y ensamblaje flotante.
9. Vehículos de perfil.
10. Lluvia ligera casi invisible.

### P2 — deuda de catálogo y limpieza

11. 216 recursos sin `dimensions`.
12. 2 atlas de NPC clasificados como `metadata/atlas` en vez de `sprites/npc`.
13. Hoja maestra obsoleta y hoja de contacto de marca aún catalogadas.
14. 11 archivos no registrados (exentos, pero conviene documentar la política en el catálogo).

---

## 13. Recomendaciones de integración

1. **Congelar la PR #2 como fuente de verdad de arte.** No fusionarla todavía; este informe y el manifiesto son la referencia de qué se puede usar.
2. **Empezar por lo aprobado:** iconos, kit 9-slice, props, emotes, viento y marca. Es el 45 % del paquete y no requiere retoques de arte.
3. **Promover las muestras con revisión del titular.** `samples/arquitectura`, `samples/personajes` y `samples/vehiculos` son el mejor material del paquete. Crear una rama de arte nueva para cerrarlas; no mezclarlas con la PR #2.
4. **Recrear NPC con siluetas propias.** Usar `nmart_humanoid` y las 4 muestras como referencia. No reutilizar los atlas actuales.
5. **Corregir el jugador:** separar `trabajar` de `interactuar`, crear `sentado-lateral` propio y completar el ciclo lateral. Añadir animaciones a los 6 atlas de capas.
6. **Corregir los ICO:** generar `16/32/48/256` reales y actualizar `dimensions` en el catálogo. Verificar con `ico.sizes()`.
7. **Construir el adaptador de registro** desde `pipeline_compat.json`: `assetId`, `kind`, `file`, `sha256`, licencia y `status: review`. El stub de 372 assets + 10 metadatos ya está generado y validado con el validador real de `main`; no escribir `approved` automático.
8. **Crear los prefabs de los 7 lugares y los 5 niveles VIS-001** en un lote de arte posterior. El kit de fachadas actual puede servir de base, pero no alcanza.
9. **Integrar en `NeighborhoodScene` detrás de un flag**, sin tocar `App.tsx`/`GameView.tsx` en esta auditoría. Cargar por categoría/distrito y mantener el dibujo por código como fallback.
10. **Mantener las hojas de contacto fuera del repo.** Son temporales; el manifiesto y el CSV son la evidencia versionada.
11. **No publicar nada externamente** hasta cerrar la licencia F0-003.

---

## 14. Pruebas realizadas

| Prueba | Resultado |
|---|---|
| `npm ci` | OK, 401 paquetes |
| `FORMAT_BASE=origin/main npm run format:check` | OK, 2 archivos |
| `npm run design:check` | OK |
| `npm run test:design-system` | 4 / 4 |
| `npm run lint` | OK |
| `npm run typecheck` | OK |
| `npm run build` | OK (aviso de tamaño de chunk, no error) |
| `npm test` | OK, 503 pruebas de workspace |
| `python3 -m py_compile` de las 5 herramientas Python | OK |
| `audit_assets.py` sobre 844 recursos | OK, 844 revisados |
| `validate_manifest.py` | **VALIDATION PASS** |
| Rutas del manifiesto existen | 844 / 844 |
| SHA-256 reproducidos | 844 / 844 |
| Tamaños reproducidos | 844 / 844 |
| Dimensiones reales reproducidas | 844 / 844 |
| Totales por estado, categoría y procedencia | Cuadran con el manifiesto |
| Correspondencia manifiesto ↔ catálogo por ID y ruta | 844 / 844 |
| `contenido_sha256` del catálogo | Coincide |
| Duplicados exactos | 1, allowlisted |
| Archivos no registrados inesperados | 0, recalculados desde el árbol |
| `APPROVED` con procedencia desconocida | 0 |
| Pruebas del validador | 11/11: 7 negativas/de detección (ID alterado, ruta cruzada, ID duplicado, categoría sin procedencia, archivo inesperado, categoría modificada, ICO incompleto) y 4 controles positivos (manifiesto válido, parseo de tamaños ICO, decodificación de GIF, ICO completo) |
| Hojas de contacto | 44 de categoría + 38 de frames GIF + 5 de ICO; 24 SVG rasterizados; 114 frames GIF; 5 ICO |
| Stub de registro | 372 assets + 10 metadatos; `status: review`; `distribution_ready: false` |
| Stub con `validateAssetRegistry()` real de `main` | 0 hallazgos de severidad error |
| `node --test tools/asset-audit/test_registry_stub.mjs` | 4 / 4 |
| Reproducibilidad | Dos ejecuciones producen manifiesto y CSV byte a byte idénticos (`2c6c52e6…`, `b5cc34ee…`). |
| `git diff --check` | Sin errores |

Limitaciones:

- La revisión estética es humana; no sustituye la aprobación del titular.
- No se probó en dispositivo móvil real ni en navegador.
- No hay peritaje forense de autoría por archivo; la procedencia se contrasta con catálogo, generadores, avisos y metadatos.
- La licencia de distribución no se resuelve en esta auditoría.
- Los GIF son previews; no se usan como assets de runtime.

---

## 15. Archivos entregados

```
docs/art/ASSET_AUDIT_2026-12-11.md
docs/art/asset-audit-2026-12-11.manifest.json
docs/art/asset-audit-2026-12-11.csv
docs/art/asset-audit-2026-12-11.summary.json
docs/art/asset-registry-stub-2026-12-11.json
tools/asset-audit/README.md
tools/asset-audit/audit_rules.json
tools/asset-audit/audit_assets.py
tools/asset-audit/contact_sheets.py
tools/asset-audit/validate_manifest.py
tools/asset-audit/pipeline_compat.json
tools/asset-audit/export_registry_stub.py
tools/asset-audit/test_registry_stub.mjs
tools/asset-audit/test_validate_manifest.py
```

No se modificó ningún asset, catálogo, script principal, `package.json`, workflow, servicio ni rama de otro agente.

---

## 16. Enlace a la PR

PR Draft [#59](https://github.com/Lean031110/NEMESIS_Cuba/pull/59), desde `audit/assets-review-2026-12-11` hacia `main`. Incluye este informe, el manifiesto, el CSV, el resumen, el stub de registro y las herramientas. No se fusiona.

---

## Anexo A. Incidencias automáticas detectadas

| Código | Recursos | Lectura |
|---|---:|---|
| `MISSING_DIMENSIONS` | 216 | Metadato ausente; no impide abrir el archivo. |
| `GIF_PREVIEW` | 38 | GIF de previsualización; no runtime. |
| `WALK_CYCLE_INCOMPLETE` | 14 | 10 en NPC, 4 en jugador/cargando; ciclos laterales de 2 poses. |
| `NPC_RECOLOR` | 10 | 5 hojas + 5 atlas con máscara alfa idéntica. |
| `SVG_SCALE_FACTOR` | 10 | `viewBox` 2× u 8× frente a dimensiones lógicas; informativo. |
| `ATLAS_NO_ANIMATIONS` | 6 | Atlas de capas sin animaciones declaradas. |
| `CATEGORY_INCONSISTENT` | 2 | Atlas de médico/chofer en `metadata/atlas`. |
| `ICO_RESOLUTION_MISMATCH` | 2 | ICO de 16×16 que declaran multiresolución; faltan 32/64/128/256 y 32/48. |
| `ICO_SIZE_UNREADABLE` | 0 | Los 5 tamaños embedded de los 5 ICO se decodifican. |
| `GIF_FRAME_UNREADABLE` | 0 | Los 114 frames de los 38 GIF se decodifican. |
| `DUPLICATE_ALLOWLISTED` | 2 | Alias `favicon.svg` / emblema. |
| `DUPLICATE_ANIMATION` | 1 | `player-trabajar` == `player-interactuar`. |
| `DUPLICATE_ACTION_FRAME` | 1 | `player-sentado-lateral` reutiliza `idle-left`. |
| `FULLY_TRANSPARENT` | 1 | Hoja de calzado negro de muestra. |
| `SPARSE_ALPHA` | 1 | Lluvia ligera con 0,074 % de píxeles visibles. |
| `ALL_SEMITRANSPARENT` | 1 | `fondo-portal` 100 % semitransparente. |
| `VARIABLE_FRAME_SIZES` | 1 | Atlas de vehículos; válido en Phaser, pero indica que no es un spritesheet uniforme. |

## Anexo B. Evidencia de las siluetas NPC

| Sprite | Máscara alfa (16 primeros) | Tamaño |
|---|---|---|
| `npc-vendedor-sheet.png` | `8a05e3472ac8e927` | 1.365 B |
| `npc-estudiante-sheet.png` | `8a05e3472ac8e927` | 1.415 B |
| `npc-trabajador-sheet.png` | `8a05e3472ac8e927` | — |
| `npc-medico-sheet.png` | `8a05e3472ac8e927` | — |
| `npc-chofer-sheet.png` | `8a05e3472ac8e927` | — |
| `npc-vendedor-muestra-sheet.png` | `58c796f661efd252` | 1.540 B |
| `npc-estudiante-muestra-sheet.png` | `c90736cc2c8227d2` | 1.632 B |
| `npc-medico-muestra-sheet.png` | `bee6042febd79e2c` | 1.657 B |
| `npc-chofer-muestra-sheet.png` | `a1e9134ae5f3035c` | 1.554 B |

## Anexo C. Evidencia de los ICO

| Archivo | Declarado | Real |
|---|---|---|
| `brand/logos/exports/nemesis-cuba-emblem-favicon.ico` | `16-256 multires` | 1 imagen de 16×16 |
| `brand/logos/exports/favicon.ico` | `16/32/48` | 1 imagen de 16×16 |

La cabecera ICO confirma `count = 1` en ambos casos.

---

## Anexo D. Addendum posterior a la integración de la PR #43

- **Main actual:** `ffb133182dff1106b03e816789fd5e1c05a79174` (merge de #43).
- **Base histórica de la auditoría:** `d93bb5a0e27cca015977f7b5478de839dc830225`. No se reescribe la evidencia original.
- **Registro de assets de main:** siguen existiendo **20 entradas `code-drawn-placeholder`**, todas con `file: null` y `sha256: null`, verificadas en el árbol actual.
- **Escena:** `NeighborhoodScene` ya delega en `drawTerritoryScene`, que todavía usa Phaser Graphics para dibujar terreno, carreteras, parques y edificios. Por tanto, sigue siendo válido afirmar que el paquete de la PR #2 no está integrado como arte real.
- **Compatibilidad:** la referencia y la descripción se actualizan al main nuevo en `pipeline_compat.json`; la base histórica se conserva.

## Anexo E. Cobertura visual SVG, GIF e ICO

| Tipo | Cobertura |
|---|---|
| SVG | 24 / 24 rasterizados con cairosvg a 512 px de ancho para las hojas de categoría; sin errores. |
| GIF | 38 / 38; 114 frames totales; cada GIF tiene hoja propia con todos sus frames y duración; 0 frames ilegibles. |
| ICO | 5 / 5; cada resolución embedded se extrae, se decodifica y se muestra en una hoja propia. |
| ICO incompletos | `nemesis-cuba-emblem-favicon.ico`: declara 16-256, contiene solo 16×16. `favicon.ico`: declara 16/32/48, contiene solo 16×16. |

Los manifiestos de cobertura temporales (`contact-sheets-manifest.json`) registran los conteos y cualquier error de decodificación.

## Anexo F. Validación del stub con el contrato real

- **Validador:** `tools/world-content/src/assets.mjs` de `main@ffb13318`.
- **Resultado:** `blockingAssetFindings(validateAssetRegistry(stub)) === []`; 0 hallazgos de severidad error.
- **Estructura:** `format`, `version`, `assets`; 372 assets y 10 metadatos.
- **Kinds:** solo `image` (369) y `sprite-sheet` (3).
- **IDs:** 372 IDs kebab-case, únicos; colisiones detectadas por el exportador.
- **Estado:** todos `review`; ninguno `approved`; `distribution_ready: false`.
- **Prueba reproducible:** `node --test tools/asset-audit/test_registry_stub.mjs`.

## Anexo G. Procedencia explícita y límites de evidencia

- **27** recursos tienen selección del titular y exportador reproducible (`brand/emblem`, `brand/emblem-master`).
- **184** tienen generador reproducible en `tools/art/` (clima de producción y muestras).
- **571** solo tienen procedencia declarada en el catálogo; no se elevan a verificados.
- **62** son archivo histórico o conceptos descartados.
- **0** quedan sin clasificación: las 44 categorías tienen clase explícita y el validador falla si falta una.
