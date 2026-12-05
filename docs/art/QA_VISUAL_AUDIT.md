# Auditoría visual automatizada — NÉMESIS CUBA

**Fecha:** 2026-12-04 (reconstrucción, 2ª pasada) · **Herramienta:** `tools/art/audit_visual.py` (en el repo) · **Datos crudos:** `QA_VISUAL_AUDIT_DATA.json`

> Aviso (orden §18): la pasada anterior reportaba «0 incidencias» con pruebas que no cubrían los requisitos reales. La nueva herramienta sí detecta rutas rotas, fondos opacos no permitidos, atlas que mezclan acciones y catálogo desfasado, y corrigió lo detectado. La validación automática NO equivale a aprobación visual humana.

## Comprobaciones ejecutadas

1. Existencia del archivo en la ruta declarada.
2. Apertura PNG real (dimensiones medidas, no declaradas).
3. Dimensiones declaradas == dimensiones reales.
4. Modo RGBA/P con canal alfa en recursos con transparencia.
5. Tamaño de archivo por debajo de 400 KB.
6. Duplicados exactos por hash MD5.
7. Integridad de atlas: imagen existe, meta.size coincide y los frames están dentro del lienzo.
8. **NUEVA (2026-12-06): color de paleta rota** — píxeles magenta (255,0,255), el valor de fallback del pipeline al escalar caracteres fuera de paleta.

## Resultado

TODAS LAS COMPROBACIONES PASAN. Sin duplicados ni desajustes.

## Cobertura por familia

| Familia | Recursos |
|---|---|
| brand/logo | 28 |
| brand/logo-master | 11 |
| brand/material | 11 |
| brand/paleta | 1 |
| clima/ciclo-horario | 11 |
| clima/guia | 1 |
| clima/lluvia | 9 |
| clima/niebla | 4 |
| clima/preview | 2 |
| clima/viento | 2 |
| metadata/atlas | 33 |
| sprites/emotes | 4 |
| sprites/npc | 8 |
| sprites/player | 6 |
| sprites/player-layers | 34 |
| sprites/preview | 4 |
| sprites/vehiculos | 7 |
| tilesets/autotiles | 48 |
| tilesets/fachadas | 27 |
| tilesets/interiores | 20 |
| tilesets/preview | 8 |
| tilesets/props | 6 |
| tilesets/terrain | 12 |
| ui/component | 41 |
| ui/component-meta | 1 |
| ui/icon-app | 120 |
| ui/icon-edificio | 48 |
| ui/icon-estado | 44 |
| ui/icon-hud | 52 |
| ui/icon-master | 4 |
| ui/mockup | 12 |
| ui/phone | 5 |
| ui/preview | 5 |

## Limitaciones de esta auditoría

- La revisión estética humana (coherencia, proporciones, legibilidad subjetiva) queda en estado REVIEW_REQUIRED y requiere el ojo del titular.
- Las hojas de contacto (`assets/previews/`) son el soporte para esa revisión.
- La verificación en dispositivo móvil real (doc 24 §9, doc 47 §17) sigue pendiente de integración.


## Segunda pasada (reconstrucción 2026-12-04)

Hallazgos confirmados del propietario y su corrección:

| Incidencia detectada | Cantidad | Corregido |
|---|---|---|
| Rutas de autotile rotas (`../terrain/`) | 3 | Sí — `../../terrain/` |
| Animación que mezclaba 8 acciones (`player-acciones`) | 1 | Sí — 8 animaciones separadas |
| Rutas duplicadas en catálogo (mismo fichero, 2 registros) | 31 | Sí — 600 registros únicos con `categories` |
| Logo legado sin registrar | 1 | Sí — `BRD-LOGO-LEGACY-800` |
| Overlays de ciclo con bandas planas (degradado ausente) | 10 (5 grandes + tiles) | Sí — degradado suave con dithering, alfa 30-118 |
| Relámpago opaco plano (rectángulo blanco) | 1 | Sí — rayo ramificado con alfa 8-217, 2 frames |
| Lluvia con rayas gruesas | 2 mantos | Sí — trazos de 1 px con alfa 60-170 |
| Fachadas opacas sin alfa (permitido: llenan tile completo) | 25 | No aplica (política: muros de tile completo pueden ser opacos) |

Muestras maestras: además, revisión visual asistida (modelo de visión, ~10 rondas)
sobre personajes, vehículos, arquitectura, clima, UI y escenas, con corrección
iterativa. Pendiente: revisión humana del propietario (REVIEW_REQUIRED en todo).

## Tercera pasada (emblema seleccionado, 2026-12-06)

| Incidencia detectada | Cantidad | Corregido |
|---|---|---|
| Archivos del emblema añadidos por el titular sin registrar (`favicon.svg`, `nemesis-cuba-emblem-selected.svg`) | 2 | Sí — BRD-EMBLEM-MASTER-001/002 + 25 exportaciones rasterizadas registradas |
| App-icon 192 con esquinas poco redondeadas (alfa 1,3% < política 3% de `brand/logos/`) | 1 | Sí — radio 26% ⇒ alfa 5,7-5,8% |
| Favicon dedicado: sol/camino sin separación y tejado con interior hueco | 2 | Sí — 1 fila marfil de separación + tejado sólido (revisión VLM 2 rondas) |
| Hoja de contacto del emblema: solapes y etiquetas cortadas | 1ª versión | Sí — rejilla fija con canales de 64 px y etiquetas cortas |
| **NUEVA COMPROBACIÓN** de color de paleta rota (magenta del pipeline) añadida a la herramienta | — | detecta 2 defectos latentes de la entrega previa (ver abajo) |
| Exportaciones de vehículos (almendrón/Lada ×3 variantes ×4 tamaños, 24 archivos): `export()` no pasaba `PALV` ⇒ colores propios ('r','h','G2') transparentes en la base y **magenta** en los escalados | 24 | Sí — `export()` corregido con `pal=PALV`; regenerados y verificados |
| Escena del interior: el carácter 'O' no existía en PAL (huecos) y, sobre todo, la composición estaba invertida: suelo arriba (0-63), muro en 64-79 y muebles flotando en transparencia (40,5% del lienzo) | 1 escena | Sí — muro arriba (0-79) con puerta/ventana/cuadro, mosaico abajo (80-143), muebles apoyados; 0% alfa-0; VLM PASS |
| Hoja maestra de muestras: escala FRACCIONARIA (1,83×) en los paneles fragmentaba el pixel art | 14 paneles | Sí — `panel()` ahora escala solo a enteros ≥1× (NEAREST); VLM PASS |

**Estado tras la pasada (emblema + NPCs + defectos latentes):** catálogo 840 registros /
840 rutas únicas / declarado 840; 0 incidencias (incluida la nueva comprobación de
magenta). Nueva cobertura: `brand/emblem` (25), `brand/emblem-master` (2) y
`samples/personajes` pasa de 38 a 58 (NPCs médico y chofer del §7.2, con motor
extendido: bata médica, gafas, insignia de gorra, mochila con masa visible y cola de
caballo más legible). Catálogo `.md` regenerado desde el JSON con
`tools/art/gen_catalog_md.py`. Auditoría completa:
`docs/art/AUDIT_COMPLETO_2026-12-06.md`.
