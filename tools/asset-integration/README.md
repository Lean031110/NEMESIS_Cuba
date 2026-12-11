# Integración del pack visual

Herramientas independientes para importar y validar el pack de la PR #2. No
modifican el pack original, el catálogo de la PR #2 ni los assets fuente.

## Importar

```bash
node tools/asset-integration/import-pack.mjs
```

Copia los 321 archivos (313 visuales + 8 metadatos), excluye los iconos NEM
rechazados `UI-MISC-025..028`, valida el lock y regenera
`apps/web/src/game/assets/pack.generated.json`.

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

## Flag de runtime

`VITE_ASSET_PACK=off|ui|world|all` (por defecto `off`). `off` conserva los
glifos, bordes y dibujos vectoriales anteriores. No actives `all` en producción
mientras el pack no tenga aprobación de distribución (F0-003).
