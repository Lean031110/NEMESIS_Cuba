# Dirección artística (versión de ejecución) — NÉMESIS CUBA

**Estado:** consolidación operativa de la dirección aprobada (doc 24, NC-028, NC-038). Documento canónico: `docs/24_VISUAL_ART_DIRECTION_AND_ASSET_PIPELINE.md`. Este documento traduce esa dirección en reglas de taller para producir recursos; no la contradice ni la sustituye.

## 1. Nombre del estilo

**Costumbrismo Pixel Caribeño**: pixel art limpio de escala humana que retrata la vida cotidiana cubana (el barrio, el portal, la bodega, el malecón, la guagua, la palma del patio) con calidez de color y legibilidad móvil. No es medieval, futurista ni de fantasía.

## 2. Reglas de cámara y escala (fijas)

- Vista 2D top-down oblicua 3/4, cuadrícula ortogonal; no isométrica en diamante.
- Tile base: 16×16 px fuente. Personaje: 16×32 px. Escalado entero (1×, 2×, 3×) con nearest-neighbor; nunca escalado fraccional ni suavizado.
- Pivote de personajes en los pies; profundidad por coordenada Y (sort por Y).
- Capas: suelo, suelo-superior, sombras, objetos bajos, entidades, oclusores altos, clima, UI.

## 3. Reglas de color

- Paleta de marca (8 tokens) + extensiones de escena (vegetación, arquitectura, noche) definidas en `VISUAL_STYLE_GUIDE.md` y en `brand/palettes/palette-tokens.json`.
- Sombras azul petróleo/violeta grisáceo, nunca negro puro salvo tinta de UI.
- Noche: paleta índigo con ventanas cálidas doradas; sin filtros pesados.
- Prohibido: neones, glassmorphism, degradados en cada tarjeta, bloom/blur global (doc 24 §11: sencillez e inmersión por contenido, no por efectos).

## 4. Reglas de dibujo pixel

- Trazo limpio «pixel-perfect»: sin píxeles sueltos, sin deformaciones, sin alias.
- Contornos de 1 px en color más oscuro del relleno (no negro universal).
- Texturas reconocibles: adoquín irregular, mosaico hidráulico, teja de barro, estuco; 3–5 variantes por material y bordes de transición (futuros lotes).
- Transiciones entre colores: dither en damero de 1–2 px, nunca degradados continuos.
- Sombreado simple: máximo dos tonos por material más un color de sombra proyectada.

## 5. Personajes

- Base 16×32, cabeza ~10 px de ancho, pivote en pies, sombra elíptica bajo los pies.
- Animaciones iniciales (doc 24 §5): idle (2 f), caminar (4 f × 4 direcciones), más interactuar, sentarse, cargar, teléfono, trabajar, dormir, daño y emotes (lotes siguientes).
- Personalización por capas (cuerpo/tono, pelo, ropa, calzado, accesorios) con palette-swap y piezas compartidas.
- Regla de integridad: cada spritesheet se entrega con atlas JSON y cada frame debe poder aislarse y usarse por separado.

## 6. Escenas e interiores

- Composición por chunks/distritos; edificios con base y parte superior para oclusión por Y.
- Interiores: planta legible, paredes recortadas, puertas, muebles con colisión, zonas de interacción. Interior privado instanciado, no fachadas por jugador (NC-039).
- Los exteriores atenúan o congelan durante la transición; sin blur global por frame.

## 7. Identidad ambiental

- Cuba se reconoce por: portales coloniales, mosaicos hidráulicos, adoquines, tejas, balcones, patios, bodegas, cafeterías, paradas, guaguas, almendrones, bicicletas y vegetación tropical — cada uno como pieza original del proyecto.
- Prohibido copiar sprites, mapas, interfaces o personajes de Stardew Valley, Sunflower Land o cualquier otra obra (doc 24 §1). Las referencias de composición y calidad se documentan, pero el dibujo siempre es original del pipeline.

## 8. Sencillez técnica (obligatoria)

- Efectos ligeros: lluvia en capas simples, noche por paleta/overlay, ventanas iluminadas como sprites, halo de farola como blend puntual.
- Presupuesto por asset: PNG pequeños, atlas comprimidos, carga por distrito visible.
- La atmósfera debe sobrevivir con los efectos desactivados: la escena bonita es la que queda debajo.

## 9. Pipeline por recurso (doc 24 §8, resumen operativo)

Brief → boceto en rejilla → sprite → limpieza → paleta → atlas+metadatos → catálogo → prueba de composición → prueba móvil → revisión de licencia → aprobación. Cada recurso entra en `assets/catalog/ASSET_CATALOG.json` con identificador, dimensiones, grid, estado, procedencia y licencia antes de considerarse utilizable.

## 10. Control de calidad por colección

1. Coherencia de estilo y paleta (hoja de contacto).
2. Proporciones y resolución exactas.
3. Transparencia correcta (sin fondos blancos).
4. Alineación de sprites y separabilidad de celdas.
5. Legibilidad a 16–24 px en HUD y teléfono.
6. Atlas válidos (frames dentro del lienzo, pivotes en pies).
7. Sin duplicados (hash MD5) ni archivos muertos.
8. Composición de prueba (tiles + personaje + clima sobre ciudad).
La auditoría automatizada de 1–7 está en `docs/art/QA_VISUAL_AUDIT.md`; la 8 en `assets/previews/`.


## Nota de reconstrucción (2026-12-04)

El requisito de sencillez móvil-first NO es permiso para dibujos planos sin
personalidad (orden del propietario). Estándar de las muestras maestras
(`assets/samples/`): siluetas reconocibles, agrupaciones de color intencionales,
sombras coherentes, detalles suficientes para identificar almendrones/Lada,
NPC distintos por silueta (no recolor), fachadas con portales, rejas, balcones
y tejas de tres épocas, clima con alfa real y escena legible debajo. Todo
recurso pasa el ciclo A-J y la escala 0-5 por 8 criterios (mínimo 4 por
criterio para aprobar; aprobación SOLO tras revisión humana).
