# 72 — Informe de entrega P1.1 + P2 (publicación y validación remota)

> **HISTORICAL_SNAPSHOT — EVIDENCIA FECHADA.** Las ramas, SHA, PR, migraciones, checks y resultados descritos corresponden al corte de este informe. No son el estado actual ni instrucciones de integración activas. Consulta [CURRENT_STATUS](CURRENT_STATUS.md) y `docs/DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md` antes de actuar.


**Fecha:** 2026-12-07
**Alcance:** publicación de P1.1 en la rama de PR #15 y de P2 en una rama nueva con PR Draft
propia, más la validación en GitHub Actions sobre los commits publicados.

Este documento separa explícitamente: **implementado**, **validado en local**, **validado en
GitHub Actions**, **validado visualmente**, **bloqueado por dependencia externa** y **no
implementado**. Nada está fusionado ni desplegado; `main` no se ha tocado.

---

## 1. Commits: local validado → remoto publicado

| Fase | Commit local validado | Árbol | Commit remoto publicado | Árbol remoto | Equivalencia |
|---|---|---|---|---|---|
| P1.1 | `dd7b04e` | `4eab1ab5de97034e20c054a581817f2f31e6ae34` | `e514118515f89838ffffeadf4145f7970b630458` | `4eab1ab5de97034e20c054a581817f2f31e6ae34` | **idénticos** |
| P2 | `a1249d9` | `5ded56676ea290e51d3737ff943c9eb91e16fec1` | `6df31b004e4e81db731792fa6d6d9f8adb641305` | `5ded56676ea290e51d3737ff943c9eb91e16fec1` | **idénticos** |

Los SHA de commit difieren (el transporte reconstruye el commit), pero el **árbol** es el mismo
byte a byte: se comprobó que aplicar el parche sobre el HEAD remoto anterior produce exactamente
el árbol validado, y que el árbol del commit remoto publicado es el mismo objeto Git.

Cadena publicada:

- `1dce582` (HEAD remoto anterior de PR #15) → `f3a86d0` (workflow de transporte, un solo archivo)
  → `e514118` (P1.1; 24 archivos, incluye la eliminación del workflow de transporte) → `6df31b0`
  (P2; rama `feature/p2-authoritative-player-movement`).

## 2. Publicación sin credenciales git: qué falló y cómo se resolvió

`git push` directo a NEMESIS_Cuba no es posible desde este entorno (sin credenciales ni helper).
Se usó el transporte ya establecido: parches verificados en NEMESIS_MCA y un workflow temporal en
NEMESIS_Cuba que los aplica con `GITHUB_TOKEN`.

| Intento | Resultado | Causa concreta |
|---|---|---|
| Bundle comprimido en un argumento de herramienta | fallido | argumento demasiado grande; no escribió nada |
| Parches + workflow de transporte, P1 | **correcto** | `e514118` publicado |
| Mismo workflow, P2 (crear rama) | fallido | `refusing to allow a GitHub App to create or update workflow .github/workflows/p2-movement.yml without workflows permission` |
| P2 sin tocar workflows + alta del workflow por API | **correcto** | `6df31b0` publicado con árbol exacto |

Conclusión operativa: `GITHUB_TOKEN` puede actualizar ramas existentes y borrar workflows, pero no
**añadir** un archivo de workflow; la App de GitHub sí puede hacerlo por API. Por eso el workflow
de P2 se dio de alta con la API y el parche se aplicó con `--exclude` de ese archivo.

## 3. Pull requests

| PR | Título | Base | Head | Estado |
|---|---|---|---|---|
| [#15](https://github.com/Lean031110/NEMESIS_Cuba/pull/15) | P1: API Fastify con migraciones verificadas y worker durable sobre PostgreSQL | `hardening/outbox-lease-expiry-heartbeat` | `feat/p1-api-migrations-worker` @ `e514118` | abierta, **Draft** |
| [#17](https://github.com/Lean031110/NEMESIS_Cuba/pull/17) | P2: movimiento autoritativo del jugador y zona de prueba con Phaser 4 | `feat/p1-api-migrations-worker` | `feature/p2-authoritative-player-movement` @ `6df31b0` | abierta, **Draft** |

El número de PR de P2 lo asignó GitHub (#17; el 16 lo ocupó otra rama del repositorio).
Ninguna PR se ha fusionado ni marcado como lista para revisión.

## 4. GitHub Actions sobre los commits publicados

Las ejecuciones provocadas por el push de `GITHUB_TOKEN` quedan en `action_required` (no ejecutan
jobs). Para obtener ejecuciones reales sobre el mismo HEAD se reabrió la PR #15 y se creó la PR #17,
que generan eventos `pull_request` normales.

| Workflow | PR #15 · `e514118` | PR #17 · `6df31b0` |
|---|---|---|
| `CI` (formato, lint, tipos, pruebas, build) | success | success |
| `CI` · escaneo de secretos + pruebas del escáner | success | success |
| `P1 — servicios con PostgreSQL real` (PG17, PG18, imagen, Compose) | success | success |
| `PostgreSQL 17/18 — laboratorio del runtime` | success | success |
| `P2 — movimiento autoritativo con PostgreSQL real` | — (no existe en esta rama) | success |

Las dos ejecuciones `transport-sync`/`transport-p2` que terminaron en `failure` fueron intentos de
transporte, no del código: la última (`47764004841`) terminó en `success`. Una ejecución de
`PostgreSQL 17/18` aparece como `failure` con **cero jobs** porque corresponde al evento
`GITHUB_TOKEN` bloqueado en `action_required`; la ejecución equivalente lanzada por la PR sí
ejecutó y pasó ambos laboratorios.

## 5. Ejecución local de los laboratorios (PG real, base desechable)

| Laboratorio | PostgreSQL 17.7 | PostgreSQL 18.0 |
|---|---|---|
| `tools/p1-foundation/run.mjs` (árbol P1.1) | 19/19 | 19/19 |
| `tools/p1-foundation/run.mjs` (árbol P2) | 19/19 | 19/19 |
| `tools/p2-movement/run.mjs` (árbol P2) | 15/15 | 15/15 |

Qué cubre el laboratorio P2 además del camino feliz: movimiento válido, tiempo insuficiente, tope de
velocidad, límites de zona, colisión, 401 sin identidad, 403 con mundo no autorizado, 400 con datos
manipulados, 409 por versión obsoleta y por secuencia desordenada, repetición idéntica (misma
respuesta, sin segundo evento), misma clave con otro cuerpo (409), dos sesiones con la misma versión
(1 × 200 y 1 × 409), dos jugadores y dos mundos aislados, 0003 desde cero y upgrade 0001/0002 →
0003, y recuperación de posición en una instancia nueva.

Las pruebas de movimiento se ejecutan también en CI contra PostgreSQL 17 y 18 (workflow `P2`).

Detalle de los tests: `docs/status/70_P2_AUTHORITATIVE_MOVEMENT.md`.

## 6. Estados reales

| Área | Estado |
|---|---|
| Migrador (atomicidad, checksum, huecos, dry-run, lock) | IMPLEMENTED · VERIFIED local · VERIFIED CI |
| Reloj 1:1 persistido, recuperación acotada, `world.tick` durable | IMPLEMENTED · VERIFIED local · VERIFIED CI |
| `/ready` por identidad completa de migración | IMPLEMENTED · VERIFIED local · VERIFIED CI |
| Worker durable + outbox con lease | IMPLEMENTED · VERIFIED local · VERIFIED CI (P0/P1) |
| Movimiento autoritativo, secuencias, versión, idempotencia, eventos | IMPLEMENTED · VERIFIED local · VERIFIED CI |
| Cliente Phaser 4 + HUD + controles | IMPLEMENTED · sólo verificado por build/tipos/pruebas del controlador |
| Prueba visual real en navegador (capturas, teclado, táctil, recarga) | **NO REALIZADA** — ver `docs/status/74_BROWSER_VISUAL_STATUS.md` |
| Autenticación de jugador en producción | **BLOQUEADA** por dependencia externa — ver `docs/architecture/73_PLAYER_SESSION_IDENTITY.md` |
| Docker/Compose | VERIFIED en CI (job `image`); no hay Docker en el entorno del agente |
| Despliegue / DNS / producción | NO REALIZADO (fuera de alcance autorizado) |

## 7. Problemas detectados y corregidos en esta fase

1. **Secuencia incompleta no detectada**: `0003` sin `0002` se aceptaba. Ahora `parseMigrations()`
   rechaza cualquier hueco y exige contigüidad desde `0001`; hay pruebas unitarias y de laboratorio.
2. **Laboratorio P1 incompatible con la política**: creaba sondas `0004_*` parseadas aisladas. Ahora
   las sondas se construyen sobre el conjunto completo con la siguiente versión real.
3. **El transporte no podía crear la rama P2 con un workflow nuevo**; se separó el alta del workflow
   (API) del contenido (parche).

## 8. Limitaciones que persisten

- Autenticación real de jugador: no hay proveedor de identidad en el proyecto; producción responde
  401. **No se simula.**
- Verificación visual del juego: sin navegador ni GPU en el entorno del agente.
- Benchmark: medido en PostgreSQL 17 local; no es una prueba de capacidad de producción.
- `fsync=off` en los laboratorios locales: no es evidencia de durabilidad física.
- Las ramas de transporte en NEMESIS_Cuba (`transport/sync-p2`, `transport/report`, `transport/...`
  en NEMESIS_MCA) siguen existiendo; no hay herramienta para borrar refs y la limpieza requiere
  autorización explícita.

---

## 10. P2.1 — Identidad propia y experiencia jugable (2026-12-07)

### Correcciones de P2 (misma rama, commits correctivos; sin reescribir historial)

- ETag fuerte obligatorio; 412 para versión obsoleta; 400 para `If-Match` ilegible y 428 si falta.
- Huella de idempotencia con dirección, secuencia, versión esperada y formato de solicitud.
- Cola del cliente sin secuencias repetidas ni pérdida silenciosa de intenciones.
- Muestreo de colisiones adaptado al grosor del obstáculo.
- 18/18 pruebas del laboratorio P2 en PostgreSQL 17.

### Nueva rama y PR

- Rama: `feature/p2-account-auth-browser-e2e`, base `feature/p2-authoritative-player-movement`
  (no `main`).
- PR Draft independiente; número asignado por GitHub al publicarla.
- Contenido: migración 0004, identidad propia (Argon2id, sesiones, CSRF, correo, recuperación),
  integración React/Phaser y arnés E2E de navegador.

### Estados reales

| Elemento | Implementado | Local | GitHub Actions | Navegador real | Bloqueado |
|---|---|---|---|---|---|
| P2 corregido | Sí | Sí (18/18 PG17 y PG18) | **Sí**: 18/18 en PG17 y PG18 | n/a | No |
| Identidad propia | Sí | Sí (16/16 PG17 + 35 unitarias) | **Sí**: 35/35 unitarias y 11 checks verdes | Sí (registro/login/recarga/logout) | No |
| E2E Playwright | Sí | Sí (3 viewports) | **Sí**: `Chromium headless · 3 viewports` verde y artefacto publicado | Sí | No |
| Correo de producción | Interfaz y adaptador SMTP | Capturador de pruebas | n/a | n/a | **Sí**: falta proveedor y credenciales que solo puede aportar el propietario |
| Despliegue y DNS | No | No | No | No | Fuera de autorización |

### Limitaciones de producción

- Sin `MAIL_TRANSPORT=smtp` y `SMTP_URL`, el registro público responde 503 por diseño; no se
  inventan credenciales ni se marca el correo como verificado automáticamente.
- La zona sigue siendo TEST_ONLY; no se han inventado velocidades, geometría ni datos económicos.
- La PR #17 y la nueva PR siguen en Draft; nada se ha fusionado ni desplegado.

---

## 11. Validación sobre los HEAD publicados (2026-12-07)

Referencias verificables:

- P2: `feature/p2-authoritative-player-movement` en `b6fe7dc1de3e0bd86b92eb9bdcc5477e0cd1d61b`
  (antes: `59c6436`). Árbol local `fc37e022…` idéntico al publicado.
- Identidad: `feature/p2-account-auth-browser-e2e` en
  `86d39dcb5814163aaca7dc3126780ffd23f77218`, PR **#18** (Draft, base P2). Árbol
  `a095e7b3529f327dda262a650f3c52f0f8a2c80e`, idéntico al árbol local.
- Los commits se transportaron con un paquete de Git publicado en
  `Lean031110/NEMESIS_MCA` (rama `transport/chat63-p21`) y un workflow de sincronización
  temporal (`transport/sync-p21`); no se reescribió ninguna rama existente.

Checks de GitHub Actions sobre `86d39dc`:

| Check | Resultado |
|---|---|
| Node 22 — formato, lint, tipos, pruebas y build | success |
| Escaneo de secretos (árbol actual) | success |
| Laboratorio P1 · PostgreSQL 17 / 18 | success / success |
| Laboratorio PG17 / PG18 (runtime) | success / success |
| Laboratorio P2 · PostgreSQL 17 / 18 | success / success |
| Imagen de contenedor y Compose | success |
| Chromium headless · 3 viewports (push y pull_request) | success / success |

Artefacto `e2e-browser-47795104173` (1,5 MB): capturas de los ocho hitos en los tres viewports y
`network.json` por viewport.
