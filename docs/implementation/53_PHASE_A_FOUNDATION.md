> **Nota de vigencia (2026-12-10):** este informe describe la comprobación de 2026-12-03. El repositorio era privado entonces; desde 2026-12-10 es público y el software usa PolyForm Strict 1.0.0 (LEG-001). Las referencias a «privado» son históricas.

# 53 — Fase A: fundación del repositorio y CI

> **Estado documental:** CONTEXTO HISTÓRICO. Este documento describe una fase anterior y no es fuente de estado vigente. Prevalece `docs/status/CURRENT_STATUS.md`; la evidencia actual está en `docs/audit/TEST_EVIDENCE_2026-12-10.md`.

**Estado al cierre de esta entrega:** ENTREGADA EN PR (pendiente de revisión del titular y de CI en GitHub).
**Rama:** `feature/phase-a-foundation` (desde `main` a `272cd91`).
**Fecha:** 2026-12-03 (America/Havana).
**Fuente del alcance:** prompt 49 §5 (Fase A), doc 48 §11 paso 1, checklist 42 (Fase A) y RTM 52 (REQ-A-001..015).

## 1. Alcance cubierto

1. **Verificación del repositorio** (puerta obligatoria del prompt; era privado en esa comprobación): `Lean031110/NEMESIS_Cuba` existe, era privado en esa comprobación (`visibility: private`), rama por defecto `main`, acceso de lectura/escritura confirmado; historial: 3 commits de importación documental; sin PRs previos.
2. **Verificación de la migración documental:** corpus 01–50 completo y con tamaños coincidentes; hallazgo de laguna: 8 `README.md` de subcarpeta no migrados → restaurados en esta rama con corrección de dos afirmaciones caducadas (ver §6).
3. **Auditoría del prototipo** con matriz KEEP/REFACTOR/REWRITE/DISCARD: documento 51.
4. **Matriz de trazabilidad de requisitos** con IDs estables: documento 52.
5. **Andamiaje del monorepo** con TypeScript estricto, ESLint/Prettier, Vitest, Docker Compose, `.env.example` y validación de entorno.
6. **CI de GitHub Actions:** plantilla exacta y puertas definidas en `docs/operations/CI_SETUP.md`; el archivo `.github/workflows/ci.yml` no pudo crearse por el agente porque la integración GitHub carece del permiso «workflows» (403 verificado; NC-079). **El titular lo activa copiando la plantilla o concediendo el permiso.**
7. **Licencia/avisos:** `LICENSE` con derechos reservados, `NOTICE.md` y `THIRD_PARTY_NOTICES.md` (registro de dependencias), `CONTRIBUTING.md`, `docs/operations/INSTALL.md` y `docs/operations/THREAT_MODEL.md`.

## 2. Fuera de alcance (no realizado deliberadamente)

- Backend funcional, auth, RBAC, PostgreSQL conectado, ledger, scheduler, WebSocket: Fases B–E (orden obligatorio del doc 48 §11; no se adelanta contenido).
- Mundo Phaser, teléfono, portal: REQ-SYS-001+, tras la fundación.
- Conexión de Cloudflare Workers Builds: requiere autorización del titular para conectar la GitHub App al repo privado (NC-072; pendiente en DECISION_LOG punto 16).
- Protección de rama `main` y checks obligatorios: acción del titular en GitHub (Settings → Branches); el agente no tiene herramienta para aplicarla. **Requisito abierto hasta confirmación.**

## 3. Estructura entregada

```text
.
├── apps/web        shell React+Vite (Fase A: esqueleto honesto, sin motor)
├── apps/admin      superficie administrativa (esqueleto; RBAC/MFA en Fase B)
├── services/api    Fastify: GET /health + validación de entorno (semilla de /api/v1)
├── services/worker proceso de simulación (esqueleto; scheduler real en Fase D)
├── packages/domain   dominio puro: dinero entero + reloj Havana (KEEP del prototipo)
├── packages/contracts envelope de eventos versionado (doc 45 §5)
├── packages/config   validación de entorno declarativa
├── db/migrations     convención SQL versionada (primera migración en Fase B)
├── tests             pruebas transversales (llegan con B–E)
├── assets            activos originales con licencia registrada (vacío por ahora)
├── docs              corpus 01–53 + operaciones (INSTALL, THREAT_MODEL, CI_SETUP)
├── docker-compose.yml (postgres 17 + api) + services/api/Dockerfile
├── LICENSE / NOTICE.md / THIRD_PARTY_NOTICES.md / CONTRIBUTING.md
└── package.json (workspaces npm)
```

## 4. CI entregada

Las puertas definidas (ver `docs/operations/CI_SETUP.md`): por cada push a `main`/`feature/**` y cada PR — `npm install` → `prettier --check` → `eslint` → `typecheck` (tsc por workspace) → `vitest` (unit) → `build` (vite apps + tsc services/packages).

- **El archivo del workflow no pudo crearse por el agente:** la integración GitHub no tiene el permiso «workflows» para escribir en `.github/workflows/` (403 verificado dos veces; registro NC-079). La plantilla exacta está en `docs/operations/CI_SETUP.md` y el titular la activa en 2 minutos (crear el archivo con ese contenido o conceder el permiso a la App).
- **Jobs de migration/integration:** llegan con contenido en la Fase B (hoy no hay migraciones ni DB; no se crea un job vacío que simule cobertura).
- **Instalación con `npm install`:** el lockfile no está comprometido (REQ-A-010 BLOCKED; el agente no puede transferir un archivo de ese tamaño por la vía disponible). Hasta resolverlo, la CI resuelve rangos semver; la versión de Node queda fijada por `.nvmrc` (22 LTS).

## 5. Evidencia de la validación local (2026-12-03, Node 24.22.3 / npm 11.19.1)

| Comando | Resultado |
|---|---|
| `npm install` | 267 paquetes instalados, sin errores |
| `npx prettier --check .` | PASS (todos los archivos con estilo) |
| `npx eslint .` | PASS (0 problemas) |
| `npm run typecheck` | PASS en los 7 workspaces (0 errores) |
| `npm run test` | PASS: 7 archivos, 31 pruebas |
| `npm run build` | PASS: 2 builds Vite + 5 builds tsc con artefactos `dist/` |

Corrección de prueba durante la validación: `packages/config/src/env.test.ts` tenía una expectativa incorrecta (esperaba cero issues pasando un entorno vacío con un campo requerido sin fallback). El código era correcto y el test estaba mal: se corrigió el test y se añadió el caso complementario (requerido sin fallback aunque otro campo aplique fallback). Se documenta aquí como corrección de test justificada (política §11 del prompt).

## 6. Correcciones aplicadas a los READMEs de subcarpeta restaurados

Dos afirmaciones históricas contradecían decisiones vigentes y se corrigieron al restaurarlos (precedencia del docs/README §4):

1. `docs/architecture/README.md` decía «Godot es candidato preferido» → corregido a Phaser 4 + TypeScript (NC-068; docs 27 y 48).
2. `docs/operations/README.md` decía «Cloudflare Pages es una recomendación» → corregido a Workers Builds + Static Assets + Worker Previews (NC-072; doc 40).

## 7. Criterios de aceptación de Fase A (estado al cierre de esta PR)

| Criterio | Estado |
|---|---|
| Monorepo con las 11 ubicaciones del prompt | IN_PROGRESS (entregado en PR; VERIFIED cuando el titular fusione con CI verde) |
| TS estricto + lint/format en todos los workspaces | PASS en snapshot inicial Node 24; revalidación Node 22 pendiente tras alinear tipos |
| Validación de entorno con fallo explícito | IMPLEMENTED; REOPENED hasta ejecutar nuevas pruebas Node 22 tras corrección de campos opcionales (doc 54 §5.1) |
| CI en cada PR con las puertas del prompt | BLOCKED hasta que el titular active `.github/workflows/ci.yml` desde la plantilla `docs/operations/CI_SETUP.md` (NC-079) |
| Docker Compose reproducible + reset | NOT TESTED (requiere máquina con Docker; instrucciones en INSTALL.md) |
| README de instalación, contribución, licencia/avisos y threat model | VERIFIED (documentos entregados) |
| Matriz KEEP/REFACTOR/REWRITE/DISCARD del prototipo | VERIFIED (doc 51) |
| Matriz requisito→módulo→API→permiso→parámetro→test | VERIFIED (doc 52) |
| Lockfile comprometido | BLOCKED (REQ-A-010; ver §4) |
| `main` protegida con checks obligatorios | BLOCKED (acción del titular en GitHub) |

**La fundación (A–E) NO está completa:** esta PR entrega la Fase A. Fases B–E siguen pendientes conforme al doc 48 §11.

## 8. Riesgos y limitaciones conocidos

1. `npm install` sin lockfile (REQ-A-010 BLOCKED): resolución de dependencias no bit-a-bit hasta comprometer el lock.
2. Docker Compose no ejecutado en esta entrega (NOT TESTED).
3. CI sin activar hasta la acción del titular (plantilla entregada; NC-079): su primer run ocurre al crear `.github/workflows/ci.yml`.
4. Cobertura de sentencias no instrumentada aún (vitest coverage con v8) — se activa con los módulos de Fase B (NC-073 umbral 85/95).
5. `apps/web` y `apps/admin` son esqueletos honestos; nada del doc 47 se declara implementado.

## 9. Criterios de entrada a Fase B

1. PR de Fase A fusionada por el titular (con CI verde en GitHub tras activar el workflow).
2. `main` protegida (acción del titular).
3. Registro en DECISION_LOG de las decisiones NC-074…NC-079 (incluidas en esta PR).

## 10. Archivos modificados/creados

Raíz: `package.json`, `.nvmrc`, `.gitignore`, `.editorconfig`, `.prettierrc.json`, `.prettierignore`, `eslint.config.js`, `tsconfig.base.json`, `docker-compose.yml`, `.env.example`, `LICENSE`, `NOTICE.md`, `THIRD_PARTY_NOTICES.md`, `CONTRIBUTING.md`.
CI: plantilla en `docs/operations/CI_SETUP.md` (el archivo `.github/workflows/ci.yml` lo crea el titular; NC-079).
Apps: `apps/web/**` (8 archivos), `apps/admin/**` (8 archivos).
Services: `services/api/**` (8 archivos incl. Dockerfile), `services/worker/**` (5 archivos).
Packages: `packages/domain/**` (7), `packages/contracts/**` (5), `packages/config/**` (6).
Estructura: `db/migrations/README.md`, `tests/README.md`, `assets/README.md`.
Docs: 51, 52, 53; restauración de 8 READMEs de subcarpeta; actualización de `docs/README.md`, `docs/DECISION_LOG.md` y `MIGRATION.md`; nuevos `docs/operations/INSTALL.md`, `docs/operations/THREAT_MODEL.md` y `docs/operations/CI_SETUP.md`.

## 11. Revisión del titular (2026-12-03) — actualización posterior a la validación inicial

La auditoría completa y la secuencia de cierre se registran en `docs/implementation/54_PHASE_A_OWNER_AUDIT_2026-12-03.md`. Esta sección evita presentar los resultados históricos como si cubrieran los cambios recientes.

- Se corrigió `packages/config/src/env.ts`: un campo `required: false` sin valor/fallback ya no produce un error. Se añadieron tres casos de prueba (ausente, vacío y presente) en `env.test.ts`. **No están ejecutados**; el estado de validación de entorno vuelve a NOT VERIFIED.
- Se alineó `@types/node` de los cuatro workspaces que lo declaran a la major 22 para corresponder con `.nvmrc`.
- Se actualizó la documentación 40 para el repo privado y el monorepo real (`apps/web`, raíz de workspaces, salida `apps/web/dist`); se actualizó el manual 43 a la rama y PR del repositorio de producción.
- La validación inicial de §5 (Node 24.22.3/npm 11.19.1; 31 pruebas) es un **snapshot histórico** previo a los cambios anteriores. No cubre los nuevos tests ni prueba compatibilidad Node 22.
- En el entorno de auditoría posterior: Node 22.16.0/npm 10.9.2 presentes, pero `node_modules` ausente, Docker CLI ausente y acceso al registry npm fallido (`EAI_AGAIN registry.npmjs.org`). No se pudieron ejecutar format/lint/typecheck/test/build ni Compose.
- PR #1 permanece Draft. No hay workflow `.github/workflows/ci.yml`, lockfile, branch protection ni Preview URL verificados.

**Acción de cierre:** seguir la tabla de gates y el orden de trabajo en doc 54 §8–§9. No cambiar ningún criterio a VERIFIED hasta que el HEAD exacto haya pasado las pruebas pertinentes.
