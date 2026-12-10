# CI_SETUP — Activación del workflow de GitHub Actions (Fase A)

> **Estado 2026-12-10:** la CI ya está activa en `.github/workflows/` y `main` tiene 5/5 workflows en verde. Este documento conserva la plantilla original de Fase A como referencia histórica; no es el estado vigente.

**Situación histórica (2026-12-03):** la integración GitHub del agente no disponía del permiso «workflows» (403 «Resource not accessible by integration», registro NC-079). Esa limitación ya no aplica: los workflows están versionados en `.github/workflows/` y se ejecutan en PR y en `main`.

## Activación histórica (ya realizada)

No activar esta plantilla antes de que exista el lockfile. El job usa `npm ci`; si el archivo no está en el commit, el workflow debe fallar y el gate permanece BLOCKED.

Opción A (recomendada):

1. En la rama `feature/phase-a-foundation`, crear el archivo `.github/workflows/ci.yml` con exactamente el contenido de la sección «Plantilla» de este documento. No crearlo en `main` ni fusionar la PR para activar la CI.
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
