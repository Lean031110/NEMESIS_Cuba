# Plan de integración de ramas — auditoría verificada

> **HISTORICAL_SNAPSHOT — EVIDENCIA FECHADA.** Las ramas, SHA, PR, migraciones, checks y resultados descritos corresponden al corte de este informe. No son el estado actual ni instrucciones de integración activas. Consulta [CURRENT_STATUS](CURRENT_STATUS.md) y `docs/DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md` antes de actuar.


**Fecha:** 2026-12-06
**Base auditada:** `origin/main` = `62fd86a2` (último commit: 2026-12-04)
**Método:** `git fetch --prune`, `git merge-base`, `git rev-list --count`, `git ls-remote refs/pull/*/head`, API pública de GitHub para metadatos de PR y `git merge-tree --write-tree` (Git ≥ 2.38) para simular cada integración y detectar conflictos reales.

Este documento **no fusiona nada**. Ordena la dependencia real y los riesgos para que el
propietario decida. Ningún "verde" de un PR se hereda a otro: cada integración debe
volver a ejecutar CI sobre la base resultante.

---

## 1. Grafo real (no supuesto)

Todas las ramas de código parten del mismo ancestro `272cd91`, que es **4 commits por
detrás** de `main`. Esos 4 commits de `main` son solo documentación, pero están
modificando los mismos archivos de estado que tocan varias ramas: de ahí los conflictos
de la sección 3.

```
main 62fd86a2
 └─ 272cd91 (ancestro común de todo el código; 4 commits por detrás de main)
     ├─ feature/phase-a-foundation            3d48639   PR #1  (39 commits)
     │   ├─ art/visual-foundation-pack-…      33a0eca   PR #2  (45 commits más)
     │   ├─ feature/foundation-phase1-runtime ef69810   PR #6  (32 commits más)
     │   │   └─ hardening/runtime-pg17-evidence 487928c
     │   │       ├─ hardening/outbox-durable-lease-pg17 4703907  PR #9  (8 commits)
     │   │       │   └─ hardening/outbox-lease-expiry-heartbeat e88aa26  PR #12
     │   │       └─ docs/provincial-institutions-…  c0f453b  PR #8 (30 commits)
     │   ├─ infra/neon-cloudflare-foundation  8a52ab2   PR #7  (4 commits)
     │   └─ feature/web-visual-notifications  b349b2d   PR #11 (3 commits)
     ├─ feature/economy-simulation-lab        92695e2   PR #4  (2 commits)
     │   └─ docs/national-economy-world-foundation a51e317 PR #5 (67 commits más)
     └─ (docs/daily-review-2026-12-06)        682988c   PR #13 (1 commit, desde main)
```

### 1.1 Tabla verificada

| PR | Rama (head) | HEAD | Base declarada | Commits | Archivos | Borrador | Fusionable |
|---|---|---|---|---|---|---|---|
| #1 | `feature/phase-a-foundation` | `3d48639` | `main` | 39 | 87 | sí | **no** (conflictos) |
| #2 | `art/visual-foundation-pack-2026-12-04` | `33a0eca` | `feature/phase-a-foundation` | 45 | 885 | sí | sí |
| #4 | `feature/economy-simulation-lab` | `92695e2` | `main` | 2 | 97 | sí | **no** (conflictos) |
| #5 | `docs/national-economy-world-foundation` | `a51e317` | `feature/economy-simulation-lab` | 67 | 35 | sí | sí |
| #6 | `feature/foundation-phase1-runtime` | `ef69810` | `feature/phase-a-foundation` | 32 | 23 | sí | sí |
| #7 | `infra/neon-cloudflare-foundation` | `8a52ab2` | `feature/phase-a-foundation` | 4 | 3 | sí | sí |
| #8 | `docs/provincial-institutions-and-release-roadmap` | `c0f453b` | `hardening/runtime-pg17-evidence` | 30 | 21 | sí | sí |
| #9 | `hardening/outbox-durable-lease-pg17` | `4703907` | `hardening/runtime-pg17-evidence` | 8 | 16 | sí | sí |
| #11 | `feature/web-visual-notifications` | `b349b2d` | `feature/phase-a-foundation` | 3 | 9 | sí | sí |
| #12 | `hardening/outbox-lease-expiry-heartbeat` | `e88aa26`* | `hardening/outbox-durable-lease-pg17` | 6* | 8* | sí | sí |
| #13 | `docs/daily-review-2026-12-06` | `682988c` | `main` | 1 | 1 | sí | sí |

\* Los valores de #12 son los de la primera publicación; esta misma rama añade después
los archivos P0 que faltaban (`package-lock.json`, gates de CI, pruebas del escáner,
este documento). El HEAD final se registra en el informe del PR.

### 1.2 Correcciones a la hipótesis previa

- **PR #5 no parte de la Fase A**: su base declarada es `feature/economy-simulation-lab`
  (PR #4). Depende de #4, no de #1.
- **PR #4 sí parte de `main`** y arrastra 4 commits de retraso, igual que #1.
- **#8 y #9 son hermanas** (ambas desde `hardening/runtime-pg17-evidence`), pero #8 es
  solo documentación y #9 toca código; el orden entre ellas es indiferente para el código.
- **#12 no es hermana de #9: desciende de su HEAD**. Por eso su base declarada es la rama
  de #9 y no `main`.
- Existe un **PR #11** (`feature/web-visual-notifications`) y un **PR #13** (revisión
  diaria) no listados en la petición original; se incluyen porque están abiertos y tocan
  el árbol que P1/P2 van a modificar.

---

## 2. Ancestrías comprobadas

```
git merge-base --is-ancestor <A> <B>
```

| A | B | ¿ancestro? |
|---|---|---|
| `feature/phase-a-foundation` | `feature/foundation-phase1-runtime` | sí |
| `feature/phase-a-foundation` | `art/visual-foundation-pack-2026-12-04` | sí |
| `feature/phase-a-foundation` | `infra/neon-cloudflare-foundation` | sí |
| `feature/foundation-phase1-runtime` | `hardening/runtime-pg17-evidence` | sí |
| `hardening/runtime-pg17-evidence` | `hardening/outbox-durable-lease-pg17` | sí |
| `hardening/outbox-durable-lease-pg17` | `hardening/outbox-lease-expiry-heartbeat` | sí |
| `feature/economy-simulation-lab` | `docs/national-economy-world-foundation` | sí |

---

## 3. Conflictos reales simulados

`git merge-tree --write-tree <destino> <origen>` (integración en seco, sin tocar el árbol):

| Integración simulada | Resultado | Archivos en conflicto |
|---|---|---|
| `main` ← `feature/phase-a-foundation` | **conflicto** | `docs/DECISION_LOG.md`, `docs/README.md`, `docs/status/CURRENT_STATUS.md` |
| `main` ← `feature/economy-simulation-lab` | **conflicto** | `docs/README.md`, `docs/status/CURRENT_STATUS.md` |
| `feature/phase-a-foundation` ← `feature/foundation-phase1-runtime` | limpio | — |
| `hardening/runtime-pg17-evidence` ← `hardening/outbox-lease-expiry-heartbeat` | limpio | — |
| `hardening/outbox-durable-lease-pg17` ← `hardening/outbox-lease-expiry-heartbeat` | limpio | — |

**Los conflictos son exclusivamente documentales** (índices y estado). No hay conflicto de
código entre las ramas de backend. Riesgo real: que dos PRs reescriban la misma fila de
`CURRENT_STATUS.md` con estados distintos y se pierda evidencia al resolver a mano.

### 3.1 Riesgo adicional detectado

`docs/status/66_*` y `docs/status/67_*` afirman hechos sobre `main` y sobre las ramas. Al
fusionar #1 y #4, esas tablas dejan de ser ciertas (los SHA cambian). **Regla:** cualquier
documento de estado que cite SHA debe regenerarse tras cada fusión; el SHA de `main` en
este documento es el del momento de la auditoría (`62fd86a2`).

---

## 4. Orden recomendado de integración

Orden técnico, no una autorización. Cada paso es un PR del propietario.

1. **Actualizar la base de #1 y #4 a `main`** (`62fd86a2`) o resolver los 3/2 conflictos
   documentales al fusionar. Sin esto, #1 no es fusionable.
2. **#1 `feature/phase-a-foundation` → `main`.** Es la raíz del código: estructura,
   licencia/avisos, Docker Compose, pruebas base.
3. **#6 `feature/foundation-phase1-runtime` → #1** (limpio). Runtime determinista.
4. **#9 `hardening/outbox-durable-lease-pg17` → rama de #6**; después **#12** sobre #9.
   #12 sustituye funcionalmente a #9 (contiene su contenido más las correcciones del
   lease), pero se mantiene el grafo: #12 se apoya en #9. Si el propietario prefiere una
   sola fusión de backend, #12 puede integrarse directamente sobre #6; el diff ya incluye
   los 8 commits de #9.
5. **#11 `feature/web-visual-notifications` → #1** (UI, limpio, no toca backend).
6. **#2 arte → #1** (assets; independiente del backend).
7. **#7 `infra/neon-cloudflare-foundation` → #1** (solo documentación de infra; no conecta
   código ni secretos).
8. **#4 `feature/economy-simulation-lab` → `main`** resolviendo los conflictos de
   `docs/README.md` y `CURRENT_STATUS.md`; después **#5** sobre #4.
9. **#8 documentación provincial → rama de runtime** cuando el código esté integrado.
10. **#13 revisión diaria → `main`** en cualquier momento (1 archivo de estado).
11. **PRs P1 y P2** (servidor y Phaser) se crean desde el HEAD validado de P0 y se
    integran **después** de #12. Mientras #12 no esté fusionado, P1 declara esa dependencia
    en su PR.

---

## 5. Ramas obsoletas o que requieren actualización

| Rama | Situación | Acción |
|---|---|---|
| `feature/phase-a-foundation` | 4 commits por detrás de `main`; conflictos documentales | actualizar base antes de fusionar |
| `feature/economy-simulation-lab` | 4 commits por detrás de `main`; conflictos documentales | actualizar base antes de fusionar |
| `hardening/outbox-durable-lease-pg17` | superada por `hardening/outbox-lease-expiry-heartbeat` | no fusionar por separado si #12 entra primero |
| `docs/daily-review-2026-12-06` | ya en `main` por contenido equivalente (`682988c` es solo un registro diario) | fusionar o cerrar; no bloquea |
| `governance/nc-reconciliation` | 1 commit desde `main`, ya contenido en la revisión diaria | cerrar si su contenido está en `main` |

---

## 6. Cambios que **no** pueden fusionarse todavía

- Nada de `infra/neon-cloudflare-foundation` que conecte servicios reales: sigue siendo
  documentación; cualquier conexión a Neon producción está prohibida.
- `art/visual-foundation-pack-*` aporta ~87 000 líneas de assets binarios: requiere
  revisión de licencias (`THIRD_PARTY_NOTICES.md`, `assets/README.md`) antes de fusionar.
- Cualquier rama cuya CI esté roja. Un PR con CI roja no se fusiona "porque el resto
  funciona"; primero se corrige la causa.
- P1/P2 no pueden fusionarse antes que su dependencia P0 (#12).

---

## 7. Riesgos de integración

1. **Deriva documental**: cuatro ramas reescriben `CURRENT_STATUS.md`. Resolver siempre a
   favor del estado más reciente y verificado, nunca concatenando ambos textos.
2. **`package-lock.json` raíz**: solo existe en #12. Si #1 se fusiona sin #12 y luego se
   fusiona otra rama con dependencias (p. ej. #2 o #11), habrá conflictos de lockfile. #12
   debe entrar antes que cualquier rama que añada dependencias al workspace raíz.
3. **`.github/workflows/`**: los workflows solo existen en #12. Cualquier fusión anterior
   deja `main` sin CI de PR; fusionar PRs con CI roja sería el peor escenario.
4. **Assets binarios** (#2): tamaño del repositorio y licencias.
5. **`db/migrations/`**: #1 crea el directorio; #9/#12 añaden `0002`. P1 añadirá `0003`
   (migraciones). El orden de fusión debe respetar la numeración; nunca renumerar una
   migración ya publicada.
6. **Ramas de larga vida**: #1 lleva 39 commits y #4 2 commits con 97 archivos; cuanto más
   esperen, mayor el coste de reconciliación con `main` (4 commits de docs ya divergentes).

---

## 8. Estado de esta auditoría

- Verificado con refs reales el 2026-12-06; no se modificó ninguna rama ajena.
- No se fusionó ni desplegó nada.
- Los SHA de `main` y de las ramas cambiarán; este documento debe regenerarse tras cada
  fusión autorizada.

---

## 9. Actualización P1/P1.1/P2 (2026-12-06, verificación actual)

La tabla 1.1 es la **fotografía** de la primera auditoría de P0. El grafo vigente
es este:

| PR | Rama | HEAD verificado | Base declarada | Estado |
|---|---|---|---|---|
| #12 | `hardening/outbox-lease-expiry-heartbeat` | `362d3c9` | `hardening/outbox-durable-lease-pg17` | Draft, CI y matriz PG17/18 verdes; sin fusionar |
| #15 | `feat/p1-api-migrations-worker` | `1dce582` + correcciones P1.1 | rama de #12 | Draft, sin fusionar |
| — | `feature/p2-authoritative-player-movement` | desde el HEAD corregido de P1 | rama P1 corregida | Draft propia, sin fusionar |

- `362d3c9` **sí es ancestro** de `1dce582` (`git merge-base --is-ancestor`); P1 no está
  construida sobre una base ajena.
- El árbol local de P0 (`f9ff471`) es idéntico al remoto `362d3c9`; el commit remoto se
  creó por el transporte y no añade contenido distinto.
- La rama local conservaba un commit no publicado que rompía la imagen al quitar
  `COPY apps ./apps`; P1.1 lo corrige.
- Las correcciones P1.1 (doc 69) y P2 (doc 70) se publican como commits nuevos sobre
  sus ramas; no se reescribe historia ni se fuerza ningún push.
- Pendiente de limpieza: ramas temporales `transport/nemesis-p0` y
  `transport/nemesis-p1` en `Lean031110/NEMESIS_MCA` (el flujo de transporte no
expone una operación de borrado; ver el informe final).
