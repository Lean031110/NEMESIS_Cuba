# Guía de estilo visual — NÉMESIS CUBA

**Estado:** normas de taller vigentes para todos los recursos del lote actual (`art/visual-foundation-pack-2026-12-04`). Complementa `brand/IDENTITY_MANUAL.md` y el doc 24.

## 1. Tokens de color

Fuente única: `brand/palettes/palette-tokens.json` (marca + UI + juego). Resumen:

**Marca (8):** deep `#0d2f38` · teal `#12606b` · sea `#1f7f8a` · gold `#e3b04b` · sun `#f2c14e` · cream `#f6ead2` · coral `#d1603f` · ink `#08181d`

**UI semántica (doc 47 §2.2):** fondo=deep · superficie=teal · superficie elevada=sea · texto=cream · texto secundario=`#9db3ad` · acción=coral · económico=gold · informativo=sea · éxito=`#6fae5c` · advertencia=sun · error=coral · separador=`#1f4a52`

**Escena/juego (doc 24 §3):** verde-palma `#4e9c55` · verde-botella `#2f7d55` · verde-lima `#a8c66a` · ocre `#d9a066` · añil `#3f5d8c` · terracota `#b95c3f` · rosa colonial `#e8a0a8` · petróleo `#17414b` · violeta sombra `#3f3f52` · noche índigo `#1b2a4a` · noche profunda `#111a2c` · agua clara `#48a7ad` · espuma `#cfe3d8`

Reglas: sin neones; el texto nunca baja de 12 px; el color nunca es la única señal (icono + etiqueta, doc 47 §2.2/§12).

## 2. Unidades y escalado

- Unidad fuente: 1 px de rejilla. Iconos: maestro 12×12 (glifo) y 16×16 (tile).
- Exportaciones: múltiplos enteros (1×/2×/3×/4×) con nearest-neighbor.
- 9-slice: maestros 24×24 con cortes en 8 y 16 (esquinas 8×8, bordes 8 px, centro 8×8); exportación a 2× (48×48).
- El escalado en pantalla es entero; si el viewport no permite 2× exacto se usa 1× (nunca 1.5×).

## 3. Iconografía

- **Apps del teléfono:** tile 16×16 achaflanado (radio 3) con borde deep 1 px; fondo alternando teal/sea; glifo crema con acentos gold/coral. Maestro: `assets/ui/icons/masters/apps-icons-master.json`.
- **HUD:** glifo 12×12 transparente, color semántico (salud=coral, energía=gold, ánimo=sun/cream, dinero=gold…). Estado CONCEPT para la gema NEM (moneda apagada).
- **Estados/señales:** 12×12 con forma inequívoca además del color (check verde, x coral, candado, reloj, triángulo…).
- **Edificios:** 12×12 con silueta de fachada + símbolo reconocible.
- Convención de nombres: `icon-<nombre>-<tamaño>.png`, `hud-<nombre>-<tamaño>.png`, `estado-<nombre>-<tamaño>.png`, `edificio-<nombre>-<tamaño>.png`.

## 4. Tipografía en recursos

- Logotipo: «Némesis Pixel» 5×7 propia (véase `brand/IDENTITY_MANUAL.md`).
- En mockups PNG el texto funcional se renderiza con la sans-serif legible del sistema (base 16 px, mínimo 12 px, interlineado 1.4–1.6, sin textos enteramente en mayúsculas), tal como exige el documento canónico 47 §2.3. Los mockups deben representar la interfaz REAL que se implementará: textos medidos (wrap), nunca superpuestos, cortados ni ilegibles.
- La tipografía pixelada propia se reserva para el logotipo, isotipo y elementos decorativos puntuales; NUNCA sustituye la tipografía funcional de la interfaz. Los cifras de reloj/saldos usan monoespaciada (doc 47 §2.3).

## 5. Sprites y atlas

- Personaje 16×32, pivote (0.5, 1.0) (pies), sombra elíptica con alfa.
- Sheet: 6 columnas × 4 filas (down/up/left/right; right = espejo de left) → 96×128.
- Atlas JSON (formato Phaser): `frames` con nombre `<hoja>-<pose>-<dirección>-<n>`, `pivot` por frame y bloque `animations` (idle 2 f, walk 4 f).
- Nombres: `player-sheet.png` + `player-atlas.json` en `assets/sprites/player/`; NPCs igual bajo `assets/sprites/npc-*/`.

## 6. Tiles

- 16×16 exactos, encaje sin costuras (bordes codificados en la periferia del tile), variación por semilla determinista.
- Tilesheet horizontal + atlas con `tile_size: 16`.
- Pendiente (lotes siguientes): autotiles 47-blob, bordes de transición, 3–5 variantes por material.

## 6b. Clima y ciclo horario (lote 7)

- Overlays RGBA con alfa (amanecer/día/atardecer/noche/atenuado-interior): aplicar encima de la escena sin shaders; versión tileable 16×16 para viewports grandes. Ciclo sugerido en `assets/clima/clima-guide.json`.
- Lluvia: tileSprite animado 64×64 tileable (2 intensidades × 3 frames, 8–10 fps); salpicadura efímera 4 frames; charcos 16×16 con alfa; relámpago = destello 1–2 frames.
- Ventanas encendidas de noche: glow cálido 16×16 compuesto bajo la capa de oclusión.
- Regla del doc 24 §11: sin shaders pesados, sin blur global, sin partículas abundantes; todo efecto debe poder desactivarse sin romper la escena.

## 6c. Autotiles de transición (lote 4, cierre)

Sistema 16-blob de 4 vecinos (N=1, E=2, S=4, W=8) por transición, en `assets/tilesets/autotiles/<A>-<B>/`: 15 piezas PNG (la máscara 0 usa el tile base del terreno) + `autotile.json` con el mapeo máscara→archivo. Transiciones: césped→patio, césped→adoquín y agua→césped (costa con espuma). Máscara 15 = charco/parche de A rodeado de B. Bandas de 4 px con dither de 2 px.

## 7. Exportación y archivos

- PNG con alfa para todo recurso transparente; PNG opaco para escenas de marketing; ICO multiresolución para favicon; SVG como maestro para logotipo y favicon.
- WebP: opcional para vistas previas grandes cuando el tamaño lo justifique (pendiente de decisión; hoy no se usa).
- Tamaños de referencia móvil: 360×800 (CSS px) y 360×640 para HUD (doc 47 §17.2).
- Tamaño por icono exportado: < 20 KB; sheets < 60 KB; escenas de marketing < 400 KB.

## 8. Convención general de nombres

`kebab-case`, español para la familia (`panel`, `boton`, `estado`), inglés técnico solo donde el motor lo exige (`9slice`, `atlas`, `sheet`). Prohibidos espacios, tildes y guiones bajos en nombres de archivo.

## 9. Estados de recurso

`PROPOSAL` → `CONCEPT` → `IN_PROGRESS` → `IMPLEMENTATION_READY` → `REVIEW_REQUIRED` → `APPROVED`.
Ningún recurso se marca `APPROVED` sin revisión visual humana del titular. La auditoría automática (`docs/art/QA_VISUAL_AUDIT.md`) solo certifica técnica (dimensiones, alfa, duplicados, atlas), no estética.

## 10. Integración con el pipeline del agente técnico

- El equipo técnico consume: PNG (interfaz y sprites), atlas JSON (Phaser 4), tokens JSON (paleta), mockups (referencia de diseño, no implementación).
- Los generadores de arte viven fuera del repositorio de producción; los maestros editables del repo son los SVG y los JSON de rejillas (pueden regenerarse las exportaciones sin redibujar).
- Cualquier cambio de estilo de estos recursos debe registrarse en `docs/art/` y reflejarse en `assets/catalog/ASSET_CATALOG.json` (versionado por lote).
