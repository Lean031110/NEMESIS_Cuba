# Guía de identidad de marca — NÉMESIS CUBA

**Estado:** criterio de marca aprobado; especificación documental.  
**Corte:** 2026-12-28.  
**Alcance:** emblema, color de marca, usos digitales y límites de consistencia.  
**Relación:** complementa VIS-001 (prefabs y activos del mundo) y VIS-002 (proyección pixel art). No sustituye los tokens de UI de `packages/design-system/`.

## 1. Emblema

El concepto oficial elegido es una **palma cubana centrada con el sol detrás**. Debe funcionar como símbolo simple y reconocible a tamaños pequeños. No añadir letras, monograma «NC», corona, escudo, mascotas, texto dentro del símbolo ni marcas secundarias.

El emblema es una pieza de identidad de marca, no un prefab ni una textura de gameplay. No repetirlo como decoración urbana ni convertirlo en un logo por provincia, municipio, módulo, evento o agente. Cualquier reinterpretación geométrica, redibujo o variante requiere una nueva decisión expresa del propietario.

## 2. Lenguaje visual y paleta

La marca debe comunicar vida cotidiana cubana, continuidad del mundo y comunidad, con una estética pixel art ligera y una identidad propia. El concepto puede combinar palma, luz solar y referencias caribeñas sin copiar recursos identificables de otros juegos o ciudades.

| Token de marca | Hex | Uso |
|---|---|---|
| `deep` | `#0d2f38` | Fondo principal y contorno |
| `teal` | `#12606b` | Profundidad y paneles |
| `sea` | `#1f7f8a` | Agua y acentos informativos |
| `gold` | `#e3b04b` | Luz, aro y separadores |
| `sun` | `#f2c14e` | Sol y cifras destacadas |
| `cream` | `#f6ead2` | Texto y arquitectura |
| `coral` | `#d1603f` | Acentos cálidos y llamadas a la acción |
| `ink` | `#08181d` | Sombras y texto sobre claro |

Estos valores reproducen la paleta canónica de [`brand/BRAND.md`](../../brand/BRAND.md); este documento no introduce un segundo sistema de color. La paleta de marca no sustituye `packages/design-system/tokens.css`. Los controles React, el HUD DOM y las aplicaciones usan el sistema de diseño compartido; el renderer y los assets tienen contratos de color propios.

## 3. Reglas de uso

1. Mantener el emblema legible, proporcionado y nítido; usar nearest-neighbor al escalar pixel art.
2. No introducir tipografía, iniciales ni leyendas dentro del símbolo.
3. No copiar logos, sprites, mapas, iconos o UI de TheoTown, Stardew Valley, Sunflower Land u otras obras.
4. No presentar propuestas generadas, mockups o assets de ramas abiertas como archivos oficiales integrados.
5. Las versiones para favicon, app icon, redes sociales y README deben reutilizar el mismo emblema aprobado; no crear símbolos incompatibles.
6. Los assets visuales distribuidos deben tener procedencia, licencia, titular y estado de aprobación registrados. La generación técnica o la disponibilidad gratuita no equivalen a permiso de redistribución.

## 4. Estado de los archivos gráficos

Esta reconciliación documental no incorpora los PNG/SVG ni modifica los recursos de producción de PR #144. La especificación de archivos y el paquete gráfico de esa PR permanecen en su rama de origen hasta una revisión separada de sus cambios no documentales, procedencia, tamaños, transparencia y gates de distribución. Por tanto, este documento fija el criterio de marca, pero **no afirma que los binarios de marca de esa PR estén integrados en main**.

## 5. Fuentes

- [VIS-001 — Activos del mundo y reglas visuales de viviendas](../architecture/WORLD_ASSET_AND_HOUSING_VISUAL_RULES.md).
- [VIS-002 — Dirección de arte isométrica pixel art](ISOMETRIC_PIXEL_ART_DIRECTION.md).
- [CURRENT_STATUS](../status/CURRENT_STATUS.md) para el estado de integración y publicación.
