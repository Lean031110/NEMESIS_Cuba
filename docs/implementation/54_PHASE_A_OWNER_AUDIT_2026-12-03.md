> **Nota de vigencia (2026-12-10):** este informe describe la auditoría de 2026-12-03. El repositorio era privado entonces; desde 2026-12-10 es público y el software usa PolyForm Strict 1.0.0 (LEG-001). Las referencias a «privado» y la recomendación de no hacerlo público son históricas.

# 54 — Auditoría del titular de Fase A y plan de cierre

> **Estado documental:** CONTEXTO HISTÓRICO. Este documento describe una fase anterior y no es fuente de estado vigente. Prevalece `docs/status/CURRENT_STATUS.md`; la evidencia actual está en `docs/audit/TEST_EVIDENCE_2026-12-10.md`.

**Fecha de revisión:** 2026-12-03 (America/Havana).  
**Repositorio:** `Lean031110/NEMESIS_Cuba` (privado).  
**Rama:** `feature/phase-a-foundation`.  
**PR:** [#1 — Fase A](https://github.com/Lean031110/NEMESIS_Cuba/pull/1) — abierta, Draft, base `main`.  
**HEAD observado al iniciar esta auditoría:** `6ba4346ca85397c9b11c35253754d8e868417e60`.  
**Naturaleza:** auditoría técnica y documental; no es certificación de producción ni aprobación de release.

## 1. Dictamen ejecutivo

La entrega inicial del agente es una base útil y está correctamente separada en un repositorio independiente. La PR #1 sigue siendo mergeable según GitHub, pero **no debe fusionarse todavía**: no hay workflow CI activo, no hay lockfile, el stack Docker Compose no se ha probado, las pruebas reportadas originalmente usaron Node 24 aunque el proyecto declara Node 22, y la auditoría encontró un defecto real en la semántica de variables opcionales. Se corrigió el defecto y se añadieron pruebas, pero el entorno actual no permitió ejecutar el conjunto de pruebas.

La decisión del titular es mantener la PR en Draft hasta cerrar los gates de la sección 8. No se modifica `main`, no se despliega producción y no se amplían permisos de GitHub App automáticamente.

## 2. Estado de GitHub comprobado

| Elemento | Evidencia de la revisión | Estado |
|---|---|---|
| Repo `Lean031110/NEMESIS_Cuba` | Metadatos API: privado; rama por defecto `main`; permisos admin/push del agente | VERIFIED |
| Rama `feature/phase-a-foundation` | Comparación contra `main`: 22 commits ahead, 0 behind antes de las últimas actualizaciones documentales | VERIFIED en ese snapshot |
| PR #1 | `open`, `merged=false`, `draft=true`, `mergeable=true`, base `main` | VERIFIED |
| CI GitHub Actions | Sin `.github/workflows/ci.yml`; lista de checks del HEAD inicial vacía | BLOCKED |
| Lockfile | No existe `package-lock.json` en la PR auditada | BLOCKED |
| Cloudflare Worker Preview | Sin integración, configuración Wrangler ni URL comprobada | NOT CONFIGURED |
| Protección de `main` | No se obtuvo evidencia de una ruleset activa | NOT VERIFIED |
| Docker Compose | No ejecutado en entorno con Docker | NOT TESTED |

`mergeable=true` solo indica que GitHub considera resoluble el merge; no significa que las pruebas, CI, seguridad o revisión técnica estén aprobadas.

## 3. Correcciones aplicadas durante la auditoría

Los cambios siguientes se hicieron **solo en `feature/phase-a-foundation`**, nunca en `main`:

| Cambio | Commit | Estado |
|---|---|---|
| Corregir `readEnv`: campo opcional ausente/vacío ya no produce issue; fallback sigue teniendo precedencia | `489655b6aef6a9ce09e848239aac672dc754e8d2` | IMPLEMENTED; sin pruebas ejecutadas |
| Añadir pruebas para opcional ausente, vacío y presente | `b276025e0c3f17ff00c29fd76f66e55f50a30f2e` | IMPLEMENTED; sin pruebas ejecutadas |
| Actualizar estrategia CI/preview al repositorio y monorepo actuales | `d667c944440971092577aa6bcfd4334fa70f7e65` | IMPLEMENTED; revisión posterior requerida |
| Actualizar política diaria al repositorio, la PR y los permisos actuales | `0c554be86a2715a82c8167fc6af7a7767d34fa6f` | IMPLEMENTED |
| Alinear `@types/node` a Node 22 en config/domain/api/worker | `ab7dfca3230ac931b36fa0cf9fe59692b01841f0`, `6fe2570a240bfa47973088a2340391756066ebbb`, `e51f11dcbe34988a3475762a1bf8da47e82ca0ac`, `6353f2b5d0647685340dc82df0282d0d4fdd8dcf` | IMPLEMENTED; typecheck pendiente |
| Actualizar índice para el repositorio productivo y la auditoría | `6ba4346ca85397c9b11c35253754d8e868417e60` | IMPLEMENTED |

No se fabricó un lockfile ni se declaró una prueba verde sin ejecutarla.

## 4. Verificación del entorno de esta auditoría

El entorno de revisión dispone de Node `v22.16.0` y npm `10.9.2`, coherentes con la línea Node 22/npm 10 prevista. Sin embargo:

- No hay `node_modules` instalado en el entorno de revisión.
- `docker` no está instalado.
- La consulta al registro npm terminó en `EAI_AGAIN registry.npmjs.org`; no se pudo descargar dependencias.
- Por estas razones no se ejecutaron Prettier, ESLint, TypeScript, Vitest, build ni Docker Compose sobre los cambios recientes.

La evidencia anterior de 31 pruebas y builds PASS corresponde al snapshot inicial validado por el agente con Node 24.22.3/npm 11.19.1. No sustituye la verificación nueva con Node 22.

## 5. Hallazgos técnicos y riesgos

### 5.1 Variables de entorno — corrección realizada, validación pendiente

El contrato `EnvFieldSpec.required=false` indicaba que un campo podía omitirse, pero `readEnv` devolvía un issue cuando no había valor ni fallback. Ahora los opcionales ausentes se omiten del resultado; los campos obligatorios ausentes siguen fallando y los fallbacks definidos se aplican. Hay tests para los tres casos, pero deben ejecutarse en CI/local Node 22 antes de pasar a VERIFIED.

### 5.2 Node y definiciones de tipos

`.nvmrc` fija Node 22 y la CI de la plantilla solicita Node 22. La primera entrega utilizó `@types/node ^24` en cuatro workspaces y la prueba local fue hecha con Node 24. Se alinearon las definiciones a `^22.0.0`. El agente debe regenerar lockfile e instalar con Node 22 para comprobar compatibilidad real.

### 5.3 Lockfile y reproducibilidad

No existe `package-lock.json`. No debe escribirse manualmente ni inventarse: debe generarse con npm 10 sobre el árbol real de dependencias, revisarse y someterse a `npm ci`. Hasta entonces la instalación con `npm install` puede resolver versiones distintas en días diferentes. REQ-A-010 sigue BLOCKED.

### 5.4 CI ausente

El archivo `.github/workflows/ci.yml` no está en la PR. El agente registró un 403 por falta del permiso específico Workflows y dejó la plantilla en `docs/operations/CI_SETUP.md`. No intentar eludir el permiso. El titular debe crear el workflow desde GitHub o conceder únicamente el permiso Workflows a la GitHub App para este repositorio. La plantilla se debe actualizar para usar `npm ci` después de que exista el lockfile.

### 5.5 Docker Compose y API

`docker-compose.yml` declara PostgreSQL y un contenedor API. La API de Fase A expone `GET /health`, pero no conecta ni consulta PostgreSQL; eso es correcto para el alcance mínimo, pero no debe describirse como backend persistente funcional. Falta ejecutar validación de configuración, arranque, healthchecks y apagado/reset en un entorno Docker. La integración real API↔PostgreSQL corresponde a la fase de dominio/persistencia.

### 5.6 Contratos y utilidades menores

Hallazgos no bloqueantes de Fase A, que deben entrar en el backlog técnico:
- `isEventEnvelope` comprueba que timestamps sean cadenas no vacías, pero no demuestra que sean ISO-8601 válidas; endurecer el schema de evento antes de depender de él para persistencia/replay.
- `formatMinorUnits` debe rechazar o manejar explícitamente valores que no sean enteros seguros, para no formatear cantidades inválidas.
- El módulo del worker escribe un mensaje al importarse; evitar efectos secundarios de importación y separar `main` de funciones puras.
- El Dockerfile debe revisarse en la etapa de endurecimiento: usuario no root, dependencias reproducibles, señales/cierre limpio y healthcheck cuando el servicio tenga contrato operativo.

## 6. Web de pruebas automática: decisión y configuración

Se mantiene **Cloudflare Workers Builds + Workers Static Assets + Worker Previews** para el frontend. La documentación oficial confirma builds al hacer push, previews para ramas no productivas y actualización de la Preview URL al hacer nuevos pushes a la misma rama. El plan Free documenta 3.000 minutos de build al mes, un build concurrente y 20 minutos de timeout; esto solo cubre el pipeline de build, no el MMO ejecutándose.

Configuración del monorepo que deberá probar el agente:
- repositorio: `Lean031110/NEMESIS_Cuba`;
- raíz: raíz del monorepo;
- workspace: `@nemesis/web`;
- comando de build de la web: `npm run build -w @nemesis/web`;
- salida: `apps/web/dist`;
- Node 22 y lockfile;
- Wrangler config versionada, assets SPA y comando Preview validado;
- preview con fixtures sintéticos; no usar datos/secretos de producción.

La rama productiva de Cloudflare debe ser una rama de release protegida, no `main` mientras no exista autorización de publicación. La app `apps/admin` no se expone públicamente hasta tener autenticación, MFA, RBAC o protección equivalente de Cloudflare Access. No hay cuenta Cloudflare conectada desde este entorno ni se creó una URL preview.

GitHub Pages no era la recomendación para el repositorio privado en GitHub Free en esa fecha. El repositorio es público desde 2026-12-10; esta recomendación histórica ya no aplica.

## 7. Dictamen de producto y monetización

La arquitectura de producto sigue siendo coherente con las decisiones NC vigentes: juego 2D ligero, servidor autoritativo, NPC simulados por niveles, economía CUP/NEM/CUP-R con gates, Revolico informal separado del Mercado Estatal, hogares instanciados, energía y apagones, social graph, elecciones ficticias, radio y panel administrativo.

Para financiar operación sin pay-to-win, conservar como vías principales:
1. donaciones voluntarias sin recompensa de poder;
2. cosméticos y personalización no comerciables;
3. anuncios/patrocinios claramente señalados y limitados;
4. campañas publicitarias de negocios dentro del mundo, con reglas transparentes;
5. radio premium solo con derechos adecuados para composición, máster, distribución y territorio.

No vender CUP, energía, productividad, inventarios, seguidores, alcance orgánico, votos, probabilidades, transporte esencial ni ventaja económica. Las compras de NEM y las donaciones reales permanecen apagadas hasta pasar legalidad, proveedor, territorio, impuestos, devolución y distribución. El ingreso publicitario pagado con CUP ficticio es un sumidero de moneda de juego, no ingreso real para pagar hosting.

## 8. Puertas obligatorias para cerrar Fase A

| Gate | Acción necesaria | Estado |
|---|---|---|
| F0-A1 | Ejecutar format, lint, typecheck, tests y build con Node 22/npm 10 tras los cambios | BLOCKED por registro npm inaccesible en esta revisión |
| F0-A2 | Generar y comprometer `package-lock.json` real; verificar `npm ci` | BLOCKED |
| F0-A3 | Activar CI GitHub Actions con permisos mínimos; obtener run/check PASS del HEAD actual | BLOCKED |
| F0-A4 | Ejecutar Docker Compose, Postgres healthcheck y API `/health`; documentar reset | NOT TESTED |
| F0-A5 | Actualizar estado/índice/checklist con evidencias, no con supuestos | IN PROGRESS |
| F0-A6 | Conectar Worker Preview desde Cloudflare y comprobar dos pushes a la misma rama | NOT CONFIGURED |
| F0-A7 | Proteger `main` con PR obligatoria y el check real de CI | NOT VERIFIED |
| F0-A8 | Revisión humana de PR #1 y merge solo después de gates anteriores | BLOCKED |

**No comenzar Fase B sobre `main` hasta cerrar F0-A1…F0-A5 y proteger la rama.** Los trabajos de implementación pueden prepararse en la rama de PR, pero no se declara Fase A cerrada por tener archivos y tests históricos.

## 9. Continuación ordenada para el agente de programación

1. Verificar estado actual de PR #1 y HEAD; conservar cambios del titular.
2. Ejecutar `npm install` con Node 22/npm 10, generar y comprometer el lockfile; luego ejecutar `npm ci`.
3. Ejecutar `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm run test` y `npm run build`; arreglar fallos y repetir la suite completa.
4. Ajustar `docs/operations/CI_SETUP.md` a npm ci/lockfile y añadir los nombres reales de los checks. No tocar `.github/workflows/` si sigue faltando permiso Workflows.
5. Cuando el workflow esté activo, confirmar checks verdes en el HEAD más reciente y branch protection con el nombre exacto del job.
6. Ejecutar Compose en un host Docker. No inventar conexión de DB: comprobar qué hace realmente la API y documentar que la persistencia se integra después.
7. Preparar Wrangler/Static Assets y probar Workers Builds en una rama/PR solo tras autorización del propietario sobre el repo privado. Admin debe permanecer privado.
8. Actualizar checklist 42, CURRENT_STATUS, doc 53, doc 40 y este informe con SHA, runs y resultados concretos.
9. Mantener PR Draft hasta revisión final y no fusionar automáticamente.

## 10. Fuentes oficiales consultadas

- Cloudflare GitHub integration: https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/github-integration/
- Cloudflare build branches y previews: https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/
- Cloudflare Workers Builds: https://developers.cloudflare.com/workers/ci-cd/builds/
- Cloudflare Workers Builds limits & pricing: https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/
- Cloudflare Static Assets: https://developers.cloudflare.com/workers/static-assets/
- GitHub Actions billing: https://docs.github.com/en/actions/concepts/billing-and-usage
- GitHub Pages plan eligibility: https://docs.github.com/en/pages/getting-started-with-github-pages

La fecha de consulta de las fuentes web es 2026-12-03. Las cuotas y políticas deben revalidarse al configurar el servicio.
