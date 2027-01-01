# Propuesta de extracción incremental del generador procedural (#149)

**Estado:** propuesta para revisión del titular. No aprueba arte, no cambia el
catálogo runtime y no modifica derechos. **Base:** `main@48c12738` (#172 ya
integrado).

## Problema

La PR #149 mezcla 86 archivos y ~12 200 líneas entre:

1. generador procedural (`tools/assets/` y documentación del pipeline);
2. registro de derechos y validación de la galería;
3. catálogo runtime y assets que usa el juego (`apps/web/src/game/assets/`,
   `assets/catalog/`, `assets/generated/`).

Ese tamaño impide revisar por separado el código, los datos y los derechos.
#172 ya integró los ocho packs runtime autorizados y el gate de distribución;
esta propuesta no repite ese trabajo.

## Regla de separación

- **Generador**: código determinista que produce archivos en un directorio de
  salida temporal; no escribe en `assets/generated/`, no toca
  `tools/assets-gallery/manifest.json`, `owner-rights-authorizations.json`,
  `owner-approvals.json` ni `tools/world-content/content/assets/registry.json`.
- **Derechos**: registro, licencia y autorizaciones del titular. Solo cambia en
  una PR propia con evidencia y decisión explícita del titular.
- **Catálogo runtime**: manifiestos y consumidores del juego. Solo cambia en
  PR propias cuando el asset ya está aprobado para esa integración.
- Ninguna PR del generador marca `status=approved` ni `distributionReady=true`.

## Secuencia propuesta

| Orden | PR pequeña | Contenido | Prueba que la valida |
| --- | --- | --- | --- |
| 1 | Contrato y utilidades puras | Esquemas y módulos sin efectos (`rng`, `canonical`, `palette`, `png`, `contract`), sin consumidores nuevos. | Pruebas unitarias de determinismo y formas de datos; sin archivos generados. |
| 2 | Generadores de terreno y edificios | Módulos de terreno, edificios y ciudad que escriben solo en temporal. | Mismo hash de salida en dos ejecuciones; no toca `assets/`. |
| 3 | Generadores de props y personajes | Módulos de props, personajes, animación e iluminación en temporal. | Igual que 2, más validación de esquema. |
| 4 | CLI de laboratorio | `tools/assets/cli.mjs` que genera en temporal y falla si intenta escribir en rutas del catálogo. | Prueba de rechazo de ruta y ejecución de demostración. |
| 5 | Documentación del pipeline | Solo `docs/art/` del generador, sin declarar assets integrados ni aprobados. | Revisión documental. |
| 6 | Catálogo runtime (solo si el titular lo pide) | Consumidores y manifest fuera del generador. | CI completa y revisión visual explícita. |

Cada PR se abre desde `main` actualizado, en Draft, con su SHA y sus pruebas.
Si una PR no puede ser pequeña, se parte otra vez antes de abrirla.

## Fuera de alcance

- Aprobar visualmente SVG históricos o placeholders por deducción.
- Marcar los cuatro SVG históricos como `rights-cleared` o integrados.
- Fusionar #170 (sus hashes y rutas ya están en `main` desde #172; el grant del
  titular consta en `coveredButNotClearedHere`).
- Cambiar el gate de distribución, Settings, despliegue o secretos.
