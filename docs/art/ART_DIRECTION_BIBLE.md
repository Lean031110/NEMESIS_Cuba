# Biblia artística — reglas comprobables

> **Autoridad.** La dirección visual del producto vive en
> `docs/24_VISUAL_ART_DIRECTION_AND_ASSET_PIPELINE.md` y en
> `docs/architecture/WORLD_ASSET_AND_HOUSING_VISUAL_RULES.md` (VIS-001). Este
> documento no crea una segunda dirección: traduce esas reglas a
> comprobaciones que el pipeline ejecuta. Si hay discrepancia, manda doc 24.
>
> **Estado.** VIS-001 es `PARTIAL`; `LIGHT-001`, `WEATHER-001` y `GEO-001`
> siguen pendientes de propietario. Nada de lo escrito aquí debe leerse como
> aprobación de arte final.

## 1. Reglas que el código ya puede verificar

| Regla | Comprobación | Dónde |
| --- | --- | --- |
| Proyección 2D top-down oblicua 3/4, nunca isométrica | `render.projection === top_down_oblique_3_4` | `tools/assets/src/contract.mjs`, `registry.mjs` |
| PNG real, no extensión renombrada | firma y CRC de `pngjs` | `tools/assets/src/png.mjs` |
| Sin imágenes vacías | `EMPTY_IMAGE` | `analyze.mjs` |
| Transparencia donde el tipo la exige | `MISSING_TRANSPARENCY` | `analyze.mjs` |
| Sin fondo opaco accidental | `OPAQUE_BACKGROUND` | `analyze.mjs` |
| Márgenes y sprite cortado | `EXCESS_MARGIN`, `SPRITE_TOUCHES_EDGE` | `analyze.mjs` |
| Alineación a rejilla de 16 px | `NOT_TILE_ALIGNED` | `analyze.mjs` |
| Dimensiones declaradas = medidas | `DIMENSION_MISMATCH` | `contract.mjs` |
| Paleta provisional de mundo | `palette.offPalette` | `palette.mjs` |
| Ancla declarada o pendiente explícita | `ANCHOR_MISSING`, `ANCHOR_PENDING` | `contract.mjs`, `registry.mjs` |
| Nombres estables en kebab-case | `INVALID_ASSET_ID` | `registry.mjs` |
| Variantes coherentes entre sí | `FRAME_SIZE_MISMATCH`, `ANCHOR_JUMP` | `animation.mjs` |
| Licencia verificada antes de aprobar | `APPROVED_WITHOUT_LICENSE` | `registry.mjs` |
| Nada duplicado | SHA-256 + dHash | `ingest.mjs` |

## 2. Escala y píxeles

- Tile base 16×16; personaje ≈16×32; edificios en múltiplos de la rejilla.
- `nearest-neighbor` obligatorio. El pipeline solo decima o amplía con factor
  entero (`scaleNearest`, `decimateNearest`); nunca interpola.
- Los originales se guardan intactos en `assets/library/originals/`. Las
  versiones recortadas viven en `assets/library/normalized/`.
- El recorte no redimensiona: elimina margen transparente y publica el
  desplazamiento para reasignar el ancla (`remapAnchor`).

## 3. Paleta

`tools/assets/src/palette.mjs` contiene una paleta provisional **TEST_ONLY**
derivada de doc 24 §3. Sus hexadecimales son de trabajo, no una aprobación
final. Los recursos de Krea se comparan contra ella y el resultado es un aviso,
no un rechazo automático: una desviación puede ser una decisión artística que
debe documentarse.

## 4. Anclas y huellas

- No se inventan anclas. El contrato admite `anchor` numérica o `anchorRule`
  (`bottom-center`, `top-left`, `center`, `none`, `pending`).
- `suggestAnchor` propone el centro inferior de la caja visible y marca
  `suggested: true` con su fundamento; una persona debe confirmarlo.
- Las huellas (`footprint`) siguen siendo competencia de `@nemesis/domain`.
  El manifiesto de arte las deja en `null` cuando no proceden.

## 5. Cómo incorporar la biblia de Krea

1. Coloca la entrega documental en `assets/incoming/krea/` junto al lote.
2. Compara sus reglas con esta tabla y con doc 24 antes de tocar nada.
3. Añade o ajusta comprobaciones en `tools/assets` con su prueba.
4. Actualiza `docs/art/` y doc 24 solo si la dirección cambia de forma
   aprobada. Una preferencia nueva no se convierte en regla por aparecer en una
   imagen.
