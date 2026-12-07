# CI_SETUP — Activación del workflow de GitHub Actions (Fase A)

**Situación histórica:** la integración GitHub del agente no disponía del permiso «workflows» el 2026-12-03 (403 «Resource not accessible by integration», registro NC-079), por lo que la plantilla de Fase A de este documento quedó sin activar.

**Estado actual de UI-002:** el workflow `.github/workflows/ui-002-ci.yml` está publicado en `feature/ui-002-notification-queue-management` y se ejecuta en la PR Draft #14. Usa el lockfile raíz, Node 22 desde `.nvmrc` y nueve jobs independientes. Esta activación no modifica la PR #11 ni `main`.

## Activación (después de comprometer package-lock.json)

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


## Workflow UI-002 — arquitectura activa

El archivo `.github/workflows/ui-002-ci.yml` se dispara en `push` a `feature/**`, en `pull_request` hacia `main` o cualquier rama `feature/**`, y mediante `workflow_dispatch`. Tiene permisos mínimos (`contents: read`), cancelación de ejecuciones obsoletas por workflow y ref, timeout por job y no usa `pull_request_target`. Cada job hace checkout completo, configura Node con `.nvmrc`, habilita la caché npm asociada a `package-lock.json` y ejecuta `npm ci`.

Los nueve checks independientes son: `UI-002 — Unit Tests (all workspaces)` con `npm test`; `UI-002 — Web Tests (UI-001 and UI-002)` con `npm run --workspace @nemesis/web test`; `UI-002 — TypeScript General` con `npm run typecheck`; `UI-002 — TypeScript Web` con `npm run --workspace @nemesis/web typecheck`; `UI-002 — Build General` con `npm run build`; `UI-002 — Build Web` con `npm run --workspace @nemesis/web build`; `UI-002 — ESLint` con `npm run lint`; `UI-002 — Prettier` con `npm run format:check`; y `UI-002 — Git Diff Integrity`, que compara el SHA del evento con la base de la PR o el commit anterior mediante `git diff --check`, en lugar de validar únicamente un directorio de trabajo limpio.

La raíz usa npm workspaces y `package-lock.json` versión 3. La instalación limpia `npm ci` fue ejecutada correctamente con Node `v22.23.4` y npm `10.9.9`. Para cerrar la limitación DOM de UI-002 se incorporaron `jsdom` `31.0.1` y `@testing-library/react` `16.3.3` únicamente en `@nemesis/web`. `NotificationCenter.test.tsx` se ejecuta con el entorno jsdom de Vitest y cubre montaje, `useNotify()`, renderizado, pendientes, cierre, StrictMode, desmontaje, cleanup y ownership de stores internos/externos. El lockfile incluye además la entrada opcional oficial `@rollup/rollup-linux-x64-gnu` para que `npm ci` funcione en los runners x64 de GitHub, conservando la variante ARM64 del sandbox.

La validación local del commit de código incluye 63 pruebas en todo el monorepo y 37 en web, además de typecheck general/web, build general/web, ESLint, Prettier y diff check. La ejecución remota verde del SHA `6e9bdf116961b9e60aeff5184774a2421bfa0698` es [47665525350](https://github.com/Lean031110/NEMESIS_Cuba/actions/runs/47665525350), disparada por `push`; la ejecución equivalente de PR es [47665529083](https://github.com/Lean031110/NEMESIS_Cuba/actions/runs/47665529083). Ambas terminaron correctamente y la PR #14 muestra 18 checks exitosos, nueve por cada evento. El primer intento sobre `50e2717` falló en tres jobs por el binario x64 ausente; se corrigió en `6e9bdf1` y se verificó de nuevo.
