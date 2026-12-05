# Auditoría completa del trabajo de arte — NÉMESIS CUBA

**Fecha:** 2026-12-06 · **Rama:** `art/visual-foundation-pack-2026-12-04` (PR #2, Draft) · **Auditor:** agente de arte
**Pedido del titular:** «auditoría a todo lo que ya está hecho y continuar con lo que falta».
**Alcance:** todo el trabajo de la PR #2 — lotes 1-8 originales, reconstrucción con muestras maestras, emblema seleccionado y la pasada de rasterización de hoy.

---

## 1. Resumen ejecutivo

| Área | Estado | Comentario |
|---|---|---|
| Auditoría automática (`tools/art/audit_visual.py`) | **0 incidencias** | 840 registros, 840 rutas únicas, declarado == real |
| Catálogo (`ASSET_CATALOG.json`) | **consistente** | versión 2026-12-06.2; 44 familias |
| Documentación desfasada | **corregida en esta pasada** | los .md decían 629/630; el JSON tenía 820 antes del emblema/NPCs (793 al sincronizar) |
| Emblema seleccionado (2026-12-05) | **rasterizado hoy** | 27 recursos nuevos + hoja de contacto |
| NPCs médico/chofer (§7.2) | **hechos hoy** | 20 recursos + motor extendido; diferenciación de 5 personajes PASS |
| Revisión humana del titular | **PENDIENTE (bloqueo global)** | todo sigue REVIEW_REQUIRED; ninguna familia tiene veredicto |
| Reconstrucción por familias | **~50% del plan** | muestras + NPCs hecho; faltan vehículos, manzana, mockups… |
| PR #2 | Draft, sin fusionar | correcto: la regla es no fusionar antes de revisión humana |

**Conclusión:** la parte técnica del lote visual está sana y verificada. El cuello de botella
real no es de producción sino de **decisión humana**: la hoja maestra de muestras
(`assets/samples/hojas-contacto/hoja-maestra-muestras.png`) y la nueva hoja del emblema
(`assets/previews/hoja-emblema-seleccionado.png`) esperan veredicto del titular.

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

### 4.3 Emblema seleccionado (pasada de hoy, 2026-12-06)

27 recursos nuevos: raster del maestro SVG a 16-1024 px, monocromas marfil/petróleo,
PWA 192/512 + maskable con zona segura, favicon dedicado 16×16 + ICO multiresolución, y hoja
de contacto para revisión. Detalle en `brand/BRAND.md` §9-10 y
`docs/art/ASSET_PRODUCTION_STATUS.md` (Lote 9).

### 4.4 NPCs del §7.2 (pasada de hoy, 2026-12-06)

**Médico y chofer** (plan de reconstrucción §7.2), con siluetas propias: médico = bata
blanca con abertura y bolsillo + gafas + canas + pantalón gris, complexión delgada;
chofer = guayabera crema + gorra petróleo con insignia dorada + bigote + pantalón kaki,
complexión media ancha. Generador `tools/art/gen_muestra_npcs.py` con el motor por capas
extendido (`nmart_humanoid.py`: bata médica, gafas, insignia de gorra, mochila con masa
visible en frente/perfil y cola de caballo más legible). 20 recursos nuevos; la prueba
anti-recolor (`comp-test-diferenciacion.png`) ahora cubre **5 personajes × 3 poses** con
veredicto VLM PASS (2 rondas: la 1ª detectó al estudiante sin señales visibles de
mochila/falda/cola y se corrigió el motor).

## 5. Hallazgos de esta auditoría

| # | Hallazgo | Severidad | Resolución |
|---|---|---|---|
| H1 | 2 archivos del emblema añadidos por el titular sin registrar en catálogo (`favicon.svg`, `nemesis-cuba-emblem-selected.svg`) → `archivo_sin_registrar` en la auditoría automática | **alta** | **Corregido hoy**: registrados como BRD-EMBLEM-MASTER-001/002 |
| H2 | Cifras desfasadas entre documentación y catálogo: `ASSET_CATALOG.md` decía 629, `QA_VISUAL_AUDIT.md` 600, el JSON real tenía 793 (antes del emblema) | media | **Corregido hoy**: catálogo .md regenerado desde el JSON con `tools/art/gen_catalog_md.py`; QA y estado actualizados a 840 |
| H3 | Revisión humana global pendiente: todas las familias siguen REVIEW_REQUIRED; la hoja maestra de muestras no tiene veredicto del titular (bloquea escalar producción y la sustitución de la vieja biblioteca) | **alta** | Abierto — es decisión del titular; material listo: `hoja-maestra-muestras.png`, `hoja-maestra-revision.png`, `hoja-emblema-seleccionado.png` |
| H4 | La vieja biblioteca (615 archivos de lotes 1-8) sigue en el árbol junto a las muestras reconstruidas; conviven como «base de comparación» por orden del titular (§23) | media | Abierto — sustituir por familia solo tras revisión humana |
| H5 | `docs/README.md` línea de estado cita HEADs antiguos de las PR (523f25f/ece9791) | baja | **Corregido hoy** en el commit documental posterior |
| H6 | Revisión VLM del raster 512: el «camino» del emblema es el elemento menos legible del maestro SVG elegido (se lee como skyline abstracto) | info | Solo el titular puede decidir retoques del maestro; registrado aquí como retroalimentación |
| H7 | Favicon dedicado: VLM pidió separar sol/camino y simetría del tejado; se corrigió y aprobó en 2ª ronda | info | **Corregido hoy** |
| H7b | NPCs del §7.2: VLM detectó al estudiante sin señales visibles de mochila/falda/cola (mochila dibujaba solo tirantes) | media | **Corregido hoy**: motor extendido (masa de mochila visible en frente/perfil, cola de 2 px); diferenciación de 5 personajes PASS |
| H10 | **Defecto latente en vehículos**: `export()` de `gen_muestra_vehiculos.py` no pasaba `PALV` ⇒ 24 archivos con colores propios transparentes (base) y magenta (escalados); detectado al añadir la comprobación de magenta a la auditoría | **alta** | **Corregido hoy**: `pal=PALV` en save/upscale; regenerados y verificados (0 magenta) |
| H11 | **Defecto latente en la escena del interior**: composición invertida (suelo arriba, muro al medio, muebles flotando en 40,5% de transparencia) + carácter 'O' fuera de paleta; la muestra 8 de la reconstrucción nunca fue una sala completa | **alta** | **Corregido hoy**: muro arriba con puerta/ventana/cuadro, mosaico abajo, muebles apoyados; VLM PASS |
| H12 | La hoja maestra de muestras escalaba los paneles con factor fraccionario (1,83×) que fragmentaba el pixel art | media | **Corregido hoy**: escala entera ≥1×; hoja de 14 paneles VLM PASS |
| H8 | Hoja de contacto del emblema: VLM detectó solapes y etiquetas cortadas en la 1ª versión | info | **Corregido hoy** (rejilla fija, canales de 64 px, etiquetas cortas) |
| H9 | La auditoría automática NO valida estética (coherencia, proporciones, legibilidad subjetiva) — solo técnica | info | Limitación declarada; la revisión humana es insustituible |

## 6. Lo que falta (pendientes priorizados)

1. **Revisión humana del titular (gate global).** Veredicto por familia en PR #2:
   identidades/emblema, iconos, personajes, mundo, clima, mockups. Material:
   `assets/previews/hoja-maestra-revision.png` (5 familias) + `assets/samples/hojas-contacto/hoja-maestra-muestras.png`
   + `assets/previews/hoja-emblema-seleccionado.png` (emblema) + `docs/art/REVIEW_GUIDE.md`
   (checklist de 15 puntos).
2. **Reconstrucción por familias siguiendo el estándar de las muestras** (informe de
   reconstrucción §7.2): ~~NPCs restantes (médico, chofer~~ — hechos el 2026-12-06;
   quedan + vecinos/comerciantes), redibujo de
   las poses de acción del jugador, vehículos restantes (guagua, motorina, moto, bici,
   bicitaxi, triciclo), manzana completa, cafetería/bodega/taller, vegetación completa,
   animales, mockups restantes (portal desktop, banco, mapa, inventario, mensajes), hojas de
   contacto por familia.
3. **Sustitución de la vieja biblioteca** por familia conforme las versiones reconstruidas
   superen la revisión humana (sin fusionar la PR antes).
4. **Integración técnica** (agente técnico, no arte): validación en Android real y
   navegador; splash animado del emblema (F2/F3); actualización de la imagen social/preview
   del repositorio con el emblema.
5. **Audio y ambiente sonoro** — fuera del alcance del agente de arte (declarado).

## 7. Acciones ejecutadas en esta pasada (2026-12-06)

1. Rama sincronizada con el remoto (2 commits del titular incorporados).
2. **Pasada de rasterización del emblema seleccionado** (lo que BRAND.md §9 declaraba
   pendiente): generador reproducible `tools/art/gen_emblema_exports.py`; 27 recursos
   registrados (categorías `brand/emblem` 25 + `brand/emblem-master` 2).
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
8. Auditoría automática re-ejecutada: **0 incidencias**; catálogo 840 registros == 840 rutas.
9. Documentación reconciliada: `ASSET_CATALOG.md` regenerado desde el JSON (nuevo
   `tools/art/gen_catalog_md.py`), QA y estado de producción actualizados, BRAND.md §9-10,
   RECONSTRUCTION_REPORT §7.1-7.2.
10. Este documento de auditoría + entrada en el registro de revisión diaria.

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
