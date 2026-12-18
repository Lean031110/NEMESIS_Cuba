# CI_SETUP — Activación del workflow de GitHub Actions (Fase A)

**Estado:** esta página es una plantilla histórica de activación de la CI de Fase A, escrita el 2026-12-03. En `main` ya existen workflows bajo `.github/workflows/` (`ci.yml`, `e2e-browser.yml`, `pg-lab.yml`, `p1-foundation.yml`, `p2-movement.yml`, `economy-lab.yml`, `deploy-cloudflare.yml` y `staging-smoke.yml`). No copies esta plantilla ni crees un workflow duplicado basándote en ella. Consulta los archivos reales y los checks del SHA/PR que estés revisando; el resultado actual se registra en `docs/status/CURRENT_STATUS.md` y se confirma en GitHub. Los resultados históricos del permiso Workflows y del bloqueo NC-079 pertenecen al corte de 2026-12-03.

## Plantilla histórica de Fase A (no activar de nuevo)

No activar esta plantilla antes de que exista el lockfile. El job usa `npm ci`; si el archivo no está en el commit, el workflow debe fallar y el gate permanece BLOCKED.

Opción A (recomendada):

1. Este procedimiento ya no es necesario si el workflow existe en `main`. Solo recuperar la plantilla como antecedente para auditoría; no crear un duplicado.
2. Commit «ci: activate workflow from docs/operations/CI_SETUP.md template».
3. Al abrirse/actualizarse la PR, la CI corre con las puertas de abajo.

Opción B:

1. En GitHub → Settings → Applications → (la GitHub App de la integración del agente) conceder el permiso **Workflows** para este repositorio.
2. Pedir al agente el push del archivo en un commit de seguimiento.

## Puertas que ejecuta

Por cada PR y push a `main`/`feature/**`:

1. `npm ci` usando `package-lock.json` comprometido (Node 22 fijado por `.nvmrc`; npm 10 verificado por el propietario/agente)
2. `npm run format:check` (Prettier)
3. `npm run lint` (ESLint)
4. `npm run typecheck` (tsc por workspace)
5. `npm run test` (Vitest por workspace)
6. `npm run build` (Vite apps + tsc services/packages)

Los jobs de migration/integration se añaden cuando exista base de datos (Fase B); no se crea un job vacío que simule cobertura.

## Plantilla (copiar tal cual)

```yaml
name: CI

on:
  push:
    branches: [main, 'feature/**']
  pull_request:

concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true

jobs:
  foundation:
    name: 'Fundacion: formato, lint, tipos, pruebas, build'
    runs-on: ubuntu-latest
    steps:
      - name: Checkout
        uses: actions/checkout@v4

      - name: Node LTS segun .nvmrc
        uses: actions/setup-node@v4
        with:
          node-version-file: .nvmrc

      - name: Instalar dependencias
        run: npm ci

      - name: Formato (prettier)
        run: npm run format:check

      - name: Lint (eslint)
        run: npm run lint

      - name: Tipos (tsc por workspace)
        run: npm run typecheck

      - name: Pruebas unitarias (vitest por workspace)
        run: npm run test

      - name: Build (workspaces)
        run: npm run build
```

## Notas

- REQ-A-010/NC-078 sigue BLOCKED hasta que `package-lock.json` exista y `npm ci` pase. No sustituirlo por `npm install` en CI.
- Nada de secretos: el workflow no define variables sensibles; los entornos vienen de GitHub Actions sin datos reales.
