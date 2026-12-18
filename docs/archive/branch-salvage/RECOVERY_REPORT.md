# Informe de recuperación de ramas

## 1. Objetivo

Concentrar en una sola rama el trabajo histórico aprovechable del repositorio,
documentar su trazabilidad y retirar las ramas que ya no aportan nada, sin
perder funcionalidades, pruebas, documentación ni recursos.

- Rama de consolidación: `integration/legacy-branches-salvage`
- Base: `main` en `7332c8a8853ae9528ec1848469a53773efe83a91`
- Repositorio: `Lean031110/NEMESIS_Cuba`

## 2. Procedimiento

1. `git fetch --all --prune --tags --unshallow` para obtener historia completa y
   todas las referencias remotas.
2. Inventario de 98 ramas remotas y de todas las PR (abiertas, cerradas y
   fusionadas) mediante la API de GitHub.
3. Para cada rama: SHA, fecha, commits por delante/detrás de `main`, archivos
   presentes en la rama y ausentes en `main`, PR asociada y estado.
4. Comparación de blobs contra `main` para separar lo ya integrado de lo único.
5. Clasificación en `integrada`, `superada`, `archivada`, `activa`, `bot`,
   `en_curso` o `principal`.
6. Copia literal de documentación, herramientas y pruebas únicas a
   `docs/archive/branch-salvage/branches/<rama>/`, excluyendo binarios, datos
   geoespaciales de PR abiertas y evidencias mayores de 150 KB.
7. Inventario de blobs por rama en `UNIQUE_FILES.md`.
8. Etiqueta `archive/<rama>` para cada rama eliminada.
9. Borrado de ramas con contenido íntegramente en `main`, sustituido o
   archivado, sin PR abierta ni trabajo en curso.
10. Validación de la rama de consolidación y publicación de la PR.

## 3. Inventario

| Métrica | Valor |
|---|---|
| Ramas remotas examinadas | 98 (+ `main`) |
| PR examinadas | 93 (50 abiertas, 43 cerradas; 43 fusionadas) |
| Ramas con PR abierta | 50 |
| Ramas integradas en `main` | 21 |
| Ramas superadas o archivadas | 24 |
| Ramas en curso sin PR | 3 |
| Archivos de documentación, herramientas y pruebas archivados | 319 |
| Ramas conservadas | 53 |
| Ramas eliminadas | 45 |

Las cifras de PR incluyen las de dependencias. El detalle rama a rama está en
`BRANCH_SALVAGE_MANIFEST.md`.

## 4. Decisiones

1. **No duplicar binarios.** Los recursos visuales del pack de #2 se preservan
   con la etiqueta de archivo y la rama original. Copiarlos al árbol activo
   habría introducido assets sin licencia de publicación cerrada.
2. **No duplicar datos geoespaciales.** `tools/world-content/data/**` pertenece a
   la PR abierta #75 y a la línea de trabajo activa.
3. **No renumerar migraciones históricas.** Las migraciones `0024` y `0026` de
   las ramas de metabolismo y misiones chocan con las de `main`. Se archivan y se
   remite a la PR #74, que usa `0031`.
4. **No reintroducir implementaciones superadas.** `barrio`, `cameraView`,
   `routePlan`, `TestZoneScene` y los antiguos `cloudflare/src/index.ts` fueron
   sustituidos en `main`. Se documenta la sustitución, no se copia el código.
5. **No cerrar PR abiertas ajenas.** Las 50 PR abiertas conservan su rama. El
   trabajo que contienen sigue vivo y no se considera recuperado hasta que se
   fusione o se archive por decisión del propietario.
6. **No tocar `main` directamente.** Todo el material entra por la PR de esta
   rama.

## 5. Conflictos

No hubo conflictos de fusión: la rama de consolidación no mezcla código de las
ramas históricas, solo añade el archivo documental. La recuperación de código se
deja a las PR abiertas que ya lo contienen.

## 6. Validación

Resultados de la ejecución sobre la rama de consolidación:

| Comando | Resultado |
|---|---|
| `npm ci` | OK (407 paquetes) |
| `npm run design:check` | OK — tokens, medidas y entrypoints verificados |
| `npm run format:check` | OK — 20 archivos correctos frente a la base |
| `npm run lint` | OK — sin errores |
| `npm run typecheck` | OK — todos los workspaces |
| `npm test` | OK — 93 archivos, 738 pruebas, 0 fallos |
| `npm run build` | OK — API, worker, web, admin y paquetes |
| `git diff --check` | OK — sin espacios en blanco conflictivos |
| `node tools/security/scan-secrets.mjs --root .` | OK — sin secretos |

## 7. Limitaciones

- La detección de "contenido ya integrado" se basa en comparación de blobs y en
  el estado de la PR, no en una prueba semántica de equivalencia. Las ramas
  marcadas como `integrada` tienen su PR fusionada y su árbol presente en
  `main`.
- El archivo conserva documentación y herramientas; no reconstruye el código
  eliminado en el árbol activo. Para eso están las etiquetas y las PR abiertas.
- Las evidencias grandes (manifiestos de assets, CSV de auditoría, datos OSM) no
  se copian; se referencian por SHA y ubicación original.

## 8. Registro de limpieza

Se completa tras publicar la rama y borrar las ramas obsoletas. Cada entrada
registra nombre, SHA original, etiqueta de archivo y motivo.
