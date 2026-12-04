# Guía de revisión humana — PR #2 (lote visual) NÉMESIS CUBA

**Para:** el titular (revisión visual que la auditoría automática no puede hacer).
**Punto de partida único:** [`assets/previews/hoja-maestra-revision.png`](../../assets/previews/hoja-maestra-revision.png) — muestra curada de las cinco familias. Después, revisar en este orden:

## 1. Identidad

| Hoja | Qué revisar |
|---|---|
| `hoja-maestra-revision.png` (sección IDENTIDAD) | lectura del concepto: sol + arcada + palma + aro dorado; proporciones del lockup horizontal |
| `assets/previews/logo-system-sheet.png` | variantes oscura/clara/monocromas sobre sus fondos; área de respeto |
| `assets/previews/brand-material-sheet.png` | portada/banner/story: ¿«sólo por la captura se reconoce Cuba»? |

Criterios: legibilidad del isotipo a 16 px; NÉMESIS sin deformar; CUBA en ribbon coral; sin neones fuera de paleta.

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
| `sheet-sprites-personajes.png` | jugador + NPCs: **personas distintas** por silueta, ropa, pelo, proporciones y accesorios (nunca el mismo muñeco recoloreado); pies alineados |
| `comp-test-capas-completas.png` | pila base+pelo+camisa+pantalón+calzado+gorra/mochila/sombrero/bastón sin desalineación |
| `sheet-cargando.png` | carga en 4 direcciones: caja al frente/espalda/hombro según vista |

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
