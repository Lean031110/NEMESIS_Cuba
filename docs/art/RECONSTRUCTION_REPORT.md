# RECONSTRUCTION_REPORT — Reconstrucción visual de NÉMESIS CUBA

> Generado: 2026-12-04 · Rama: `art/visual-foundation-pack-2026-12-04` · PR #2 (Draft, sin fusión)
> Responde a la orden del propietario del 2026-12-04: la reconstrucción tiene prioridad
> sobre cualquier contenido nuevo. La entrega anterior NO estaba aprobada.

## 1. Diagnóstico (por qué no se aprobó)

Hallazgos del propietario confirmados por la auditoría automática
(`tools/art/audit_visual.py`, resultados en `docs/art/QA_VISUAL_AUDIT_DATA.json`):

| Defecto | Confirmación | Corrección |
|---|---|---|
| Personajes casi idénticos (mismo muñeco recoloreado) | `sheet-sprites-personajes.png`; guía antigua lo instruía | Motor por capas con siluetas/ropas/pelo/proporciones distintos + guía corregida |
| Vehículos genéricos indistinguibles | hoja `vehiculos-sheet.png` | Almendrón (aletas, dos tonos, cromo, whitewalls) y Lada (cajas, plásticos) reconstruidos con referencias reales |
| Fachadas repetitivas, sin personalidad | `comp-test-fachadas-calle.png`, `comp-test-manzana.png` | Kit modular colonial/50s/contemporáneo con arcos, columnas, rejas, balcones, cornisas, tejas |
| Interior provisional (patrón repetido) | `comp-test-cafeteria.png` | Interior de vivienda cubana: mosaico hidráulico, mecedora, sofá, TV vieja, refri, cocina con ollas |
| Mockups con textos superpuestos/cortados | portal-desktop, app-trabajo, app-banco | Muestras nuevas con texto medido y envuelto (wrap), jerarquía y tipografía doc 47 |
| Contradicción tipográfica guía artística vs doc 47 | VISUAL_STYLE_GUIDE §4 | Doc 47 declarado canónico; guía corregida |
| Overlays climáticos con bandas planas; relámpago = rectángulo blanco opaco | `overlay-*.png`, `relampago-360x640.png` (alfa uniforme 70) | Overlays con degradado suave + dithering y alfa 30-118; relámpago = rayo ramificado con glow, 2 frames |
| Animación que mezclaba 8 acciones | `player-acciones.atlas.json` (única animación «player-acciones») | Animaciones separadas: interactuar, sentado, sentado-lateral, teléfono, trabajar, dormir, daño, cargar |
| 3 rutas de autotile rotas | `../terrain/` inexistente | Corregidas a `../../terrain/` en los 3 JSON |
| Catálogo: 31 rutas duplicadas + 5 archivos sin registrar + cifras desfasadas | 630 registros / 599 rutas | 600 registros únicos (categorías múltiples), logo legado registrado |
| Falta de fuentes editables | solo 11 SVG de identidad | Generadores + motor + mapas en `tools/art/` (reproducibles); SVG masters de muestras |

## 2. Metodología aplicada (orden §15-§16)

**Primero muestras maestras, después la biblioteca completa.** No se ha ampliado el
catálogo en masa: se ha reconstruido el estándar visual con 10 muestras maestras,
cada una sometida al ciclo investigar→definir→bocetar→dibujar→limpiar→comprobar→
componer→comparar→revisar→decidir, con revisión visual asistida por modelo de visión
(VLM) entre rondas y corrección iterada (3 rondas en personajes y vehículos).

Las muestras quedan en **REVIEW_REQUIRED** (no APPROVED): la dirección visual
propuesta debe compararla el propietario antes de escalar la producción.

## 3. Muestras maestras entregadas (`assets/samples/`)

| # | Muestra | Archivos clave | Estado |
|---|---|---|---|
| 1 | Identidad: 3 conceptos + favicon dedicado | `identidad/` (concepto-a-ventanita, b-tocororo, c-malecon; isotipos 16-512, mono, claro, lockup horizontal, favicon 16-512 + .ico, SVG masters, hoja de contacto) | REVIEW_REQUIRED |
| 2 | Jugador completo con capas | `personajes/player-muestra-*` (sheet 96×128, atlas con animaciones separadas, capas base/pelo×2/camisa×2/pantalón/calzado×2/gorra/mochila, GIF idle+andar normal y lento) | REVIEW_REQUIRED |
| 3 | Dos NPC claramente diferenciados | `personajes/npc-vendedor-muestra-*`, `npc-estudiante-muestra-*` (vendedor: canas, bigote, delantal, gorra, complexión ancha; estudiante: uniforme celeste, falda, cola, mochila, complexión fina) | REVIEW_REQUIRED |
| 4 | Almendrón | `vehiculos/almendron-3q.png` (+variantes celeste/ocre, escalas, SVG, metadatos de colisión/pivote) | REVIEW_REQUIRED |
| 5 | Lada | `vehiculos/lada-3q.png` (+variantes crema/verde, escalas, SVG, metadatos) | REVIEW_REQUIRED |
| 6 | Fachada cubana modular | `arquitectura/` (45 piezas: paredes envejecidas, ventana-reja, persiana, puerta, arco, columna, balcón, portón, ventana moderna, tejado, cornisa, parapeto, base + 3 edificios completos con SVG) | REVIEW_REQUIRED |
| 7 | Calle compuesta | `escenas/calle-cubana-200x196.png` (3 épocas, acera, asfalto+adoquín, almendrón, Lada, 3 peatones, palma real alta, flamboyán, tinajón, farola, ropa tendida, cables; + ciclo horario) | REVIEW_REQUIRED |
| 8 | Interior de vivienda | `escenas/interior-vivienda-176x144.png` (mosaico hidráulico, sala con sofá/TV/cuadros/plantas, comedor con mecedora y mesa, cocina con refri/cocina de gas/olla a presión) | REVIEW_REQUIRED |
| 9 | Teléfono + app | `ui/mockup-phone-home-360x800.png` (iconos reales de producción), `mockup-app-trabajo-360x800.png` (texto medido, sin solapes, botones 44-48 px) | REVIEW_REQUIRED |
| 10 | Clima | `clima/prueba-overlay-{amanecer,atardecer,noche}`, `prueba-noche-lluvia-relampago`, `prueba-niebla` | REVIEW_REQUIRED |

**Hoja maestra de revisión: `assets/samples/hojas-contacto/hoja-maestra-muestras.png`.**

## 4. Fuentes editables incorporadas (orden §17)

`tools/art/` — pipeline reproducible dentro del repo (antes vivía fuera):

| Archivo | Función |
|---|---|
| `nmart.py` | Librería de pixel art: paleta, mapas de chars, PNG/SVG/GIF, escalado nearest, tipografía pixelada de marca 5×7, tipografía UI del sistema |
| `nmart_humanoid.py` | Motor de personajes por capas (alineación garantizada por dirección/pose/frame) |
| `gen_muestra_identidad.py` | 3 conceptos + favicon + lockups + hoja de contacto |
| `gen_muestra_personajes.py` | Jugador/NPC, capas, atlas con animaciones separadas, GIF |
| `gen_muestra_vehiculos.py` | Almendrón/Lada + variantes + SVG + metadatos |
| `gen_muestra_arquitectura.py` | Kit modular + 3 edificios + SVG |
| `gen_muestra_escenas.py` | Calle/interior + vegetación + props + suelos |
| `gen_muestra_ui.py` | Mockups teléfono/app con texto medido |
| `gen_muestra_clima.py` | Overlays/lluvia/relámpago/charcos + pruebas de mezcla |
| `hojas_contacto.py` | Hoja maestra sobre fondos de comprobación |
| `audit_visual.py` | Auditoría automática (rutas, alfa, atlas, catálogo) |

Reproducción: `python3 tools/art/gen_muestra_*.py` (requiere Pillow). No se declaran
PNG «editables» por tener atlas JSON: la fuente real es el generador + sus mapas.

## 5. Auditoría técnica (orden §18) — resultados post-corrección

Ejecutada con `tools/art/audit_visual.py`:

- Autotiles: 3 rutas rotas → **0** (corregidas `../../terrain/`).
- Atlas jugador: animación mezclada → **8 animaciones separadas**.
- Catálogo: 630 registros/599 rutas → **600 registros únicos** (31 duplicados fusionados
  con `categories`, legado registrado). Los 5 archivos sin registrar corresponden a
  hojas de contacto/previews (excluidas por política) + legado (registrado).
- Clima: 5 overlays del ciclo reconstruidos con alfa real (noche 96-118, ~40% de
  opacidad media) y degradado con dithering; relámpago con alfa 8-217 (rayo visible,
  resto transparente); lluvia con trazos de 1 px.
- PNG totales: 545 de producción + ~150 de muestras; todos RGBA; transparencia real
  verificada en objetos independientes.

## 6. Validación automática vs revisión humana

- **Validación automática realizada**: existencia, dimensiones, canal alfa por función
  del recurso, rutas de autotiles/atlas/catálogo, límites de frames, animaciones que
  mezclan acciones, composición de escenas (se generaron y abrieron), alfa de overlays.
- **Revisión visual asistida (VLM)**: 10+ rondas de QA con modelo de visión sobre hojas
  y composiciones (personajes, vehículos, arquitectura, clima, UI, escenas), con
  corrección iterativa. NO equivale a revisión humana.
- **Pendiente de revisión humana del propietario**: comparar los 3 conceptos de
  identidad con el legado; aceptar/rechazar dirección visual por familias; aprobar
  muestras antes de escalar producción (Lotes 2-8 de la reconstrucción).

## 7. Pendientes (declarados, no ocultos)

1. ~~Decisión del propietario sobre identidad (3 conceptos)~~ — **resuelta el
   2026-12-05**: el titular eligió el emblema del barrio (commit f26ffe6;
   rasterizado el 2026-12-06, ver `brand/BRAND.md` §9-10 y
   `docs/art/AUDIT_COMPLETO_2026-12-06.md`).
2. Reconstrucción completa por familias siguiendo este estándar: ~~NPCs restantes
   (médico, chofer~~ — **hechos el 2026-12-06** con `tools/art/gen_muestra_npcs.py`;
   quedan + vecinos/comerciantes), acciones del jugador (sentarse, teléfono,
   dormir, etc. con atlas separados ya corregidos), vehículos restantes (guagua,
   motorina, moto, bici, bicitaxi, triciclo), manzana completa, cafetería/bodega/taller,
   vegetación completa, animales, mockups restantes (portal desktop, banco, mapa,
   inventario, mensajes), hojas de contacto por familia.
3. La vieja biblioteca (615 archivos) sigue en el árbol para comparación durante la
   revisión; se sustituirá/eliminará por familia conforme las versiones reconstruidas
   superen la revisión humana (orden §23), sin fusionar la PR antes de eso.
4. Animaciones de acciones del jugador: separadas en atlas (corregido) pero los PNG
   de pose heredados requieren redibujo con el nuevo estándar.

## 8. Conclusión

La dirección visual de las muestras propone: personajes cubanos con personalidad
propia y capas alineadas, almendrones y Ladas reconocibles por silueta, una
arquitectura de tres épocas con portales, rejas, balcones y tejas, interiores
habitados, clima que deja ver la escena, e interfaz legible conforme al doc 47.
Nada está marcado APPROVED. La decisión es del propietario.
