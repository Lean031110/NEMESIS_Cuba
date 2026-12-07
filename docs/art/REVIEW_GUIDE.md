# Guía de revisión humana — PR #2 (lote visual) NÉMESIS CUBA

**Para:** el titular (revisión visual que la auditoría automática no puede hacer).
**Punto de partida:** [`assets/samples/hojas-contacto/hoja-maestra-muestras.png`](../../assets/samples/hojas-contacto/hoja-maestra-muestras.png) — hoja maestra VIGENTE: 14 paneles que agrupan las **10 muestras maestras** del ciclo A-J (identidad = 3 conceptos, personajes = jugador + 4 NPC, vehículos = almendrón y Lada en un panel compartido, más arquitectura, escena, interfaz y clima). Después, revisar en este orden:

> **Hoja histórica retirada del punto de entrada (corrección de la tercera
> revisión, 2026-12-05):** la antigua
> [`assets/previews/hoja-maestra-revision.png`](../../assets/previews/hoja-maestra-revision.png)
> («629 recursos · lotes 1-7 · 0 incidencias QA») es material HISTÓRICO
> OBSOLETO de la primera pasada: sus cifras y su marco QA no representan el
> estado actual (844 recursos, auditoría v2 ampliada). Se conserva solo como registro
> del punto de partida; NO es material vigente de revisión.
>
> Los conceptos A/B/C que aparecen en la hoja maestra vigente son material
> histórico de comparación: el emblema VIGENTE es el ELEGIDO por usted y se
> revisa en su hoja propia (§1 de esta guía).

## 1. Identidad — EMBLEMA ELEGIDO POR EL TITULAR (prioridad 1)

**Material obligatorio:** [`assets/previews/hoja-emblema-seleccionado.png`](../../assets/previews/hoja-emblema-seleccionado.png)

| Hoja / archivo | Qué revisar |
|---|---|
| `hoja-emblema-seleccionado.png` (material obligatorio) | **el emblema elegido por usted**: la **casa** que enmarca **fachadas del barrio**, el **sol naciente** y el **camino compartido**; lectura correcta a 256 px sobre los tres fondos (damero = transparencia real, marfil, petróleo); legibilidad de la escala real 16→256 px sobre damero; variantes mono marfil/petróleo con mitad sólida (contraste) y mitad damero (transparencia); PWA 192/512 (a 120 px) y maskable opaco por diseño |
| `brand/logos/nemesis-cuba-emblem-selected.svg` | el maestro vectorial que USTED eligió (no se sustituye) |
| `assets/samples/personajes/comp-test-diferenciacion-x4.png` | presentación 4× de los 5 personajes (ver §3) |
| `assets/previews/logo-system-sheet.png` · `assets/previews/brand-material-sheet.png` | el sistema del logotipo anterior y el material de marketing — **material de referencia histórica** del concepto anterior (sol + arcada + palma + aro dorado), NO el emblema vigente |

Criterios sobre el emblema elegido: petróleo `#06384b` · marfil `#f7ecd7` · naranja `#f07832`;
NÉMESIS sin deformar; la silueta debe leerse «casa + fachadas + sol naciente + camino
compartido» incluso a 16-32 px.

> Observación conocida (retroalimentación de la revisión visual asistida, pendiente de
> SU decisión): en el maestro SVG, el **camino** es el elemento menos legible — a ciertos
> tamaños se lee casi como un **skyline abstracto**. Si decide retocarlo, el maestro SVG
> es la fuente única y las exportaciones se regeneran con `tools/art/gen_emblema_exports.py`.
> Cualquier propuesta alternativa se presentaría como **variante opcional separada**,
> nunca como sustitución del emblema elegido.

> El favicon vectorial del sitio (`brand/logos/favicon.svg`) es una copia exacta del
> maestro (alias intencional declarado en `tools/art/audit_exceptions.json`).

> **Propuestas opcionales del camino (tercera revisión, pendientes de SU decisión):**
> `assets/previews/variantes-camino/hoja-variantes-camino.png` compara el maestro vigente
> con dos variantes separadas que hacen más evidente el camino compartido — V1 camino
> central en perspectiva hacia el sol (con línea discontinua) y V2 camino serpenteante
> que baja al barrio. Son PROPUESTAS: no sustituyen al maestro, no generan exportaciones
> y su decisión es exclusivamente suya. El maestro permanece intacto (SHA-256 verificado).
>
> **Tercera variante (sesión de consolidación, pendiente de SU decisión):**
> `assets/previews/variantes-camino/hoja-comparativa-camino-v3.png` reúne el maestro,
> V1, V2 y la nueva V3 en una sola hoja comparativa (256 px sobre damero/marfil/petróleo
> y escalas reales 48/32/16): V3 «camino de doble borde» — cinta naranja hacia el sol
> con dos líneas de borde paralelas marfil por dentro de la superficie (legibles ante
> cualquier fondo), boca ancha en el borde inferior (entrada al barrio) y corte de
> horizonte plano junto al sol (sin cono). `variante-3-camino-doble-borde.svg` +
> `tools/art/gen_variante_camino_v3.py` (idempotente, verifica el SHA del maestro).
> La hoja antigua a 240 px se conserva como referencia histórica; la nueva a 256 px es
> la comparación vigente. SIGUE siendo una propuesta: nada sustituye al maestro.

## 2. Iconos (66 glifos)

| Hoja | Qué revisar |
|---|---|
| `sheet-icons-apps.png` | 30 apps: símbolo reconocible sin etiqueta; tiles alternando teal/sea; acentos por categoría |
| `sheet-icons-hud.png` | 13 HUD: color semántico correcto (salud coral, energía gold, dinero gold) |
| `sheet-icons-estado.png` | 11 estados: forma inequívoca además del color (doc 47 §2.2) |
| `sheet-icons-edificio.png` | 12 edificios: símbolo + fachada legibles |

## 3. Personajes

| Hoja / prueba | Qué revisar |
|---|---|
| `assets/samples/personajes/comp-test-diferenciacion-x4.png` | **prueba anti-recolor legible** (escalado entero 4×, sobre damero): los 5 personajes — jugador, vendedor, estudiante, médico, chofer — con sus 3 poses; personas distintas por silueta, ropa, pelo, proporciones y accesorios (nunca el mismo muñeco recoloreado) |
| `sheet-sprites-personajes.png` | jugador + NPCs a tamaño de producción; pies alineados |
| `comp-test-capas-completas.png` | pila base+pelo+camisa+pantalón+calzado+gorra/mochila/sombrero/bastón sin desalineación |
| `sheet-cargando.png` | carga en 4 direcciones: caja al frente/espalda/hombro según vista |

(La hoja original sin escalar, `comp-test-diferenciacion.png` 72×190, se conserva
en el mismo directorio para verificación a escala 1×.)

Criterios: zancada de 4 fases (contacto/paso) sin zapatos flotantes; transparencia limpia; pivote en pies (0.5, 1.0).

> Orden del propietario (2026-12-04): la reutilización de una base técnica está permitida, pero NO produce personajes prácticamente idénticos. Cada NPC debe reconocerse sin depender del color de la ropa. La instrucción anterior de «mismo muñeco con paletas distintas» queda SUPERADA.

## 4. Mundo

| Hoja / prueba | Qué revisar |
|---|---|
| `sheet-fachadas.png` | 6 colores × piezas + esquina/tejado-esquina/balcón: encaje modular |
| `sheet-autotile-{cesped-patio,cesped-adoquin,agua-cesped}.png` | 16 piezas por máscara (N/E/S/W): bordes con dither, máscara 15 = charco |
| `comp-test-fachadas-calle.png` | calle completa: tejado + 2 plantas + guagua + farola + jugador |
| `comp-test-manzana.png` | manzana con esquinas, balcones y colores nuevos |
| `comp-test-cafeteria.png` | interior: mosaico + mostrador + vitrina + mesas + balanza + jugador con emote |
| `hoja-detalle-interior.png` | **hoja de detalle del interior de vivienda** (nueva, tercera revisión): los 6 muebles clave — sofá, TV antigua, mecedora, refrigerador, cocina de gas, olla de presión — etiquetados con escalado entero 4× y presencia verificada en la escena `interior-vivienda-176x144.png` |
| `hoja-revision-vehiculos.png` | **paquete de revisión de vehículos existentes** (nueva, tercera revisión): almendrón y Lada con variantes, dimensiones, sombras y metadatos de colisión — material de revisión, no producción nueva |

## 5. Clima y ciclo horario

| Prueba | Qué revisar |
|---|---|
| `comp-test-ciclo-horario.png` | la misma calle en amanecer/día/atardecer/noche + noche con lluvia: overlays ligeros (la escena sigue legible debajo; doc 24 §11) |
| `comp-test-niebla.png` | niebla densa sin ocultar la arquitectura |

## 6. Mockups (12)

`assets/ui/mockups/` — revisar coherencia con el doc 47 (estados honestos, sin funciones no aprobadas, sin cifras inventadas) y que usen exclusivamente el kit entregado (9-slice, iconos, tipografía de píxeles propia).

## Checklist de aceptación visual (15 puntos)

1. Estilo «Costumbrismo Pixel Caribeño» sin mezcla de estilos foráneos.
2. Paleta de marca en todos los recursos (sin colores huérfanos).
3. Contornos de 1 px consistentes (no negro universal).
4. Escalado entero (sin medias escalas ni suavizado).
5. Transparencia limpia (sin fondos blancos residuales).
6. Alineación de rejilla 16×16 en tiles/sprites.
7. Pivote en pies y sombra bajo el personaje.
8. Legibilidad a 16-24 px de iconos.
9. Animaciones sin desgarres entre frames.
10. Autotiles con transiciones en dither.
11. Fachadas componibles (cornisa/tejado/encaje).
12. Overlays de clima ligeros (escena legible).
13. Mockups fieles al doc 47 sin funciones no aprobadas.
14. Sin cifras económicas inventadas (etiquetas «CUP (PRUEBA)»).
15. Ningún recurso de terceros (todo generado por código propio).

**Veredicto a registrar:** APPROVED / REQUEST_CHANGES por familia, en la PR #2. La validación en Android real queda para la integración del agente técnico.
