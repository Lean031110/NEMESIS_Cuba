# CI_SETUP — Activación del workflow de GitHub Actions (Fase A)

**Situación:** la integración GitHub del agente no dispone del permiso «workflows», por lo que no puede crear archivos bajo `.github/workflows/` (403 «Resource not accessible by integration», verificado en dos intentos el 2026-12-03; registro NC-079). El workflow se entrega aquí como plantilla exacta y el titular lo activa en un paso manual.

## Activación (el titular, 2 minutos)

Opción A (recomendada):

1. En la rama `feature/phase-a-foundation` (o en main tras fusionar), crear el archivo `.github/workflows/ci.yml` con exactamente el contenido de la sección «Plantilla» de este documento.
2. Commit «ci: activate workflow from docs/operations/CI_SETUP.md template».
3. Al abrirse/actualizarse la PR, la CI corre con las puertas de abajo.

Opción B:

1. En GitHub → Settings → Applications → (la GitHub App de la integración del agente) conceder el permiso **Workflows** para este repositorio.
2. Pedir al agente el push del archivo en un commit de seguimiento.

## Puertas que ejecuta

Por cada PR y push a `main`/`feature/**`:

1. `npm install --no-audit --no-fund` (Node LTS 22 fijado por `.nvmrc`)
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
        run: npm install --no-audit --no-fund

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

- El lockfile sigue pendiente (REQ-A-010/NC-078): `npm install` en lugar de `npm ci`.
- Nada de secretos: el workflow no define variables sensibles; los entornos vienen de GitHub Actions sin datos reales.
