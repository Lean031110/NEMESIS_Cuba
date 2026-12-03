# Auditoría visual automatizada — NÉMESIS CUBA

**Fecha:** 2026-12-04 · **Recursos auditados:** 399 · **Incidencias:** 0

## Comprobaciones ejecutadas

1. Existencia del archivo en la ruta declarada.
2. Apertura PNG real (dimensiones medidas, no declaradas).
3. Dimensiones declaradas == dimensiones reales.
4. Modo RGBA/P con canal alfa en recursos con transparencia.
5. Tamaño de archivo por debajo de 400 KB.
6. Duplicados exactos por hash MD5.
7. Integridad de atlas: imagen existe, meta.size coincide y los frames están dentro del lienzo.

## Resultado

TODAS LAS COMPROBACIONES PASAN. Sin duplicados ni desajustes.

## Cobertura por familia

| Familia | Recursos |
|---|---|
| brand/logo | 28 |
| brand/logo-master | 11 |
| brand/material | 11 |
| brand/paleta | 1 |
| metadata/atlas | 5 |
| sprites/npc | 6 |
| sprites/player | 2 |
| sprites/preview | 1 |
| tilesets/preview | 1 |
| tilesets/props | 1 |
| tilesets/terrain | 9 |
| ui/component | 41 |
| ui/component-meta | 1 |
| ui/icon-app | 120 |
| ui/icon-edificio | 48 |
| ui/icon-estado | 44 |
| ui/icon-hud | 52 |
| ui/icon-master | 4 |
| ui/mockup | 3 |
| ui/phone | 5 |
| ui/preview | 5 |

## Limitaciones de esta auditoría

- La revisión estética humana (coherencia, proporciones, legibilidad subjetiva) queda en estado REVIEW_REQUIRED y requiere el ojo del titular.
- Las hojas de contacto (`assets/previews/`) son el soporte para esa revisión.
- La verificación en dispositivo móvil real (doc 24 §9, doc 47 §17) sigue pendiente de integración.
