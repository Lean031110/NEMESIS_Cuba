# Archivo histórico de ramas — NÉMESIS CUBA

Este directorio conserva el trabajo histórico aprovechable de las ramas que no
llegaron a `main`. **No es documentación normativa.** La fuente de verdad del
producto sigue siendo `main`, sus contratos en `docs/` y el sistema de diseño en
`packages/design-system/`.

## Qué hay aquí

| Ruta | Contenido |
|---|---|
| `BRANCH_SALVAGE_MANIFEST.md` | Inventario completo de las 98 ramas remotas: SHA, PR, aportación, categoría y destino. |
| `RECOVERED_FEATURES.md` | Funcionalidades, herramientas, decisiones y recursos recuperados, con su ubicación. |
| `RECOVERY_REPORT.md` | Procedimiento, decisiones, conflictos, validación y registro de limpieza de ramas. |
| `branches/<rama>/` | Copia literal de la documentación, herramientas y pruebas únicas de cada rama. |
| `branches/<rama>/UNIQUE_FILES.md` | Inventario de todos los archivos que la rama tenía y `main` no, con su blob SHA. |

Los nombres de rama usan `__` en lugar de `/` para poder anidarlos en el sistema
de archivos.

## Reglas de uso

1. **No editar** los archivos de `branches/`. Son instantáneas históricas y deben
   conservar su contenido original. Solo se normalizaron los espacios finales y
   la línea final para cumplir las comprobaciones del repositorio.
2. Un documento archivado puede describir una implementación que ya no existe o
   que sigue pendiente. No se usa para declarar estado actual.
3. Si se recupera una idea de aquí, se implementa en el módulo activo y se
   documenta en `docs/`, no se copia el archivo histórico al árbol activo.
4. Los recursos binarios (imágenes, sprites, tilesets, hojas de atlas) **no** se
   duplican aquí. Se conservan en la etiqueta `archive/<rama>` y en el SHA
   registrado en el manifiesto.

## Cómo recuperar una rama archivada

Cada rama eliminada conserva una etiqueta ligera con su nombre:

```bash
git fetch --tags
git tag -l 'archive/*'
git show archive/art/visual-foundation-pack-2026-12-04 --stat
git worktree add /tmp/recuperacion archive/art/visual-foundation-pack-2026-12-04
```

Las etiquetas apuntan al commit original, de modo que el contenido completo
—incluidos los binarios— sigue siendo recuperable aunque la rama remota ya no
exista.

## Licencias y procedencia

El pack visual de `art/visual-foundation-pack-2026-12-04` es original del
proyecto, pero su licencia de publicación externa sigue pendiente (gate
F0-003). Por eso sus binarios no se incorporan al árbol activo ni al build
público desde este archivo. La auditoría de procedencia está en
`branches/audit__assets-review-2026-12-11/docs/art/ASSET_AUDIT_2026-12-11.md`.
