# Auditoría visual automatizada — NÉMESIS CUBA

**Herramienta:** `tools/art/audit_visual.py` (v2) · **Datos crudos por archivo:** `docs/art/QA_VISUAL_AUDIT_DATA.json` · **Pruebas de la herramienta:** `tools/art/test_audit_visual.py` · **Regenerado:** 2026-12-06 (America/Havana)

> Aviso (revisión del titular, 2026-12-05): la versión anterior de esta
> auditoría afirmaba comprobaciones que en realidad no ejecutaba y reportaba
> «0 incidencias» sin evidencia por archivo. La v2 implementa cada
> comprobación, las demuestra con pruebas automatizadas, guarda evidencia
> por archivo (dimensiones, alfa, tamaño, hash, comprobaciones y resultado)
> con rutas RELATIVAS y sin marcas de tiempo (reproducible), y es la que
> detectó las incidencias corregidas en la pasada del 2026-12-05.
> La validación automática NO equivale a revisión visual humana: 0 recursos
> APPROVED; el veredicto estético pertenece al titular.

## Comprobaciones ejecutadas (todas reales; cada una demostrada en las pruebas)

1. Existencia y legibilidad de todos los recursos registrados (PNG/GIF/ICO con Pillow; JSON parseado; SVG parseado como XML).
2. Dimensiones físicas reales frente a las declaradas en el catálogo.
3. Integridad de atlas: imagen existe, `meta.size` == tamaño real, todos los frames dentro del lienzo, tamaño uniforme de frame y cruce con `frame_dimensions`/`frame_count` del catálogo.
4. Tamaño de archivo por debajo de 400 KB (política documentada).
5. Duplicados por contenido: SHA-256 calculado sobre los bytes de TODOS los archivos registrados — PNG, GIF, ICO, SVG y JSON (ampliación de la tercera revisión: antes la rama .json no calculaba hash y quedaba fuera de la detección). Excepciones de alias declaradas y verificadas.
6. IDs únicos, rutas únicas, existencia de todos los archivos y `total_recursos` == registros reales.
7. Detección de píxeles magenta (255,0,255 con alfa>0) — color de fallback de paleta rota del pipeline.
8. Transparencia según la FUNCIÓN de cada familia (tabla `POLITICA_ALFA` por categoría en la herramienta; una categoría sin política es incidencia: ninguna familia nueva queda excluida por error).
9. Animaciones que mezclan acciones y rutas de autotiles.
10. Archivos en disco sin registrar (con excepciones de política: `assets/previews/`, `assets/samples/hojas-contacto/`, el propio catálogo).
11. Integridad del catálogo: `contenido_sha256` declarado == hash canónico de los registros actuales (ampliación de la tercera revisión: detecta ediciones manuales de registros sin actualizar el hash, sin pasar por `catalog_io.guardar`).

Semántica honesta por archivo: una comprobación que no se ejecutó se marca «na» y una que se ejecutó y pasó «ok»; nunca se afirma «ok» sin haber ejecutado (corrección de la tercera revisión: antes «duplicados» se inicializaba a «ok» aunque el formato nunca se hasheara).

## Resultado de la ejecución actual

- **Resultado:** **PASS** — 0 incidencias
- **Catálogo:** 844 registros / 844 rutas únicas / declarado 844 · 44 familias.
- **Estados:** CONCEPT 4 · IMPLEMENTATION_READY 560 · REVIEW_REQUIRED 280 — 0 APPROVED (la aprobación solo la otorga el titular).
- **Significado de IMPLEMENTATION_READY:** preparado TÉCNICAMENTE (generado, registrado y verificado automáticamente); NO implica aprobación visual del titular (ver `significado_estados` del catálogo).
- **Excepciones de duplicado declaradas:** 1 — `brand/logos/favicon.svg` alias de `brand/logos/nemesis-cuba-emblem-selected.svg` (hashes verificados)

## Evidencia por archivo

`QA_VISUAL_AUDIT_DATA.json` conserva, para CADA uno de los 844 recursos:
dimensiones reales y declaradas, estadísticas de alfa (cero/opaco/semitransparente %),
tamaño en bytes, SHA-256, píxeles magenta, política de alfa aplicada, resultado de
cada comprobación (ok/na/fail) y veredicto PASS/FAIL del archivo. Rutas relativas,
sin marcas de tiempo: dos ejecuciones sobre el mismo árbol producen el mismo archivo.

## Incidencias detectadas y corregidas por esta auditoría (pasada correctiva 2026-12-05)

| Incidencia detectada por la v2 | Cantidad | Corrección |
|---|---|---|
| Dimensiones declaradas/reales falsas en las hojas de lluvia (192×64 / 32×8 provenientes de la biblioteca vieja) | 3 | Esquema v2 con `dimensions` físicas + `frame_dimensions`/`frame_count`/`logical_dimensions` (lluvia 1440×640 = 4 frames de 360×640; salpicadura 64×16 = 4 frames de 16×16) |
| `relampago-atlas.json` existía en disco sin registro en catálogo | 1 | Registrado como CLM-REL-ATLAS |
| Duplicado exacto `favicon.svg` == `nemesis-cuba-emblem-selected.svg` (hallazgo del titular) | 1 | Declarado como ALIAS intencional justificado (`tools/art/audit_exceptions.json` + `alias_de` en el registro); la auditoría vigila la sincronización de las copias |
| Bloques heredados `checks`/`real_dimensions` afirmaban `dims_ok: true` en registros falsos | 1192 campos | Eliminados (esquema v2: el catálogo declara; la evidencia medida vive en QA_VISUAL_AUDIT_DATA.json) |

## Cobertura por familia (del catálogo, sin exclusiones silenciosas)

| Familia | Recursos |
|---|---|
| brand/emblem | 25 |
| brand/emblem-master | 2 |
| brand/logo | 28 |
| brand/logo-legacy | 1 |
| brand/logo-master | 11 |
| brand/material | 11 |
| brand/paleta | 1 |
| clima/ciclo-horario | 11 |
| clima/guia | 1 |
| clima/lluvia | 11 |
| clima/niebla | 4 |
| clima/preview | 2 |
| clima/viento | 2 |
| metadata/atlas | 2 |
| samples/arquitectura | 45 |
| samples/clima | 7 |
| samples/escenas | 11 |
| samples/hojas-contacto | 1 |
| samples/identidad | 61 |
| samples/personajes | 59 |
| samples/ui | 2 |
| samples/vehiculos | 29 |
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
| ui/preview | 6 |
| **Total** | **844** |

## Pruebas automatizadas de la herramienta

`python3 tools/art/test_audit_visual.py` (última ejecución: todas PASS) y 
`python3 tools/art/test_catalog_io.py` (última ejecución: todas PASS). Demuestran
que la auditoría detecta, como mínimo: archivo inexistente, dimensión declarada
incorrecta, archivo > 400 KB, ID duplicado, ruta duplicada, hash duplicado, 
dos JSON idénticos en rutas distintas (ampliación de la tercera revisión),
registro editado a mano sin actualizar `contenido_sha256` (integridad del
catálogo), atlas inconsistente (`meta.size` y frames fuera de lienzo), píxel
magenta, campos de frame inconsistentes (regresión de lluvia) y alias
desincronizado; además: el árbol de control sano pasa con 0 incidencias, el
JSON de resultados no contiene rutas absolutas del agente y un archivo
ausente deja sus comprobaciones no ejecutadas en «na» (nunca «ok»).

## Limitaciones declaradas

- ICO multirresolución y SVG en unidades de rejilla («grid») no son comparables píxel a píxel con una dimensión declarada única; se verifica lo comparable (viewBox cuando se declara).
- La revisión estética humana (coherencia, proporciones, legibilidad subjetiva) sigue siendo REVIEW_REQUIRED y bloquea escalar producción y sustituir la biblioteca anterior.
- La verificación en dispositivo móvil real (doc 24 §9, doc 47 §17) sigue pendiente de integración.
- Las hojas de contacto (`assets/previews/`, `assets/samples/hojas-contacto/`) están exentas de registro por política y son el soporte de la revisión humana.

## Historial de pasadas

- **2ª pasada (2026-12-04, reconstrucción):** rutas de autotile rotas (3), atlas que mezclaba 8 acciones (1), 31 rutas duplicadas en catálogo, logo legado sin registrar (1), overlays de ciclo con bandas planas y relámpago opaco — todo corregido; catálogo depurado a registros únicos con `categories`.
- **3ª pasada (2026-12-05, emblema + NPCs):** 2 SVG del emblema añadidos por el titular sin registrar (registrados), app-icon 192 con esquinas poco redondeadas, favicon 16 con sol/camino sin separación, hoja de contacto del emblema con solapes, 24 exportaciones de vehículos con colores fuera de paleta (magenta), escena del interior con composición invertida, hoja maestra con escala fraccionaria — todo corregido.
- **4ª pasada (2026-12-05, correctiva, esta):** reconstrucción de la herramienta de auditoría (v2) con las comprobaciones reales, pruebas automatizadas, corrección de dimensiones de lluvia, registro del atlas del relámpago, alias del favicon declarado, versionado centralizado del catálogo y reconciliación documental. Detalle en `docs/art/AUDIT_COMPLETO_2026-12-05.md`.
- **5ª pasada (2026-12-05, tercera revisión del titular):** hashing SHA-256 de TODOS los formatos registrados (JSON incluido) en la detección de duplicados, «na» honesto en comprobaciones no ejecutadas, nueva comprobación de integridad del catálogo (`contenido_sha256`), `catalog_io.guardar()` escribe también cambios de metadatos, `hoy_habana()` sin fallback silencioso a UTC, pruebas `test_catalog_io.py`, maquetación dinámica verificada de la hoja 4× de personajes, hoja de detalle del interior (6 muebles verificados en la escena), paquete de revisión de vehículos existentes y hoja maestra histórica retirada del punto de entrada. Detalle en `docs/art/AUDIT_COMPLETO_2026-12-05.md` §10.
