# ART_DIRECTION — NÉMESIS CUBA

Dirección aprobada: **Costumbrismo Pixel Caribeño** (documento 24). Proyección 2D
top-down oblicua 3/4, cuadrícula ortogonal, sin diamante isométrico. Tile fuente
16×16; personaje 16×24 (compatible con `packages/domain/src/avatarSprite.ts`).
Nearest-neighbor, escalado entero, pivote en los pies y profundidad por Y.

## Paleta

Turquesa y azul profundo; verdes tropicales moderados; crema, coral, ocre y
terracota; añil y rosa colonial; sombras azul petróleo y violeta grisáceo;
acentos vino y oro envejecido. Sin antialiasing, bloom, blur ni shaders pesados.
Optimizado para teléfonos modestos.

## Biblioteca producida (2026-12-23)

| Familia | Archivo | Formato | Estado |
|---|---|---|---|
| Terrenos | `assets/generated/tilesets/caribbean-terrain-v002.png` + JSON | 15 materiales, 16×16, 4 centros sin costuras y 16 máscaras de borde por material | Integrado en `drawTerritoryScene` |
| Props y vegetación | `assets/generated/props/urban-props-v002.png` + JSON | 32 props, celdas 32×48, ancla, huella y categoría | Parcialmente integrado (7 de 32 frames con consumidor) |
| Edificios y viviendas | `assets/generated/buildings/community-prefabs-v002.png` + JSON | 23 prefabs 64×64: 15 arquetipos y 8 diseños de vivienda (5 categorías VIS-001 + repartida, portal y escalonada) | Parcialmente integrado (7 de 23 prefabs con consumidor) |
| Ciudadanos | `assets/generated/characters/citizens-atlas-v002.png` + JSON | 8 apariencias del catálogo real, 16×24, 24 columnas de animación | Integrado |
| Vehículos | `assets/generated/vehicles/vehicles-v001.png` + JSON | 8 vehículos × 4 orientaciones, 32×32 | Integrado (almendrón en decoración) |
| Interiores | `assets/generated/interiors/furniture-atlas-v001.png` + JSON | 24 muebles, 32×32, zona y colisión | Preparado |
| Efectos | `assets/generated/effects/ambient-fx-v001.png` + JSON | 16 efectos 16×16 | Preparado |
| Iconografía | `assets/generated/ui/icons-v001.png` + JSON | 32 iconos 16×16, sin texto | Preparado |

Reglas de representación:

- Los edificios y servicios usan un prefab compartido por arquetipo en todo el
  país (VIS-001). No hay fachadas provinciales.
- Las viviendas usan una fachada común por categoría (`ECONOMY`, `STANDARD`,
  `FAMILY`, `UPPER`, `LUXURY`).
- Los perfiles `INLAND` y `COASTAL` usan el mismo catálogo de estructuras; el
  litoral solo añade agua, arena, orilla y elementos costeros donde la geografía
  lo justifica.
- Los rótulos variables son texto de Phaser/DOM, nunca píxeles dentro de la
  fachada.
- Los iconos PNG no sustituyen al sistema de diseño React
  (`packages/design-system/`); su integración en pantallas queda pendiente.

Los SVG de la primera tanda (`*-v001.svg`) se conservan sin cambios como
legado en `draft`.
