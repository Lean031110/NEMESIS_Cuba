# Integración del pack visual

Herramientas independientes para importar y validar el pack de la PR #2. No
modifican el pack original, el catálogo de la PR #2 ni los assets fuente.

## Importar

```bash
node tools/asset-integration/import-pack.mjs
```

Copia los 321 archivos (313 visuales + 8 metadatos) a `apps/web/asset-pack/`,
excluye los iconos NEM rechazados `UI-MISC-025..028`, valida el lock y regenera
`apps/web/src/game/assets/pack.generated.json` y `nine-slice.css`.

`apps/web/asset-pack/` no es `publicDir`: Vite no lo publica por defecto. El
plugin `apps/web/vite-asset-pack-plugin.ts` sirve o copia solo las categorías
habilitadas por `VITE_ASSET_PACK`.

## Comprobar sin escribir

```bash
node tools/asset-integration/import-pack.mjs --check
node --test tools/asset-integration/import-pack.test.mjs
```

## E2E de assets

```bash
node tools/asset-integration/e2e-assets.mjs
```

Compila la web con `VITE_ASSET_PACK=all`, sirve `apps/web/dist` y verifica en
Chromium que los 321 archivos responden con su SHA-256, que el isotipo se pinta
desde el pack y que cada categoría decodifica como imagen real. No necesita API
ni PostgreSQL.

## Flag de build

`VITE_ASSET_PACK=off|ui|world|all` (por defecto `off`). No es un interruptor en
caliente: se fija al compilar. `off` conserva los glifos, bordes y dibujos
vectoriales anteriores y **no copia ningún archivo del pack a `dist`** ni
publica el favicon. No actives `all` en producción mientras el pack no tenga
aprobación de distribución (F0-003).

## Aislamiento de build

```bash
node --test tools/asset-integration/build-isolation.test.mjs
```

Compila `off` y comprueba que los 321 archivos no existen en `dist` ni responden
por HTTP; después compila `all` y comprueba que los 321 existen, responden y
conservan su SHA-256. El build `all` es solo para pruebas controladas.
