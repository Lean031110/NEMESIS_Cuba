# Registro de assets

Hay tres artefactos y cada uno tiene una responsabilidad distinta. No se
duplican licencias ni se mantienen dos listas de ids.

## 1. Registro canónico de licencias

`tools/world-content/content/assets/registry.json`

- Formato `nemesis.asset-registry/1`.
- Es la única fuente de autor, URL de origen, licencia, archivo y SHA-256.
- Lo valida `tools/world-content/src/assets.mjs` (`validateAssetRegistry`), las
  mismas reglas que bloquean la publicación de escenas.
- `status: draft` mientras no haya arte final verificado.

## 2. Manifiesto de arte

`assets/catalog/art-library.json`

- Formato `nemesis.art-library/1`.
- Extiende **cada** `assetId` del registro canónico con: categoría, cola de
  revisión, proyección, ancla, huella, variantes, animaciones, dependencias y
  archivos.
- Si un `assetId` no existe en el registro canónico, el manifiesto es inválido
  (`UNREGISTERED_ASSET`). No hay licencias paralelas.
- Se valida con `validateArtLibrary` y con
  `tools/assets/schemas/art-library.schema.json`.

## 3. Biblioteca derivada para el motor

`apps/web/src/game/assets/data/asset-library.json`

- Formato `nemesis.asset-library/1`.
- Generada por `npm run assets:sync`. **No editar a mano.**
- Solo contiene recursos `approved` o `integrated`: lo que está en revisión no
  llega al juego.
- Incluye `contentHash` para detectar deriva. `npm run assets:check` compara el
  archivo con lo que produciría el generador y falla si difieren.

## 4. Estados y transiciones

```
waiting_for_krea_art ──entrega aprobada──> pending_review ──aprobación humana──> approved ──carga del motor──> integrated
       │                                      │                                   ▲
       │                                      ├──problema técnico/duplicado──> needs_revision
       │                                      └──decisión humana──> rejected
       └──sin arte de Krea no hay aprobación posible
```

`waiting_for_krea_art` es el estado de los conjuntos procedurales que ya existen
como código pero no tienen arte de Krea que los sustituya. No entra en la
biblioteca de ejecución (`buildRuntimeLibrary` solo publica `approved` e
`integrated`).

Para aprobar un recurso hacen falta las cuatro condiciones a la vez:

1. `review: approved` en `assets/catalog/art-library.json`.
2. `status: approved` en `tools/world-content/content/assets/registry.json`.
3. Licencia con `status: verified` y `redistribution: true`.
4. Archivo de licencia y archivo de imagen presentes.

Ningún script escribe esos estados: la aprobación es humana.

- `approved` exige licencia `verified` y archivo presente con hash correcto.
- Un placeholder `code-drawn-placeholder` no puede pasar a `approved`
  (`PLACEHOLDER_APPROVED`).
- Un `rejected` no puede figurar como `integrated` (`REJECTED_BUT_INTEGRATED`).

## 5. Altas y cambios

1. Krea entrega en `assets/incoming/krea/`.
2. `npm run assets:ingest` produce una entrada propuesta de arte y de licencia.
3. Una persona verifica la licencia y fusiona en el registro canónico.
4. Se añade la entrada a `assets/catalog/art-library.json`.
5. `npm run assets:sync && npm run assets:check`.
6. Los ids existentes se conservan. Cambiar un id exige migración explícita y
   actualizar todas las referencias; el pipeline no renombra nada solo.
