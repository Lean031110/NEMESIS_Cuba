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
| walk (4 direcciones) | 4 c/u | listo: 4 fases (contacto 0/2, paso 1/3), pie alzado sin huecos |
| right | espejo de left | listo |

Acciones adicionales (en `assets/sprites/player/player-acciones*`): interactuar (2 f), sentado (frente y lateral), usar teléfono (2 f), trabajar (2 f), dormir (1 f, en cama), daño (2 f) y cargar (2 f). **Carga en movimiento por 4 direcciones**: `player-cargando-sheet.png` + atlas con `player-cargando-walk-*`. Zancada pulida (2026-12-04): frontal sin huecos (pie alzado pegado a la pierna, zapato en fila 27) y perfil de 4 fases reales (contacto/paso) con rebote de cuerpo y talón trasero alzado.

Emotes (doc 24 §5): 8 burbujas 16×16 en `assets/sprites/emotes/` (exclamación, interrogación, corazón, zzz, enojo, gota, música, estrella) con atlas propio.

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

`npc-vendedor`, `npc-estudiante`, `npc-trabajador`, `npc-medico`, `npc-chofer`: mismo doll con palette-swap (camisa/sombra de camisa). Sirven para poblar el primer distrito mientras llega la personalización por capas completa (calzado y accesorios pendientes).

## 5b. Personalización por capas (lote 2 de la rama)

Hojas alineadas sobre la misma rejilla 6×4 del muñeco, componibles en runtime sin multiplicar archivos:

- `assets/sprites/player/player-base-*` — cuerpo sin pelo (face/torso/brazos/piernas).
- `player-pelo-{corto, rizado, largo, rapado}-*` — capa de pelo (4 estilos).
- `player-camisa-{crema, coral, anil, ocre}-*` — capa de camisa (4 colores).
- `player-pantalon-{azul, kaki}-*` — capa de pantalón (2 colores).

Regla de composición: base + pelo + camisa + pantalón por frame correspondiente (los nombres de frame coinciden por dirección y pose). Prueba de composición: `assets/previews/comp-test-capas-personaje.png` y `comp-test-capas-completas.png`.

Capas de cierre: `player-calzado-{negro, blanco}-*` (sólo zapatos) y accesorios `player-gorra-*` (cubre el pelo), `player-mochila-*` (petate + tirantes), **`player-sombrero-*`** (ala ancha de paja) y **`player-baston-*`** (caña con puño al costado). Pila completa: base + pelo + camisa + pantalón + calzado + accesorio. Pendiente: variantes de accesorio según diseño de juego.

## 5c. Vehículos del mundo (lote 2 de la rama)

`assets/sprites/vehiculos/`: guagua (48×24), almendrón, moto, bici y triciclo (24×12/16) en vista lateral; hoja combinada + atlas `vehiculos-atlas.json`; `right` = espejo de `left`. Colisión y radio de interacción a definir con el agente técnico.

## 6. Personalización futura (regla)

Capas independientes del mismo doll (cuerpo/tono, pelo, camisa, pantalón, calzado, accesorio) exportadas como sheets alineadas por rejilla idéntica, para componer en runtime sin multiplicar combinaciones en disco (doc 24 §5).

## 7. Control de calidad por sheet

1. Todas las celdas con las mismas dimensiones exactas (16×32).
2. Ningún frame con fondo opaco accidental.
3. Alineación de pies entre poses (los pies no «saltan» entre frames en reposo).
4. Frames separables: el atlas lista cada frame con coordenadas verificadas (auditoría automática).
5. Right = espejo exacto de left (hash del mirror).
6. Animación fluida a 8 fps sin desgarres (revisión en hoja de contacto y en juego tras integración).
