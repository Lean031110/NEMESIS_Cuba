# Inventario de ramas y Pull Requests — 2026-12-08

> **HISTORICAL_SNAPSHOT — EVIDENCIA FECHADA.** Este documento conserva el estado, SHA, ramas, PR, pruebas y resultados del momento descrito en su contenido. No representa el estado actual de `main` ni autoriza a repetir acciones de integración/despliegue. Consulta [CURRENT_STATUS](../status/CURRENT_STATUS.md) y la fuente normativa del dominio antes de actuar.


## 0.4. Actualización 2026-12-10 — PR #39 (M5)

La rama `feature/notification-system-completion` integró `main` (`71e9eae`) en
`9a421e1` y resolvió los conflictos de `App.tsx`, `AuthPanel.tsx`, `GameView.tsx`,
`styles.css` y `package.json`. La entrega de notificaciones, teléfono, barrio y NPC
queda tokenizada y sin violaciones del sistema de diseño. Evidencia:
`docs/audit/M5_NOTIFICATIONS_2026-12-10.md`.

| PR | Rama | Estado | Decisión |
|---|---|---|---|
| #39 | `feature/notification-system-completion` | OPEN — merge de `main` resuelto; pendiente CI remoto y autorización | Integrar después de revisar el informe M5. No fusionar la rama de assets |
| #44 | `feat/public-portal-admin` | OPEN — limpia contra `main` anterior | Si #39 entra primero, renumerar `0018`/`0019` a `0023`/`0024` y rebasar |
| #40–#43 | cadena NPC | OPEN — apiladas | Rebasear después de #39; conservan `0020`–`0022` |

La rama de assets sigue separada y no se modifica en esta misión.


**Repositorio:** `Lean031110/NEMESIS_Cuba`
**Base de integración:** `main` @ `5c16356` (PR #34, chat) /
`1ee106a` (PR #30, docs) / `63a4c48` (PR #29, pruebas/docs)
**Ramas de integración:** `integration/verified-backend-foundation` (PR #23),
`feature/game-core-life-admin` (PR #25) y `feature/policy-engine` (PR #27)
**Método:** `git ls-remote`, `git merge-base --is-ancestor`, `git rev-list --count`,
`git diff --stat main...rama`, `git ls-tree`, `gh pr list --state all` y
`gh pr view`. No se usó el nombre de la rama como prueba: se comprobó ancestría y contenido.

## 0. Rama P0 en curso

| Rama | Base | Trabajo | Estado |
|---|---|---|---|
| `feature/p0-rewards-clock-integrity` | `3ab2f1a` | recompensas de misión cableadas, offset de siesta persistido, recuperación de reclamo, validación social, `PolicyGate` + `game_policy_decision`, Dockerfile, `/health/live` y `/health/ready` | MERGED vía PR #28 (`022c0aa`); rama remota eliminada |

No se ha borrado ninguna rama histórica. Las ramas con commits exclusivos
siguen documentadas abajo y no se cierran hasta integrar o justificar su
trabajo.

## 0.2. Actualización 2026-12-08 — PR #31

La rama `feature/social-network-kernel-lifecycle` se fusionó en `main` como
`05808af` (squash). Aporta:

- migración `0014_social_network.sql`: `game_profile`, `game_friend_request` y
  `game_profile_visit`;
- perfiles con visibilidad por campo, solicitudes idempotentes, amistad
  bilateral atómica, bloqueo, visitas diarias y administración social auditada;
- `Kernel` de ciclo de vida integrado en `services/api/src/server.ts`, con
  `/health/kernel` y readiness condicionada;
- 443 pruebas de workspace + laboratorios, E2E con kernel `READY` y demo
  reproducible.

La rama remota se eliminó tras la fusión. No se borró ninguna rama histórica.

## 0.3. Actualización 2026-12-08 — PR #33 y chat

| PR | Rama | Estado | Contenido |
|---|---|---|---|
| #33 | `fix/social-kernel-integrity` | MERGED (`5fcd8ad`) | kernel con reintentos/recuperación/tipos, salud real de módulos, auditoría social transaccional, versión optimista, `show_province`, migración 0015 |
| #34 | `feat/multilevel-chat-main` | MERGED (`5c16356`) | chat privado 1:1, canal nacional de solo lectura, canales `test_only`, idempotencia, cursor, bloqueo, mute, reportes, moderación auditada, WebSocket y migración 0016 |

`feat/multilevel-chat-main` se creó desde `main` después de fusionar #33 para
que el PR #34 contuviera solo el chat; GitHub eliminó esa rama tras el squash.
La rama antigua `feat/multilevel-chat` conserva el mismo trabajo más el commit
de #33 y queda como **integrada por equivalencia de parche**, pendiente de
cierre manual. La evidencia es `npm run test:all` con 511 pruebas de
workspace/laboratorio, E2E y demo, y auditoría de producción con 0
vulnerabilidades.

## 0. Hecho fundamental

El **PR #23** se fusionó en `main` el 2026-12-08 (squash
`00a8872b2e9bd43dd69ce2ccab3d53dacbd2f8f1`). Después se fusionaron el **PR #25**
(`8ec606c`, núcleo lúdico, NPC, misiones, eventos y social) y el **PR #27**
(`3dde162`, motor de políticas). `main` contiene el backend ejecutable, las
migraciones `0001`–`0011`, el demo y los laboratorios. Las ramas históricas
siguen auditadas abajo; su cierre requiere autorización del propietario.

## 0.1. Estado de Pull Requests al 2026-12-08

| PR | Rama | Estado | Decisión |
|---|---|---|---|
| #31 | `feature/social-network-kernel-lifecycle` | MERGED (`05808af`) | perfiles, amistad bilateral, visitas, admin social, migración 0014 y ciclo de vida del kernel |
| #30 | `docs/audit-pr-29` | MERGED (`1ee106a`) | registro de PR #29 en auditoría |
| #29 | `test/policy-gate-market` | MERGED (`63a4c48`) | gate en mercado estatal + robustez del test de heartbeat |
| #28 | `feature/p0-rewards-clock-integrity` | MERGED (`022c0aa`) | recompensas, siesta, social, gate y Docker |
| #23 | `integration/verified-backend-foundation` | MERGED (`00a8872`) | base backend integrada |
| #24 | `docs/final-status-2026-12-08` | MERGED | documentación |
| #25 | `feature/game-core-life-admin` | MERGED (`8ec606c`) | vida, NPC, misiones, eventos y social |
| #27 | `feature/policy-engine` | MERGED (`3dde162`) | motor de políticas |
| #26 | `feat/kernel-delivery-schema` | OPEN | necesita rebase: su `0003_kernel_event_deliveries.sql` choca con `0003_player_state.sql`; el outbox durable ya vive en `0002_outbox_durable_lease.sql`. No fusionar sin rediseñar la migración |
| #21 | `feature/economy-core` | OPEN | no fusionado; base histórica de #23; comparar antes de cerrar |
| #19 | `feature/world-kernel-foundation` | OPEN | no fusionado; comparar antes de cerrar |
| #18 | `feature/p2-account-auth-browser-e2e` | OPEN | no fusionado; comparar antes de cerrar |
| #17 | `feature/p2-authoritative-player-movement` | OPEN | no fusionado; comparar antes de cerrar |
| #15 | `feat/p1-api-migrations-worker` | OPEN | no fusionado; comparar antes de cerrar |
| #14 | `feature/ui-002-notification-queue-management` | OPEN | UI; fuera del alcance backend |
| #12 | `hardening/outbox-lease-expiry-heartbeat` | OPEN | superado por `0002` en `main` |
| #11 | `feature/web-visual-notifications` | OPEN | UI; fuera del alcance backend |
| #9 | `hardening/outbox-durable-lease-pg17` | OPEN | superado por `0002` en `main` |
| #8 | `docs/provincial-institutions-and-release-roadmap` | OPEN | documentación; revisar antes de integrar |
| #7 | `infra/neon-cloudflare-foundation` | OPEN | infraestructura; parte ya documentada en `docs/operations` |
| #6 | `feature/foundation-phase1-runtime` | OPEN | no fusionado; comparar antes de cerrar |

No se borró ninguna rama con commits exclusivos. Las ramas históricas se
conservan hasta que el propietario autorice su cierre.


## 0.4. Actualización 2026-12-07 — PR de integridad del chat

Rama `fix/chat-access-and-websocket-integrity`, basada en `main` @ `26f5acc`.
No reescribe historia ni elimina ramas. Contenido:

- migración `0017_chat_admin_announcements.sql`;
- amistad bilateral obligatoria en privados, historial protegido;
- no leídos reales, paginación `beforeSeq`/`hasMore`, cursores validados;
- límite global por jugador con lock de asesoría;
- avisos oficiales con `sender_kind='admin'` y ruta administrativa;
- WebSocket con `Origin` obligatorio, revalidación de sesión y deduplicación
  por `seq`;
- auditoría obligatoria en mutaciones de chat y prueba de rollback;
- pruebas nuevas en `tools/game-core/run.mjs` y `tools/migrations/run.mjs`.

Estado: lista para revisión; no se fusiona hasta que CI y revisión aprueben.

## 1. Leyenda de clasificación

| Código | Significado |
|---|---|
| A | Lista para integrar (CI verde y mergeable) |
| B | Necesita correcciones o revisión |
| C | Necesita completar pruebas |
| D | Depende de otra rama |
| E | Tiene conflictos |
| F | Trabajo duplicado o superado por otra rama |
| G | Experimento que debe quedar fuera de producción |
| H | No contiene trabajo útil adicional |
| I | Ya integrada; puede cerrarse tras autorización |

## 2. Ramas contenidas en la base verificada

Estas ramas son **ancestras** de `feature/economy-core` (`git merge-base --is-ancestor`
= sí). Su trabajo ya está dentro de la base; no se volvieron a fusionar.

| Rama | HEAD | PR | Evidencia | Clasificación | Acción |
|---|---|---|---|---|---|
| `feature/phase-a-foundation` | `3d48639` | #1 | 39 commits, 87 archivos; ancestra de runtime | I | Cerrar #1 cuando el propietario autorice |
| `feature/foundation-phase1-runtime` | `ef69810` | #6 | 32 commits, 23 archivos; ancestra de P1 | I | Cerrar #6 tras autorización |
| `feature/p2-authoritative-player-movement` | `b6fe7dc` | #17 | Movimiento autoritativo + Phaser 4; ancestra de P2.1 | I | Cerrar #17 tras autorización |
| `feature/p2-account-auth-browser-e2e` | `9482d18` | #18 | Identidad propia, sesiones y E2E; ancestra de economía | I | Cerrar #18 tras autorización |
| `hardening/outbox-durable-lease-pg17` | `4703907` | #9 | Lease durable y fencing; ancestra | I | Cerrar #9 tras autorización |
| `hardening/outbox-lease-expiry-heartbeat` | `e88aa26` | #12 | Heartbeat/expiración; ancestra | I | Cerrar #12 tras autorización |
| `hardening/runtime-pg17-evidence` | — | — | Evidencia PG17; ancestra | I | Cerrar sin PR si no aporta más |
| `docs/agent-guide-full-implementation-mode` | `f7ef2aa` | #16 | Fusionada en `main`; `main` se integró en esta rama | I | Ya integrada |
| `main` | `e7fb013` | — | Documentación canónica; merge resuelto y registrado | I | Base destino |

## 3. Ramas integradas por esta rama

| Rama | HEAD | PR | Qué aporta | Verificación | Clasificación |
|---|---|---|---|---|---|
| `feature/economy-core` | `4899ba4` | #21 | Núcleo económico, ledger, CADECA, mercados, impuestos, vivienda, worker, API, web, CI | CI del PR en verde; 46/46 laboratorio PG17 reproducido en esta rama | A (base) |
| `feature/world-kernel-foundation` | `5f18112` | #19 | `@nemesis/kernel`: registry, buses, orquestador, health, laboratorio causal TEST_ONLY | Merge + corrección de 8 errores de lint; build y 211 pruebas de workspace | I (integrada) |
| `infra/neon-cloudflare-foundation` | `8a52ab2` | #7 | Documentación Neon/Cloudflare y placeholders de entorno | Merge documental; no hay despliegue ni configuración Wrangler | I (solo documentación) |

## 4. Ramas pendientes o divergentes

| Rama | Relación con la base | Evidencia | Clasificación | Acción recomendada |
|---|---|---|---|---|
| `feature/economy-simulation-lab` | 2 commits únicos, 97 archivos | El laboratorio ya está presente en `economy-core` (`tools/economy-lab`: 95 archivos frente a 92); los commits son anteriores y divergentes | F | Cerrar como superada por #21; conservar resultados |
| `feat/p1-api-migrations-worker` | 1 commit único | El commit `ce11808` es solo documentación (7 archivos, 280 líneas); el código P1 ya está en la base | F | Cherry-pick documental si el propietario lo quiere; luego cerrar |
| `feature/economy-core-assembled` | 2 commits, 7 archivos | Versión temprana del núcleo económico, anterior a #21 | F | Cerrar como superada |
| `feature/economy-lab-merge` | 3 commits | Rama auxiliar de merge del laboratorio | H | Cerrar sin integrar |
| `transport/report` | 3 commits, 1 archivo | Solo `report-transport.txt` | H | Cerrar sin integrar |
| `transport/sync-p2` | 5 commits | Workflow temporal de transporte | H | Cerrar sin integrar |
| `transport/sync-p21` | 8 commits | Documentación de estado y transporte | H | Cerrar sin integrar |
| `probe/app-permissions` | 1 commit | Workflow de sondeo de permisos | H | Cerrar sin integrar |
| `docs/daily-review-2026-12-06` | 5 commits | Revisión diaria; `main` tiene documentación posterior | H | Cerrar sin integrar |
| `docs/daily-review-2026-12-07` | 6 commits | Revisión diaria; `main` tiene documentación posterior | H | Cerrar sin integrar |
| `docs/national-economy-world-foundation` | 69 commits, 128 archivos | Documentación económica nacional + laboratorio; conflictos documentales | B/D/E | Revisión del propietario; no es código de backend |
| `docs/provincial-institutions-and-release-roadmap` | 30 commits, 21 archivos | Documentación provincial; conflictos documentales | B/E | Revisión del propietario |
| `governance/nc-reconciliation` | 5 commits, 20 archivos | Reconciliación de IDs NC; necesaria por la colisión NC-074/075 | B | Integrar tras decisión del propietario |
| `art/visual-foundation-pack-2026-12-04` | 52 commits, 897 archivos, ~89k líneas | Paquete visual y assets; revisión estética humana pendiente | G | Mantener fuera del backend; fase visual posterior |
| `feature/ui-002-notification-queue-management` | 11 commits, 14 archivos | UI de notificaciones; depende de la web | B/D | Revisar en fase frontend |
| `feature/web-visual-notifications` | 5 commits, 9 archivos | Notificaciones visuales; depende de la web | B/D | Revisar en fase frontend |

## 5. Orden de integración restante

1. Autorización del propietario para fusionar la cadena verificada (AGENT_GUIDE §2).
2. `governance/nc-reconciliation`: resolver la colisión NC-074/075 antes de congelar decisiones.
3. `docs/national-economy-world-foundation` y `docs/provincial-institutions-and-release-roadmap`: integrar solo documentación aprobada, regenerando índices y estados.
4. Fase frontend: `feature/web-visual-notifications` y `feature/ui-002-notification-queue-management`.
5. Fase visual: `art/visual-foundation-pack-2026-12-04`, tras revisión estética y de licencias.
6. Cerrar ramas I y H con evidencia de que su trabajo está contenido o no aporta código.

## 6. Reglas de cierre aplicadas

- No se borró ninguna rama.
- No se hizo `force-push`.
- No se fusionó a `main`.
- No se declaró integrada una rama sin comprobar ancestría o contenido.
- Los conflictos documentales se resolvieron conservando ambos lados y registrando la colisión.
- La única rama con correcciones de código fue `feature/world-kernel-foundation`; se corrigieron 8 errores de lint y se volvió a ejecutar la suite.

## 7. Actualización 2026-12-07 — misión maestra

Esta sesión no creó ni borró ramas. Trabajó sobre
`integration/verified-backend-foundation` y dejó los cambios listos para commit.
No se pudo consultar ni modificar GitHub (403 por permisos de la integración), por
lo que el inventario de PRs de las secciones 2–4 sigue siendo el último snapshot
verificado.

| Rama | Estado actual | Último commit | Diferencia con `main` | Trabajo útil | Clasificación | Acción |
|---|---|---|---|---|---|---|
| `integration/verified-backend-foundation` | activa; commit local `1f8e957`; push remoto 403 | `1f8e957` | contiene la cadena completa | correcciones P0/P1, migración 0006, demo, pruebas y documentación | A/B | commit + PR cuando haya permiso |
| `feature/economy-core` | base de la integración | `4899ba4` | ancestra | economía, API, worker | I | conservar; PR #21 |
| `feature/world-kernel-foundation` | integrada | `5f18112` | ancestra | kernel | I | conservar |
| `infra/neon-cloudflare-foundation` | integrada (docs) | `8a52ab2` | ancestra | documentación Neon/Cloudflare | I | actualizar con la plantilla nueva |
| `feature/economy-simulation-lab` | divergente | — | 2 commits únicos | resultados de simulación | F | conservar resultados; no re-fusionar |
| `governance/nc-reconciliation` | pendiente | — | 5 commits | reconciliación NC | B | revisar antes de congelar |
| `art/visual-foundation-pack-2026-12-04` | pendiente | — | 52 commits | assets visuales | G | fuera del backend |

### Cambios de esta sesión que afectan la integración

- `db/migrations/0006_ledger_integrity.sql`: triggers de cuadre, inmutabilidad,
  reconciliación y marca de bootstrap.
- `packages/economy/src/{rulePolicy,money}.ts`: activación de reglas y aritmética
  exacta.
- `packages/economy-store/src/store.ts`: bootstrap atómico, cartera ausente como
  corrupción, presión de mercado, reposición acotada.
- `services/api`: `WORLD_ID`, gating de reglas, bootstrap al arrancar.
- `services/worker`: ciclos programados antes del bucle, recuperación acotada.
- `tools/ledger-hardening`, `tools/demo`: pruebas y demo reproducibles.
- Documentación: `docs/architecture`, `docs/database`, `docs/economy`,
  `docs/testing`, `docs/roadmap`, `docs/operations`.

### Reglas de cierre mantenidas

- No se borró ninguna rama.
- No se hizo `force-push`.
- En la sesión del 2026-12-07 no se fusionó a `main`; la integración se completó
  en el PR #31 (2026-12-08).
- No se declaró integrada una rama sin ancestría o contenido.
- Las ramas con commits exclusivos (`governance/nc-reconciliation`,
  `art/...`, `docs/...`) se conservan.

## 8. Actualización 2026-12-08 — rama de experiencia de dos jugadores

| Rama | Estado | Último commit | Diferencia con `main` | Trabajo útil | Clasificación | Acción |
|---|---|---|---|---|---|---|
| `feature/two-player-phone-experience` | activa, no fusionada, publicada; PR #38 en Draft | `8964dd7` (código/pruebas) + `57fe139` (documentación) | commits de código/pruebas + documentación; ver `git log` | teléfono React/Phaser, Gente, Chat, WebSocket, E2E de dos jugadores, bloqueo, privacidad, aislamiento por conversación y correcciones de backlog | A (CI 12/12 PASS; pendiente revisión) | revisión independiente; no fusionar todavía |

**Base:** `main` @ `38f53d2` (PR #36).
**Verificado en la rama:** build, typecheck, lint, formato, 333 pruebas de
workspace, 178 de laboratorios PostgreSQL, migraciones `0016 → 0017`, demo y
E2E Chromium en tres viewports más dos jugadores.
**Publicación:** rama remota `feature/two-player-phone-experience` publicada y PR **#38** abierta en Draft: https://github.com/Lean031110/NEMESIS_Cuba/pull/38
**CI del repositorio:** 12/12 checks PASS (Node 22, P1/P2 PG17/PG18, ledger PG17/PG18, economía PG17/PG18, Chromium, contenedor y secretos). **Pendiente antes de fusionar:** revisión independiente. No fusionar todavía.
**No se borró ni se hizo `force-push` en ninguna rama.** El HEAD final de la
rama incluye este documento además del commit de código.
