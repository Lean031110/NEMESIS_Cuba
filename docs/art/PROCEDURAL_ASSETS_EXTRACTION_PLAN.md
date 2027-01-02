# Propuesta de extracción incremental del generador procedural (#149)

**Estado:** propuesta para revisión del titular. No aprueba arte, no cambia el
catálogo runtime y no modifica derechos. **Base:** `main@61009d39ca2a724f5e8c7eb2e3f7cef4ad313eba`
(#172 ya integrado). **Revisión:** 2027-01-02.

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

## Entrega inicial (Draft): #197

El primer tramo de la secuencia está abierto como Draft: **#197**
(`feat/assets-pure-utils-2027-01-02`, head `2e958214`) añade solo `rng`,
`canonical` y `temp-output` con 15 pruebas unitarias (15/15 PASS en extracción
local). No modifica `tools/assets-gallery/manifest.json`,
`owner-rights-authorizations.json`, `owner-approvals.json`,
`tools/world-content/content/assets/registry.json` ni `assets/generated/`; la
guarda de salida temporal rechaza escribir en catálogos, registro de derechos y
assets del juego. Sigue en Draft pendiente de revisión del titular; no cambia
`distributionReady` ni el gate.

## Fuera de alcance

- Aprobar visualmente SVG históricos o placeholders por deducción.
- Marcar los cuatro SVG históricos como `rights-cleared` o integrados.
- Fusionar #170 sin comparar antes su contenido con `main`; véase §Relación con #170.
- Cambiar el gate de distribución, Settings, despliegue o secretos.

## Relación con #170 (no se recomienda cerrarla sin decisión)

#170 (`legal/assets-owner-rights-clearance-2026-12-30`, head `4eb45c94`, base
`77ba3931`, `mergeable_state=dirty`) no es idéntica a lo que ya está en `main`.
Comparación de solo lectura al 2027-01-02:

| Dato | `main@61009d39` | #170 |
| --- | --- | --- |
| Assets en `tools/assets-gallery/manifest.json` | 18 (8 `approved`, 10 `draft`) | 12 (todos `draft`) |
| Assets en el registro canónico | 38 (8 `approved`, 30 `draft`) | 32 (todos `draft`) |
| `licenseStatus=rights-cleared` | 8 | 12 |
| `distributionReady=true` | 8 | 0 |
| Rutas y SHA-256 de los 12 assets de #170 | coinciden con `main` | coinciden con `main` |

Los 12 assets de #170 son un **subconjunto** de los 18 de `main`: mismos paths y
mismos SHA-256, incluidos los cuatro SVG históricos. #170 no añade assets nuevos;
lo único que aporta es marcar 12 como `rights-cleared` (los 8 runtime ya lo están
por #172 y los 4 SVG no). Pero también:

- omite 6 assets que `main` ya tiene (core/spare/phone/future);
- si se fusionara tal cual, haría retroceder los recuentos del manifiesto y del
  registro;
- deja los 12 en `status=draft` y `distributionReady=false`, así que no autoriza
  distribución ni sustituye la revisión del titular.

**Recomendación:** no cerrar #170 por «duplicada» sin más. Si el titular quiere
conservar la evidencia de derechos de los 4 SVG, extraerla en una PR documental
pequeña sobre `main`, con hashes y procedencia verificados, sin reemplazar el
manifiesto ni el registro completos. Si no se necesita esa evidencia, cerrarla
es una decisión del titular, no del agente. En ningún caso se cambia
`rights-cleared`, `approved` o `distributionReady` en esta PR.
