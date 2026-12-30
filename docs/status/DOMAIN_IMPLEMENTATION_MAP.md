# Mapa de implementación por dominio — corte 2026-12-29

**Base:** `main@d1a0ccd544dacbda7a48448fe2db0c02d40f7abc`.
**Regla:** `main` es la verdad de implementación. Una decisión aprobada no prueba código; una PR abierta no es `main`; un test de otro SHA no prueba este SHA.
**Estados:** `IMPLEMENTED` (código en `main`), `VERIFIED` (pruebas PASS con evidencia), `PARCIAL`, `PILOTO`, `SPECIFIED`, `APROBADO NO IMPLEMENTADO`, `PENDIENTE EN PR`, `BLOQUEADO`, `HISTÓRICO/SUPERSEDED`.
**Detalle de PR:** [OPEN_PRS_AND_BRANCHES_2026-12-28](OPEN_PRS_AND_BRANCHES_2026-12-28.md). **Auditoría:** [DOCUMENTATION_AUDIT_AND_RECONCILIATION_2026-12-28](../audit/DOCUMENTATION_AUDIT_AND_RECONCILIATION_2026-12-28.md).

## 1. Resumen

| # | Dominio | Estado en `main` | Decisión | Contrato | Implementación | Prueba |
|---|---|---|---|---|---|---|
| 1 | Monorepo, build y CI | IMPLEMENTED · VERIFIED | — | `package.json` | `apps/`, `services/`, `packages/` | CI 19 checks |
| 2 | Identidad, cuentas y privacidad | IMPLEMENTED · VERIFIED | NC-012/015/082–088 | `docs/architecture/73`, `75` | `0004`, `services/api/src/auth.ts` | `auth.test.ts`, `tools/auth-lab` |
| 3 | Portal público y contenido editorial | IMPLEMENTED · VERIFIED | NC-023/024 | `docs/architecture/74` | `apps/web/src/public`, `portal.ts`, `0025` | `portal.test.ts`, `tools/portal-lab` |
| 4 | Administración, MFA y moderación | IMPLEMENTED · VERIFIED | NC-024/051 | `docs/architecture/ADMIN_OPERATIONS.md` | `apps/admin`, `admin*.ts`, `0026` | `tools/admin-lab`, `test:admin-ui` |
| 5 | Reloj continuo y siesta | IMPLEMENTED · VERIFIED en CI | NC-101/102 | `WORLD_MOVEMENT_CAMERA_AND_CONTINUOUS_TIME.md` | `0032`, `packages/game-store`, #114 | `game.test.ts` (404 pausa), `tools/game-core` |
| 6 | Movimiento por destino y cámara | IMPLEMENTED · VERIFIED en CI | NC-103/105 | `docs/architecture/71` + WORLD… | `0031`, `movement.ts`, #110 | `tools/p2-movement`, AUD-01–08 |
| 7 | Barrio Phaser e interiores | IMPLEMENTADO · PARCIAL (fase 2) | NC-100 | `docs/world/FIRST_NEIGHBORHOOD.md`, `docs/art/INTERIORS_SYSTEM.md` | #123 y #155 en `main` | E2E 5 viewports; `interior*.test.ts` |
| 8 | Geografía nacional jugable | PILOTO / NO EN MAIN | NC-003 | `docs/05` | Catálogo y 16 orígenes; sin geometría jugable | `tools/world-content/tests` |
| 9 | Interiores, puertas y streaming | PARCIAL EN MAIN · STREAMING EN PR | NC-104 | `docs/art/INTERIORS_SYSTEM.md` | #155: 5 plantillas y puertas; streaming en #126/#127/#130/#135 | `InteriorScene.test.ts`, `interiorSession.test.ts` |
| 10 | Economía, ledger y CADECA | IMPLEMENTED · VERIFIED | NC-026/090–096 | `docs/25`, `economy/ECONOMY_MODEL.md` | `0005/0006`, `packages/economy*` | `tools/economy-core`, `ledger-hardening` |
| 11 | Economía nacional viva | IMPLEMENTED · VERIFIED | ECON-110–130 | `docs/economy/85` | `0030`, `packages/economy-world`, worker | `tools/economy-world` (20/20) |
| 12 | NPC determinista | IMPLEMENTED base · PARCIAL | NC-030/097–100 | `docs/world/NPC_AUTONOMY.md` | `0008/0020–0022`, `packages/npc` | `tools/npc-lab`, E2E |
| 13 | IA nativa sin LLM | APROBADA · SPECIFIED · PARCIAL | AI-001 | `AI_ARCHITECTURE.md` | Base NPC; sin conversación ni 12 inteligencias | #142 pendiente |
| 14 | Social, chat y notificaciones | IMPLEMENTED · VERIFIED | NC-022/096 | `docs/architecture/CHAT.md`, `notifications/README.md` | `0014–0019`, paquetes y worker | `tools/notifications-lab`, E2E |
| 15 | Misiones y eventos | IMPLEMENTED base | NC-048 | `docs/29` | `0009`, `missions.ts`, `events.ts` | `missions.test.ts`, `events.test.ts` |
| 16 | Assets, licencias y pipeline | PIPELINE IMPLEMENTED · RECURSOS NO APROBADOS | ASSET-LICENSE | `docs/art/*`, `ASSET_LICENSE.md` | 12 recursos `draft`; 32 en registro | `assets:test`, `validate.mjs` |
| 17 | UX full-screen, HUD y teléfono | SPECIFIED | UX-001 (PR #138) | `docs/ux/UX-001…` | Composición heredada | — |
| 18 | Arte isométrico 2.5D | APROBADO NO IMPLEMENTADO | VIS-002 / NC-107 | `docs/design/ISOMETRIC_PIXEL_ART_DIRECTION.md` | Escena actual no migrada | #144 |
| 19 | APK Android | PENDIENTE EN PR | — | — | Sin `android/` en `main` | #118 |
| 20 | Staging y despliegue | BLOQUEADO | NC-072 | `docs/operations/CLOUDFLARE_DEPLOYMENT.md` | Worker/gate; sin despliegue | Run 52608970590 |

## 2. Plataforma y CI

- **Monorepo:** workspaces `apps/*`, `services/*`, `packages/*` (`package.json` líneas 8–12). Apps: `apps/web` (React 19 + Vite + Phaser `^4.2.1`) y `apps/admin`. Servicios: `services/api` (Fastify 5) y `services/worker`. Paquetes: `config`, `contracts`, `design-system`, `domain`, `economy`, `economy-store`, `economy-world`, `game-store`, `kernel`, `notifications`, `npc`, `policy`, `runtime`, `territory`.
- **Migraciones:** 32 archivos `0001`–`0032` en `db/migrations/`. La transacción la controla `packages/runtime/src/migrations.ts`; las migraciones no incluyen `BEGIN/COMMIT`.
- **CI en `main@d1a0ccd5`:** 19 `check-runs`; 18 `success`. El único `failure` es el despliegue de staging, bloqueado por el gate de derechos de assets (run `52608970590`). Chromium headless de 5 viewports y SonarCloud están en `success`. Los jobs de migración se llaman «Actualización 0001 → 0030» aunque el árbol llega a `0032`: deuda de nomenclatura, no fallo funcional.

## 3. Identidad, cuentas y privacidad

- **Implementación:** migración `0004_account_identity.sql`; rutas `/auth/register`, `/auth/login`, `/auth/session`, `/auth/logout`, `/auth/password/*`, `/auth/account/private`, `/auth/character/origin` (`services/api/src/auth.ts`, registradas en `app.ts` líneas 301–318). Sesiones con cookie `HttpOnly`, CSRF por cabecera y Argon2id (NC-082–088).
- **Privacidad:** `username` y correo obligatorios; nombre completo y teléfono privados/minimizados. `username` es el identificador público; el `player_id` es el `character_id` de la sesión y nunca se acepta del cliente (NC-086).
- **Evidencia:** `services/api/src/auth.test.ts`, `tools/auth-lab/run.mjs`, `docs/architecture/73_PLAYER_SESSION_IDENTITY.md`, `75_ACCOUNT_IDENTITY_IMPLEMENTATION.md`.
- **Límite:** no hay proveedor de identidad externo; el correo se abstrae y `disabled` es el valor por defecto en producción.

## 4. Portal, contenido y administración

- **Portal:** rutas públicas definidas en `apps/web/src/app/routes.ts` líneas 2–31: `/`, `/el-juego`, `/mundo`, `/novedades`, `/noticias`, `/anuncios`, `/eventos`, `/comunidad`, `/comunidad/debates`, `/sugerencias`, `/reportar`, `/estado`, `/ayuda`, `/tutoriales`, `/documentacion`, `/preguntas-frecuentes`, `/reglas`, autenticación y juego. El portal no importa Phaser; el motor se carga solo en `/juego`.
- **Contenido:** `services/api/src/portal.ts` y `editorial.ts`, migración `0025_public_portal.sql`; el HTML se sirve saneado desde PostgreSQL mediante `/public/content/:kind`.
- **Administración:** `apps/admin`, `services/api/src/admin*.ts`, migración `0026_admin_presence_editorial.sql`; MFA TOTP, CSRF propio, RBAC, auditoría CSV y moderación de chat. Evidencia: `tools/admin-lab/run.mjs`, `tools/admin-lab/ui.mjs`, `docs/architecture/ADMIN_OPERATIONS.md`.
- **Estado:** IMPLEMENTED · VERIFIED en CI.

## 5. Reloj continuo, siesta y movimiento

- **Reloj (NC-101/102):** `0032_continuous_world_clock.sql` normaliza pausas abiertas, fija `time_offset_ms=0`, anula `siesta_world_start_ms` y añade restricciones que impiden nuevas pausas u offsets. `services/api/src/game.test.ts` (prueba «no expone ninguna pausa del reloj») exige `404` en `/admin/world-clock/pause` y `/resume`. `docs/architecture/FRONTEND_CONTRACT.md` línea 132 describe el contrato continuo.
- **Integración:** PR #114, squash `a5062de8`, presente en `main`.
- **Movimiento (NC-103/105):** `0031_player_destination_route.sql`; `services/api/src/movement.ts`; cliente en `apps/web/src/game`; auditorías AUD-01–AUD-08 en `docs/DECISION_LOG.md`; PR #110, squash `30b87312`.
- **Estado:** IMPLEMENTED y cubierto por CI en `main`. **Pendiente:** prueba física en dispositivo táctil modesto y medición de FPS; la proyección isométrica no cambia coordenadas lógicas ni pathfinding.

## 6. Barrio, interiores y geografía

- **En `main`:** el barrio Phaser, el movimiento, el descanso y el reloj continuo se consolidaron en #123 (`387e84ac`). La fase 2 de #155 (squash `d1a0ccd5`) añade interiores explorables con 5 plantillas, puertas derivadas de la geometría, HUD y acciones sobre contratos existentes (`apps/web/src/game/interiors/`, `docs/art/INTERIORS_SYSTEM.md`). El catálogo administrativo y los 16 territorios de origen existen en `packages/territory` y `tools/world-content`; la referencia nacional contiene 168 municipios.
- **No en `main`:** geometría jugable de los 168 municipios, generación procedural de ciudades/barrios, interiores de todos los municipios, puertas geográficas persistentes y streaming de sectores. Están en #143, #117, #124–#130, #134 y #135.
- **Fase 2:** #155 (`feat/neighborhood-interiors-phase2-main`, HEAD final `2c8058d9`) se integró como squash `d1a0ccd5` el 2026-12-29. #141 quedó cerrada sin fusión, sustituida por #155. El alcance es el barrio y sus interiores, no el mundo nacional.
- **Estado:** barrio e interiores `IMPLEMENTADO · PARCIAL`; geografía nacional `PILOTO / NO EN MAIN`; streaming `PENDIENTE EN PR`.

## 7. Economía

- **Núcleo:** `0005_economy_core.sql`, `0006_ledger_integrity.sql`, `packages/economy` (ledger, CADECA, mercados), `packages/economy-store`. Doble partida, saldos como proyección, idempotencia y locks por actor (NC-090–096). Rutas `/economy/cadeca/rate`, `/quotes`, `/conversions` en `services/api/src/economy.ts` líneas 236–288.
- **CADECA:** NEM→CUP-R unidireccional. No existe ruta inversa a CUP; CUP-R no se transfiere ni se retira.
- **Economía nacional viva:** `0030_economy_production.sql`, `packages/economy-world` (catálogo, producción, empresas, hogares, logística, precios, indicadores), worker con ciclos durables. Evidencia: `tools/economy-world/run.mjs` (20/20 en su corte), CI «Economía PG17/PG18» en `main`.
- **Estado:** IMPLEMENTED · VERIFIED. **Pendiente:** aprobar parámetros `TEST_ONLY` (doc 44) y conectar la economía con el mapa nacional jugable.

## 8. NPC e IA

- **NPC:** `packages/npc` (necesidades, objetivos, memoria, valoración, validación), migraciones `0008`, `0020`, `0021`, `0022`; rutas en `services/api/src/npc.ts`; worker y `tools/npc-lab`. Implementado: rutinas, percepción básica, cola durable, lease, idempotencia y pathfinding. Parcial: percepción completa, agregado nacional, producción/empresas NPC.
- **IA nativa (AI-001):** arquitectura aprobada de cero LLM, 12 inteligencias y contenido escrito/versionado. Estado en `main`: solo la base NPC; no hay sistema conversacional, asistente contextual ni director narrativo. La arquitectura está en `docs/architecture/AI_ARCHITECTURE.md`; el código está en #142 (Draft, no integrado).
- **Estado:** NPC IMPLEMENTED base · PARCIAL; IA nativa PROPUESTA · PARCIAL.

## 9. Social, chat, notificaciones, misiones y eventos

- **Social/chat:** migraciones `0010`, `0014`, `0015`, `0016`, `0017`; `packages/notifications`; `services/api/src/social*.ts`, `chat.ts`, `notifications.ts`; `apps/web/src/phone`. El WebSocket es de una sola instancia y el límite de búsqueda es por proceso.
- **Notificaciones:** bandeja persistente, outbox, worker, retención 24 h, preferencias y avisos oficiales. Evidencia: `docs/notifications/README.md`, `tools/notifications-lab/run.mjs`.
- **Misiones/eventos:** `0009_missions_core.sql`, `services/api/src/missions.ts`, `events.ts`; progreso y reclamo idempotente. Faltan expiraciones y emisión de eventos de mundo.
- **Estado:** IMPLEMENTED · VERIFIED; PWA offline y reputación social pendientes.

## 10. Assets y derechos

- **Pipeline:** `tools/asset-production/produce.mjs`, `tools/assets-gallery/validate.mjs`, `distribution-gate.mjs`, `owner-approvals.mjs`; galería QA y pruebas.
- **Estado real:** `tools/assets-gallery/manifest.json` contiene 12 recursos, **todos** `status=draft`, `licenseStatus=owner-review-required`, `distributionReady=false`. `tools/world-content/content/assets/registry.json` contiene 32 entradas en el mismo estado (incluye 20 placeholders sin archivo). La aceptación visual del titular está registrada en `owner-approvals.json`, pero **no** equivale a derechos aprobados.
- **Bloqueo:** el gate de distribución impide publicar los packs; el despliegue de staging falla por esa causa. Ningún recurso es `approved`.

## 11. UX, arte y marca

- **UX-001:** mundo a pantalla completa, HUD persistente y centro de aplicaciones. Estado: SPECIFIED; la composición actual sigue el shell heredado. Fuente: `docs/ux/UX-001_FULLSCREEN_WORLD_HUD_AND_PHONE_EXPERIENCE.md`; PR #138 abierta.
- **VIS-002:** pixel art 2D con proyección isométrica 2.5D, tiles rombo 2:1, referencia 32×16, personaje orientativo 24×32. Aprobada como dirección visual; **la escena no está migrada**. Fuente: `docs/design/ISOMETRIC_PIXEL_ART_DIRECTION.md`; PR #144 abierta.
- **Marca:** emblema oficial decidido por el propietario: palma centrada con sol detrás, sin letras ni monograma NC. El archivo `brand/logos/nemesis-cuba-logo-800.png` de `main` es histórico y no representa la marca aprobada; la sustitución está pendiente en #144. No se copió ningún binario nuevo.

## 12. APK, staging y tecnologías opcionales

- **APK Android:** no existe `android/` ni contenedor nativo en `main`. PR #118 abierta. Estado: PENDIENTE EN PR.
- **Staging:** el Worker y el gate de assets existen; el despliegue del 2026-12-28 falló en el gate de derechos, no por pruebas. No hay smoke ni despliegue operativo. Estado: BLOQUEADO.
- **Recast/Effekseer:** evaluación documentada en `docs/architecture/OPTIONAL_GAME_TECHNOLOGY_INTEGRATIONS.md`; ninguna está integrada ni se carga en el bundle. Estado: SPECIFIED/EVALUACIÓN.
