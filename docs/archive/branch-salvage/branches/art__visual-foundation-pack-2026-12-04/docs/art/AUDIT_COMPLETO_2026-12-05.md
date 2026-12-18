# Auditoría completa del trabajo de arte — NÉMESIS CUBA

**Fecha:** 2026-12-05 (America/Havana) · **Rama:** `art/visual-foundation-pack-2026-12-04` (PR #2, [Draft](https://github.com/Lean031110/NEMESIS_Cuba/pull/2)) · **Auditor:** agente de arte
**Pedido del titular:** «auditoría a todo lo que ya está hecho y continuar con lo que falta».
**Alcance:** todo el trabajo de la PR #2 — lotes 1-8 originales, reconstrucción con muestras maestras, emblema seleccionado, pasada de rasterización y **pasada correctiva tras la segunda revisión del titular (§9)**.

> Nota de fechado: la primera versión de este informe estaba fechada 2026-12-06
> por usar el reloj UTC+8 del agente; en America/Havana (zona del titular) ese
> trabajo ocurrió el 2026-12-05. Corregido en la pasada del 2026-12-05.

---

## 1. Resumen ejecutivo

| Área | Estado | Comentario |
|---|---|---|
| Auditoría automática (`tools/art/audit_visual.py` v2) | **0 incidencias, comprobaciones reales** | 842 registros, 842 rutas únicas, declarado == real; evidencia por archivo en `QA_VISUAL_AUDIT_DATA.json`; la versión anterior afirmaba comprobaciones que no ejecutaba (H13, corregido) |
| Catálogo (`ASSET_CATALOG.json`) | **consistente, esquema v2** | versión derivada del contenido vía `catalog_io.py` (antes: degradable por orden de ejecución, H14); 44 familias |
| Documentación desfasada | **corregida** | ver §9; cifras, fechas y cronología reconciliadas |
| Emblema seleccionado (2026-12-05) | **rasterizado** | 27 registros añadidos al catálogo (25 exportaciones nuevas + los 2 SVG maestros ya existentes, solo faltaban registrar) + hoja de contacto |
| NPCs médico/chofer (§7.2) | **hechos** | 20 recursos nuevos + motor extendido; diferenciación de 5 personajes PASS |
| Revisión humana del titular | **PENDIENTE (bloqueo global)** | 560 IMPLEMENTATION_READY (listo TÉCNICAMENTE, no aprobado) · 278 REVIEW_REQUIRED · 4 CONCEPT · 0 APPROVED |
| Reconstrucción por familias | **~50% del plan** | muestras + NPCs hecho; faltan vehículos, manzana, mockups… |
| PR #2 | Draft, sin fusionar | correcto: la regla es no fusionar antes de revisión humana |

**Conclusión:** la parte técnica está verificada con comprobaciones reales y
pruebas automatizadas. El cuello de botella real no es de producción sino de
**decisión humana**: la hoja maestra de muestras
(`assets/samples/hojas-contacto/hoja-maestra-muestras.png`), la hoja del emblema
(`assets/previews/hoja-emblema-seleccionado.png`, con damero de transparencia)
y la prueba de diferenciación (`assets/samples/personajes/comp-test-diferenciacion-x4.png`)
esperan veredicto del titular.

## 2. Método

1. Sincronización de la rama con el remoto (el local estaba 2 commits detrás; el titular
   añadió el emblema por GitHub el 2026-12-05).
2. Ejecución de la auditoría automática (`tools/art/audit_visual.py`): existencia, PNG real,
   dimensiones, alfa por función del recurso, tamaño < 400 KB, duplicados MD5, atlas, catálogo.
3. Cruce documentación ↔ catálogo JSON ↔ archivos en disco.
4. Consulta del estado real de las PR en GitHub (API).
5. Revisión visual asistida (VLM) de los recursos nuevos de hoy (favicon 16×16, hoja de
   contacto, raster 512 px): 3 defectos detectados y corregidos con regeneración.

## 3. Estado del repositorio y la PR

- Rama `art/visual-foundation-pack-2026-12-04` sobre `feature/phase-a-foundation`; base de
  PR #2 sin cambios; `main` intacto (272cd91).
- El titular seleccionó el emblema y lo subió en 2 commits propios (5428658 favicon SVG y
  f26ffe6 `brand/BRAND.md` §9) — **pendiente nº 1 del informe de reconstrucción resuelto por
  decisión del titular**: el emblema del barrio (casa que enmarca fachadas y vida comunitaria,
  sol naciente y camino compartido; paleta petróleo `#06384b`, marfil `#f7ecd7`, naranja
  cálido `#f07832`).
- Otras PR abiertas (no tocaron por este agente): #1 (Fase A), #4, #5, #6, #7, #8.

## 4. Producción terminada (inventario auditable)

### 4.1 Lotes 1-8 (biblioteca original — estado global REVIEW_REQUIRED, base de comparación)

| Lote | Contenido | Recursos |
|---|---|---|
| 1 — Identidad | logotipo + variantes + exportaciones + favicon.ico + manual + material de marca | 63 (brand/*) |
| 2 — Interfaz | 30 iconos app, 13 HUD, 11 estados, 12 edificios, kit 9-slice, teléfono, 3 mockups | 332 (ui/*) |
| 3 — Personajes | jugador 16×32, capas completas de ropa/accesorios, 14 emotes, 5 NPCs, 5 vehículos | 63 (sprites/*) |
| 4 — Entorno | 10 tiles + variantes, palma, mobiliario urbano, autotiles 16-blob × 3 transiciones | 48+12 (tilesets/*) |
| 5 — Arquitectura | fachadas 6 colores + piezas modulares + interiores + 16 muebles | 27+20 (tilesets/*) |
| 6 — Pantallas | 12 mockups de teléfono/apps | 12 (ui/mockup) |
| 7 — Ambiente | ciclo horario 5 overlays, lluvia 2 intensidades, niebla, viento, glow | 29 (clima/*) |
| 8 — Auditoría | catálogo + QA + hojas de contacto | metadata |

### 4.2 Reconstrucción (2026-12-04, orden del titular)

10 muestras maestras en `assets/samples/` con ciclo A-J y revisión VLM iterativa:
identidad (3 conceptos + favicon), jugador con capas, 2 NPCs diferenciados, almendrón, Lada,
kit arquitectura (45 piezas), calle compuesta, interior de vivienda, teléfono + app trabajo,
clima. **191 recursos de muestra registrados** (samples/*). Defectos críticos corregidos:
rutas de autotiles, atlas separados por acción, catálogo sin duplicados, overlays con alfa
real, relámpago ramificado.

### 4.3 Emblema seleccionado (pasada de rasterización, 2026-12-05)

**27 registros añadidos al catálogo** — 25 exportaciones nuevas generadas
(raster del maestro SVG a 16-1024 px, monocromas marfil/petróleo, PWA
192/512 + maskable, favicon dedicado 16×16 + ICO multiresolución) **+ los 2
SVG maestros que ya existían** (subidos por el titular el 2026-12-05) y solo
faltaban registrar (H1). Cronología verificada del catálogo: 793 registros
tras la sincronización → +27 = 820 → +20 (NPCs) = **842**. Hoja de contacto
para revisión en `assets/previews/hoja-emblema-seleccionado.png`. Detalle en
`brand/BRAND.md` §9-10 y `docs/art/ASSET_PRODUCTION_STATUS.md` (Lote 9).

### 4.4 NPCs del §7.2 (pasada del 2026-12-05)

**Médico y chofer** (plan de reconstrucción §7.2), con siluetas propias: médico = bata
blanca con abertura y bolsillo + gafas + canas + pantalón gris, complexión delgada;
chofer = guayabera crema + gorra petróleo con insignia dorada + bigote + pantalón kaki,
complexión media ancha. Generador `tools/art/gen_muestra_npcs.py` con el motor por capas
extendido (`nmart_humanoid.py`: bata médica, gafas, insignia de gorra, mochila con masa
visible en frente/perfil y cola de caballo más legible). **20 recursos nuevos**; la prueba
anti-recolor ahora cubre **5 personajes × 3 poses** con veredicto VLM PASS y presentación
legible 4× (`comp-test-diferenciacion-x4.png`, pasada correctiva).

## 5. Hallazgos de esta auditoría

| # | Hallazgo | Severidad | Resolución |
|---|---|---|---|
| H1 | 2 archivos del emblema añadidos por el titular sin registrar en catálogo (`favicon.svg`, `nemesis-cuba-emblem-selected.svg`) → `archivo_sin_registrar` en la auditoría automática | **alta** | **Corregido (2026-12-05)**: registrados como BRD-EMBLEM-MASTER-001/002 |
| H2 | Cifras desfasadas entre documentación y catálogo: `ASSET_CATALOG.md` decía 629, `QA_VISUAL_AUDIT.md` 600, el JSON real tenía 793 (antes del emblema) | media | **Corregido (2026-12-05)**: catálogo .md regenerado desde el JSON con `tools/art/gen_catalog_md.py`; QA y estado reconciliados (cifras actuales: ver §9) |
| H3 | Revisión humana global pendiente: el titular no ha dado veredicto por familia (bloquea escalar producción y la sustitución de la vieja biblioteca) | **alta** | Abierto — es decisión del titular; material vigente: `hoja-maestra-muestras.png`, `hoja-emblema-seleccionado.png`, `comp-test-diferenciacion-x4.png` (la antigua `hoja-maestra-revision.png` quedó marcada como histórica obsoleta en la tercera revisión) |
| H4 | La vieja biblioteca (615 archivos de lotes 1-8) sigue en el árbol junto a las muestras reconstruidas; conviven como «base de comparación» por orden del titular (§23) | media | Abierto — sustituir por familia solo tras revisión humana |
| H5 | `docs/README.md` línea de estado citaba HEADs de las PR que quedan obsoletos | baja | **Corregido (2026-12-05)**: sustituidos por enlace de la PR, rama y fecha de consulta (sin SHA de HEAD); criterio aplicado también en esta pasada |
| H6 | Revisión VLM del raster 512: el «camino» del emblema es el elemento menos legible del maestro SVG elegido (se lee como skyline abstracto) | info | Solo el titular puede decidir retoques del maestro; registrado como retroalimentación visible en la guía de revisión |
| H7 | Favicon dedicado: VLM pidió separar sol/camino y simetría del tejado; se corrigió y aprobó en 2ª ronda | info | **Corregido (2026-12-05)** |
| H7b | NPCs del §7.2: VLM detectó al estudiante sin señales visibles de mochila/falda/cola (mochila dibujaba solo tirantes) | media | **Corregido (2026-12-05)**: motor extendido (masa de mochila visible en frente/perfil, cola de 2 px); diferenciación de 5 personajes PASS |
| H10 | **Defecto latente en vehículos**: `export()` de `gen_muestra_vehiculos.py` no pasaba `PALV` ⇒ 24 archivos con colores propios transparentes (base) y magenta (escalados); detectado al añadir la comprobación de magenta a la auditoría | **alta** | **Corregido (2026-12-05)**: `pal=PALV` en save/upscale; regenerados y verificados (0 magenta) |
| H11 | **Defecto latente en la escena del interior**: composición invertida (suelo arriba, muro al medio, muebles flotando en 40,5% de transparencia) + carácter 'O' fuera de paleta; la muestra 8 de la reconstrucción nunca fue una sala completa | **alta** | **Corregido (2026-12-05)**: muro arriba con puerta/ventana/cuadro, mosaico abajo, muebles apoyados; VLM PASS |
| H12 | La hoja maestra de muestras escalaba los paneles con factor fraccionario (1,83×) que fragmentaba el pixel art | media | **Corregido (2026-12-05)**: escala entera ≥1×; hoja de 14 paneles VLM PASS |
| H8 | Hoja de contacto del emblema: VLM detectó solapes y etiquetas cortadas en la 1ª versión | info | **Corregido (2026-12-05)** (rejilla fija, canales, etiquetas cortas) |
| H9 | La auditoría automática NO valida estética (coherencia, proporciones, legibilidad subjetiva) — solo técnica | info | Limitación declarada; la revisión humana es insustituible |

## 6. Lo que falta (pendientes priorizados)

1. **Revisión humana del titular (gate global).** Veredicto por familia en PR #2:
   identidades/emblema, iconos, personajes, mundo, clima, mockups. Material
   vigente: `assets/samples/hojas-contacto/hoja-maestra-muestras.png` (14
   paneles = las 10 muestras del ciclo A-J) + `assets/previews/hoja-emblema-seleccionado.png`
   (emblema) + `assets/samples/personajes/comp-test-diferenciacion-x4.png`
   (personajes) + `docs/art/REVIEW_GUIDE.md` (checklist de 15 puntos). La
   antigua `assets/previews/hoja-maestra-revision.png` es histórica y
   obsoleta: retirada del punto de entrada en la tercera revisión.
2. **Reconstrucción por familias siguiendo el estándar de las muestras** (informe de
   reconstrucción §7.2): ~~NPCs restantes (médico, chofer~~ — hechos el 2026-12-05;
   quedan + vecinos/comerciantes), redibujo de
   las poses de acción del jugador, vehículos restantes (guagua, motorina, moto, bici,
   bicitaxi, triciclo), manzana completa, cafetería/bodega/taller, vegetación completa,
   animales, mockups restantes (portal desktop, banco, mapa, inventario, mensajes), hojas de
   contacto por familia. **Suspensión vigente: el titular ha ordenado no continuar con
   guagua, motorinas, motos, bicicletas ni manzana hasta que la auditoría y los materiales
   de revisión estén consolidados y él decida por familia.**
3. **Sustitución de la vieja biblioteca** por familia conforme las versiones reconstruidas
   superen la revisión humana (sin fusionar la PR antes).
4. **Integración técnica** (agente técnico, no arte, y solo tras la aprobación visual del
   emblema): enlazar favicon y manifiesto PWA en `apps/web/index.html` (hoy NO enlazados:
   los iconos están exportados pero sin integrar en el runtime), validación en Android
   real y navegador; splash animado del emblema (F2/F3); imagen social/preview del repositorio.
5. **Audio y ambiente sonoro** — fuera del alcance del agente de arte (declarado).

## 7. Acciones ejecutadas en la pasada de rasterización (2026-12-05)

1. Rama sincronizada con el remoto (2 commits del titular incorporados).
2. **Pasada de rasterización del emblema seleccionado** (lo que BRAND.md §9 declaraba
   pendiente): generador reproducible `tools/art/gen_emblema_exports.py`; **27 registros
   añadidos al catálogo** (25 exportaciones nuevas + 2 SVG maestros existentes registrados;
   categorías `brand/emblem` 25 + `brand/emblem-master` 2).
3. Favicon dedicado 16×16 con silueta propia (casa + sol + camino) y revisión VLM en 2 rondas.
4. Hoja de contacto del emblema (`assets/previews/hoja-emblema-seleccionado.png`) con rejilla
   corregida tras hallazgo VLM.
5. **NPCs médico y chofer** (§7.2): generador `tools/art/gen_muestra_npcs.py`, motor por
   capas extendido, 20 recursos, prueba de diferenciación de 5 personajes PASS.
6. **Nueva comprobación de paleta rota (magenta)** en `audit_visual.py`; con ella se
   detectaron y corrigieron 2 defectos latentes de la entrega previa: 24 exportaciones de
   vehículos con colores fuera de paleta (H10) y la escena del interior con la sala
   incompleta (H11) — ambas regeneradas y verificadas por VLM.
7. Hoja maestra de muestras ampliada a 14 paneles (incluye los NPCs nuevos) con escala
   entera (H12 corregido); VLM PASS.
8. Auditoría automática re-ejecutada; documentación reconciliada: `ASSET_CATALOG.md`
   regenerado desde el JSON (nuevo `tools/art/gen_catalog_md.py`), QA y estado de producción
   actualizados, BRAND.md §9-10, RECONSTRUCTION_REPORT §7.1-7.2, entrada en el registro
   de revisión diaria.

> Advertencia honesta (revisión del titular, 2026-12-05): el punto 8 de esa pasada reportó
> «0 incidencias» y cifras exactas con una herramienta que aún no implementaba todas las
> comprobaciones que afirmaba (H13). Los datos verificables de esa fecha son los de §4.3/§4.4
> (793 → +27 → +20 = 840 en aquel momento); el estado final verificable tras la pasada
> correctiva es 842 (ver §9).

## 8. Recomendaciones

1. **Priorizar el veredicto humano sobre cualquier producción nueva en masa**: la orden del
   titular del 2026-12-04 suspendió la producción masiva hasta superar la revisión de
   muestras; esa condición sigue vigente.
2. Al dar veredicto, registrar APPROVED/REQUEST_CHANGES por familia en la PR #2 y entonces
   escalar la reconstrucción del resto de familias (§6.2) por orden de dependencia del juego:
   NPCs → vehículos → manzana/interiores → mockups.
3. Mantener la disciplina de trazabilidad: todo archivo nuevo entra al catálogo en el mismo
   commit (H1 muestra qué ocurre si no).
4. El camino del emblema (H6) es retroalimentación para el titular; si decide retocarlo, el
   SVG maestro es la fuente única y las exportaciones se regeneran con el mismo generador.
5. No declarar PASS por ejecutar un comando: la validación automática, la revisión visual
   asistida y la aprobación humana son cosas distintas (lección de H13).

## 9. Pasada correctiva (2026-12-05, segunda revisión del titular)

El titular revisó la entrega anterior, el ZIP del repositorio y el estado real de la
PR #2, y encontró discrepancias que esta pasada corrige en la misma rama
`art/visual-foundation-pack-2026-12-04` (PR #2 sigue Draft, sin fusionar).

### 9.1 Hallazgos del titular y su corrección

| # | Hallazgo (detectado por el titular) | Severidad | Corrección en esta pasada |
|---|---|---|---|
| H13 | `audit_visual.py` reportaba «0 incidencias» pero NO implementaba todas las comprobaciones que `QA_VISUAL_AUDIT.md` afirmaba (tamaño 400 KB, duplicados por hash, dimensiones declaradas vs reales, `meta.size` de atlas, `total_recursos`, IDs únicos); `QA_VISUAL_AUDIT_DATA.json` guardaba la ruta absoluta del agente | **alta** | Herramienta reescrita (v2): 10 comprobaciones reales, evidencia por archivo (dimensiones, alfa, tamaño, hash SHA-256, resultado de cada comprobación, veredicto), rutas RELATIVAS, sin marcas de tiempo (reproducible), política de alfa por categoría con incidencia `familia_sin_politica_alfa` para categorías nuevas. Pruebas automatizadas `tools/art/test_audit_visual.py` (todas PASS) que demuestran la detección de los 8 defectos exigidos + regresión de frames + alias desincronizado |
| H14 | Regresión de versión del catálogo: `gen_emblema_exports.py` fijaba `2026-12-06.1` y `gen_muestra_npcs.py` `2026-12-06.2`; el resultado dependía del orden de ejecución | **alta** | `tools/art/catalog_io.py` como punto único de escritura: la versión del inventario se deriva del hash del contenido (solo cambia si el contenido cambia); `esquema_version` separado del inventario; ambos generadores migrados; idempotencia demostrada (2ª ejecución: sin cambios) |
| H15 | Dimensiones falsas en 3 hojas de clima: `lluvia-ligera/fuerte` 192×64 vs real 1440×640; `salpicadura` 32×8 vs real 64×16; además `real_dimensions` y `checks.dims_ok` heredados afirmaban lo falso | **alta** | Investigado el generador (`gen_muestra_clima.py`: 4 frames de 360×640 y 4 frames de 16×16; los valores 192×64/32×8 venían de la biblioteca vieja). Esquema v2 con `dimensions` físicas + `frame_dimensions`/`frame_count`/`logical_dimensions`; la auditoría vigila la consistencia archivo/atlas/catálogo (prueba de regresión incluida) |
| H16 | `relampago-atlas.json` existía en disco sin registro en catálogo | media | Detectado por la v2 (`archivo_sin_registrar`) y registrado como CLM-REL-ATLAS |
| H17 | Duplicado exacto `brand/logos/favicon.svg` == `nemesis-cuba-emblem-selected.svg` sin declarar, mientras se afirmaba «sin duplicados» | **alta** | Declarado como ALIAS intencional justificado (`tools/art/audit_exceptions.json` + `alias_de` en el registro + `regla_duplicados` del catálogo); la auditoría lo acepta como excepción verificada y vigila la sincronización de las copias (`alias_desincronizado`) |
| H18 | 1192 campos heredados `checks`/`real_dimensions` en el catálogo contenían evidencia no reproducible y falsa (`dims_ok: true` en registros con dimensiones falsas) | media | Eliminados (esquema v2): el catálogo declara; la evidencia medida vive en `QA_VISUAL_AUDIT_DATA.json` |
| H19 | `docs/README.md` guardaba SHA de HEAD de la PR (094d973) que quedó obsoleto con el commit siguiente (57eb634) | baja | Sustituido por enlace de la PR + rama + fecha de consulta; sin SHAs de HEAD |
| H20 | Cronología y recuentos incorrectos en docs: «27 recursos nuevos» (eran 25 nuevos + 2 existentes registrados), fecha 2026-12-06 (en America/Havana era 2026-12-05), estados del catálogo mal descritos («todo REVIEW_REQUIRED» cuando había 559/277/4/0) | **alta** | Reconciliación documental completa: AUDIT_COMPLETO refechado y con cronología verificada (793 → +27 → +20 = 840; pasada correctiva → 842), QA regenerado desde la evidencia real, BRAND §9-10 unificados, REVIEW_GUIDE prioriza el emblema elegido, DAILY_REVIEW_LOG refechado con cronología real y esta misma sección |
| H21 | Hoja de diferenciación de 72×190 px demasiado pequeña y sin etiquetas para revisión humana | media | `comp-test-diferenciacion-x4.png`: escalado entero 4× nearest-neighbor, nombres de los 5 personajes y sus 3 poses, sobre damero; la original se conserva sin escalar. VLM PASS (2 rondas) |
| H22 | Hoja del emblema componía iconos transparentes de forma que parecían fondos opacos/negros | media | Regenerada: todo recurso con transparencia se compone sobre damero (fila de escala) o mitad sólida/mitad damero (variantes, para contraste y transparencia a la vez). VLM PASS (4 rondas iterativas) |
| H23 | La documentación podía confundir exportación con integración PWA | info | Estado documentado con precisión: los iconos PWA y el favicon están EXPORTADOS y registrados, pero `apps/web/index.html` NO enlaza favicon ni manifiesto; la integración queda pendiente de la aprobación visual del titular (sin cambios en el runtime, por orden expresa) |

### 9.2 Estado final verificable tras esta pasada

- **Catálogo:** 842 registros = 842 rutas únicas = `total_recursos` declarado; 44 familias;
  versión del inventario derivada del contenido; esquema v2.
- **Estados:** 560 IMPLEMENTATION_READY (preparado TÉCNICAMENTE, no aprobado) ·
  278 REVIEW_REQUIRED · 4 CONCEPT · **0 APPROVED** — la aprobación solo la otorga el titular.
- **Auditoría v2:** PASS, 0 incidencias; evidencia por archivo con rutas relativas.
- **Pruebas de la herramienta:** todas PASS (detectan los defectos exigidos por el titular).
- **Revisión visual asistida (VLM):** hoja del emblema y hoja de diferenciación 4× PASS
  (4 y 2 rondas respectivamente). Ninguna equivale a revisión humana: 0 APPROVED.
- **PR #2:** sigue Draft y sin fusionar; el HEAD vigente se consulta en GitHub
  (este documento no guarda SHAs de HEAD que caducan con el commit siguiente).
- **Sin cambios** en main, infraestructura, pagos, economía, backend ni producción; sin
  nuevas familias (guagua, motorinas, motos, bicicletas y manzana siguen suspendidas
  hasta el veredicto del titular por familia).

## 10. Tercera revisión del titular (2026-12-05, America/Havana)

El titular revisó la pasada correctiva (HEAD 33a0eca) en la PR #2 y pidió una ronda
más de correcciones verificables sobre la misma rama `art/visual-foundation-pack-2026-12-04`.
Hallazgo previo de contexto: **la visibilidad del repositorio se observó PUBLIC** (antes
documentado como privado); el titular no confirmó si el cambio es intencional, por lo que
los commits de esta pasada quedan preparados LOCALMENTE y SIN push hasta su confirmación.

### 10.1 Hallazgos de la tercera revisión y su corrección

| # | Hallazgo (detectado por el titular) | Severidad | Corrección en esta pasada |
|---|---|---|---|
| H24 | Los JSON registrados no llevaban SHA-256 en la evidencia: la rama `.json` comprobaba legibilidad pero no calculaba hash ni entraba en el registro global, así que la detección de duplicados no cubría todos los formatos anunciados; `duplicados: ok` se afirmaba sin ejecutar la comprobación | **alta** | SHA-256 calculado sobre los bytes de TODOS los archivos registrados (PNG/GIF/ICO/SVG/JSON), guardado en la evidencia de cada archivo e incluido en la detección de duplicados; `duplicados` se marca `ok` solo cuando se ejecutó y `na` cuando no (archivo ausente). Prueba nueva: dos JSON idénticos en rutas distintas → `contenido_duplicado` |
| H25 | `catalog_io.guardar()` descartaba cambios de metadatos (`total_recursos` incorrecto en disco, `esquema_version`, `significado_estados`) cuando el hash de recursos coincidía: el retorno anticipado «hash igual → no escribir» | **alta** | La decisión de escribir compara la serialización COMPLETA del catálogo: los cambios de solo metadatos se escriben SIN incrementar la revisión del inventario; `total_recursos` se corrige siempre en disco. 5 pruebas exigidas en `tools/art/test_catalog_io.py` (todas PASS) |
| H26 | `hoy_habana()` se degradaba en silencio a UTC (`datetime.utcnow()`) si faltaba zoneinfo: una fecha de La Habana falsa | media | Fallo explícito con mensaje claro (RuntimeError con causa y remedio); nunca UTC en silencio. Prueba dedicada incluida |
| H27 | Terminología: la versión del catálogo «2026-12-05.3» podía leerse como si fuera un hash del contenido | baja | Documentado con precisión: la versión es una REVISIÓN FECHADA que se incrementa cuando cambia el inventario; `contenido_sha256` es el DETECTOR del cambio; no son la misma cosa (docstring + prueba de terminología) |
| H28 | Comprobación nueva exigida: comparar `contenido_sha256` del catálogo con el hash canónico de sus registros actuales (edición manual sin actualizar el hash) | — | Implementada (comprobación 11 de la auditoría, misma canonicalización que `catalog_io`). Prueba: registro editado a mano sin guardar → `catalogo_contenido_sha256_incorrecto` |
| H29 | Maquetación rota de `comp-test-diferenciacion-x4.png` (482×890): título y subtítulo cortados por el borde derecho, descripciones de vendedor/estudiante/chofer excediendo la columna fija de 170 px, pie incompleto | **alta** | Maquetación dinámica: columna de texto medida con `textlength`/`textbbox`, descripciones partidas en 2-3 líneas, lienzo dimensionado por el texto (540×990) y verificación automática de límites (nada fuera del lienzo, nada invadido el damero, sin solapes) + `tools/art/test_gen_muestra_npcs.py` (todas PASS). VLM PASS. Documentado: composición de revisión, no sprite de producción |
| H30 | `hoja-maestra-revision.png` («629 recursos · lotes 1-7 · 0 incidencias») seguía siendo el punto de partida único de `REVIEW_GUIDE.md`, con cifras obsoletas | **alta** | Retirada del punto de entrada: el inicio es ahora `hoja-maestra-muestras.png`; la hoja antigua queda marcada HISTÓRICA OBSOLETA en la guía, en las notas del catálogo (PRV-MASTER-001) y aquí; aclarada la relación 14 paneles = las 10 muestras del ciclo A-J (identidad 3 conceptos, vehículos almendrón+lada en un panel, NPCs jugador+4) |
| H31 | Elementos del interior poco identificables a tamaño de escena (mecedora, parte de la cocina), sin material de detalle | media | Nueva `hoja-detalle-interior.png`: los 6 muebles pedidos (sofá, TV antigua, mecedora, refrigerador, cocina de gas, olla de presión) a escala entera 4× (8× en piezas diminutas) y a tamaño real 1×, con posición exacta en la escena y presencia verificada automáticamente contra la escena (6/6 al 100 %). Correcciones mínimas documentadas de las piezas que la revisión asistida no distinguía: mecedora (esqueleto unido), cocina de gas (4 quemadores + horno, sin lectura de «cara»), refrigerador (cuerpo crema + tirador vertical) y olla (válvula/tapa distinguibles). VLM PASS tras rondas iterativas. Dimensiones de la escena y del resto de recursos sin cambios |
| H32 | El camino del emblema sigue siendo el elemento menos legible a tamaños pequeños (H6); solo el titular puede decidir retoques | info | Máximo 2 variantes OPCIONALES separadas en `assets/previews/variantes-camino/` (V1 camino central en perspectiva con línea discontinua; V2 camino serpenteante) + hoja comparativa con el maestro a 240/48/32/16 px. El maestro NO se toca: el generador verifica su SHA-256 y aborta si cambió; no se regeneran exportaciones oficiales; decisión exclusiva del titular |
| H33 | Se pidió avanzar con un paquete de REVISIÓN de los vehículos existentes, sin producción nueva | — | `hoja-revision-vehiculos.png`: almendrón y lada con variantes realmente disponibles, dimensiones, única vista (top-down 3/4), sombra al 70 % y metadatos (pivote, caja de colisión) leídos de los meta.json reales. Sin vehículos nuevos; familias suspendidas siguen suspendidas |
| H34 | Visibilidad del repositorio observada PUBLIC en GitHub (antes privado), cambio sin confirmar | info | Sin push de nuevos commits hasta confirmación del titular; commits preparados localmente en la misma rama; informe al titular con estado real de repositorio y PR consultados |

| H35 | Desincronización heredada código↔salidas detectada al ejecutar la sucesión completa de generadores: 8 archivos de `assets/samples/arquitectura/` (piezas de balcón, edificio cincuentas y comp-test de fachadas) comprometidos en HEAD no correspondían a la salida del generador comprometido en el mismo commit 1d9666a (la losa del balcón seguía con los colores antiguos p/e en vez de la piedra m/M del código vigente) | media | Regenerados por la sucesión completa: ahora árbol y código están sincronizados, verificado por el manifiesto de idempotencia a nivel de árbol completo (dos sucesiones completas producen un árbol byte-idéntico) |

### 10.2 Estado final verificable tras esta pasada

- **Catálogo:** 844 registros = 844 rutas únicas = `total_recursos` declarado; 44 familias;
  versión 2026-12-05.x derivada del contenido; esquema v2; `contenido_sha256` verificado
  por la auditoría (comprobación 11).
- **Estados:** 560 IMPLEMENTATION_READY (preparado TÉCNICAMENTE, no aprobado) ·
  280 REVIEW_REQUIRED · 4 CONCEPT · **0 APPROVED** — la aprobación solo la otorga el titular.
- **Auditoría v2 (ampliada):** PASS, 0 incidencias; 11 comprobaciones reales; evidencia por
  archivo (SHA-256 incluido para todos los formatos) con rutas relativas.
- **Pruebas:** `test_audit_visual.py`, `test_catalog_io.py` y `test_gen_muestra_npcs.py` —
  todas PASS.
- **Revisión visual asistida (VLM):** hoja 4× de personajes, hoja de detalle del interior
  y hoja de revisión de vehículos PASS. Ninguna equivale a revisión humana: 0 APPROVED.
- **PR #2:** sigue Draft y sin fusionar; commits de esta pasada preparados LOCALMENTE
  (sin push hasta que el titular confirme la visibilidad pública del repositorio).
