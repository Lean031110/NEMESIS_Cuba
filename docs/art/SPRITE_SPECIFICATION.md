# Especificación de sprites — NÉMESIS CUBA

**Estado:** vigente para el lote actual. Define cómo se producen, nombran, exportan y integran los sprites de personajes y props con Phaser 4.

## 1. Dimensiones y anclas

| Tipo | Tamaño fuente | Pivote | Notas |
|---|---|---|---|
| Personaje | 16×32 | (0.5, 1.0) pies | base top-down 3/4 |
| Prop pequeño (palma) | 16×32 | base | oclusión por Y |
| Icono/glifo | 12×12 | centro | ver VISUAL_STYLE_GUIDE §3 |
| Tile de suelo | 16×16 | esquina | encaje sin costura |

- La sombra del personaje es parte del frame: elipse alfa bajo los pies (2 filas, alfa 70/45). Alternativa técnica: sprite separado de sombra si el equipo prefiere (documentar la elección).
- Escalado entero en juego (2× típico en móvil: sprite visible 32×64).

## 2. Animaciones del lote actual

| Animación | Frames | Estado |
|---|---|---|
| idle (4 direcciones) | 2 c/u (respiración) | listo |
| walk (4 direcciones) | 4 c/u | listo (starter; pulir zancada en siguiente lote) |
| right | espejo de left | listo |

Pendientes por documento 24 §5: interactuar, sentarse, cargar, usar teléfono, trabajar, dormir, daño y emotes.

## 3. Spritesheet y atlas

- Sheet: 6×4 celdas (96×128): columnas `idle-0, idle-1, walk-0..3`; filas `down, up, left, right`.
- Atlas: JSON de frames estilo Phaser (`frame`, `rotated`, `trimmed`, `pivot`) + bloque `animations` con las secuencias listas (`player-walk-down`, etc.).
- Archivos: `assets/sprites/<nombre>/<nombre>-sheet.png` y `<nombre>-atlas.json` juntos; el atlas referencia la imagen por nombre relativo.

## 4. Ejemplo de consumo (Phaser 4)

```ts
this.load.atlas("player", "assets/sprites/player/player-sheet.png",
  "assets/sprites/player/player-atlas.json");
// animación: player-walk-down (4 frames, 8 fps sugerido; ajuste tras benchmark)
```

- Renderizado nearest-neighbor: `pixelArt: true` en la configuración de Phaser.
- Pivote en pies: al colocar en el mundo, Y del sprite = Y de celda del suelo; sort por Y con los oclusores.

## 5. Bases NPC

`npc-vendedor`, `npc-estudiante`, `npc-trabajador`: mismo doll con palette-swap (camisa/sombra de camisa). Sirven para poblar el primer distrito mientras llega la personalización por capas (cabello, ropa, calzado, accesorios) del lote 3 completo.

## 6. Personalización futura (regla)

Capas independientes del mismo doll (cuerpo/tono, pelo, camisa, pantalón, calzado, accesorio) exportadas como sheets alineadas por rejilla idéntica, para componer en runtime sin multiplicar combinaciones en disco (doc 24 §5).

## 7. Control de calidad por sheet

1. Todas las celdas con las mismas dimensiones exactas (16×32).
2. Ningún frame con fondo opaco accidental.
3. Alineación de pies entre poses (los pies no «saltan» entre frames en reposo).
4. Frames separables: el atlas lista cada frame con coordenadas verificadas (auditoría automática).
5. Right = espejo exacto de left (hash del mirror).
6. Animación fluida a 8 fps sin desgarres (revisión en hoja de contacto y en juego tras integración).
