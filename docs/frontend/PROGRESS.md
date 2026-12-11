# Progreso del frontend — NÉMESIS CUBA

**Rama:** `feature/frontend-progressive-development`
**Base:** `main` @ `cf2d85c`
**Última entrega:** 2026-12-09

Estados: `PENDING`, `IN_PROGRESS`, `BLOCKED`, `TESTING`, `COMPLETED`, `FAILED`.
`IMPLEMENTED` no equivale a `COMPLETED`: solo se marca completado lo verificado.

---

## Entrega 1 — Fundamentos visuales, integración y HUD

**Estado:** COMPLETED

| Elemento | Estado | Evidencia |
|---|---|---|
| Auditoría del repositorio | COMPLETED | `FRONTEND_AUDIT.md` |
| Tokens visuales | COMPLETED | `ui/tokens.css` |
| Primitivas compartidas | COMPLETED | `ui/ui.css` |
| Capa HTTP compartida | COMPLETED | `api/client.ts`, `api/csrf.ts`, `api/messages.ts` |
| Shell responsive | COMPLETED | `App.tsx`, `styles.css` |
| Panel de estado del jugador | COMPLETED | `player/PlayerStatusPanel.tsx` |
| Phaser fuera del bundle inicial | COMPLETED | `React.lazy`, build |
| E2E con backend real | COMPLETED | 3 viewports, 9 pasos |
| Revisión visual | COMPLETED | capturas 360/390/768/1366 |
| PWA | PENDING | Etapa 7 |
| Router | COMPLETED | Superado por la Entrega 3: `app/router.tsx` con History API |
| `apps/admin` | PENDING | Shell separado; la consola real vive en `/admin` de `apps/web` con sesión MFA y RBAC |

---

## Entrega 2 — Identidad, perfil e inventario

**Estado:** COMPLETED

### Alcance construido

| Elemento | Estado | Evidencia |
|---|---|---|
| Contrato de identidad tipado y validado | COMPLETED | `auth/authApi.ts`, `auth/authApi.test.ts` |
| Flujos de registro, verificación, login, recuperación y reset | COMPLETED | `auth/AuthPanel.tsx`, 9 pruebas |
| Protección contra doble envío | COMPLETED | `busy` en formularios y pruebas |
| Estado del jugador con parsers runtime | COMPLETED | `player/playerStatusApi.ts`, 4 pruebas |
| Contrato de perfil e inventario | COMPLETED | `character/characterApi.ts`, 6 pruebas |
| Perfil público con visibilidad por campo | COMPLETED | `character/ProfilePanel.tsx` |
| Edición de perfil con versión optimista | COMPLETED | `PUT /players/me/profile` + `expectedVersion` |
| Inventario de solo lectura | COMPLETED | `character/InventoryPanel.tsx`, `inventoryView.ts` |
| Pantalla «Mi personaje» con pestañas accesibles | COMPLETED | `character/CharacterPage.tsx` |
| Navegación Mundo / Mi personaje | COMPLETED | `App.tsx`, `app-nav` |
| Carga diferida de la pantalla de personaje | COMPLETED | `React.lazy` + `CharacterLoading` |
| Pruebas de componente de perfil e inventario | COMPLETED | `characterPanels.test.tsx`, 12 pruebas |
| E2E con perfil, inventario y persistencia | COMPLETED | 5 viewports, 13 pasos |
| Revisión visual 360/390/768/1280/1366 | COMPLETED | capturas E2E |
| Auditoría axe | PENDING | Etapa 7 |
| PWA / offline | PENDING | Etapa 7 |
| Router con URL profunda | PENDING | ADR-013 |

### Criterios de aceptación

| Criterio | Resultado |
|---|---|
| Objetivo funcional | Entrar, editar perfil, ocultar campos, consultar inventario y conservar datos tras recarga |
| Arquitectura | `api/` valida; `character/` presenta; `App` compone; `ui/` no conoce la API |
| Reutilización | `Button`, `Card`, `Field`, `Badge`, `StatusBanner`, `EmptyState`, `Avatar`, `Toggle`, `Icon` |
| Design System | Tokens en todos los componentes; sin colores literales nuevos |
| Contratos | `GET/PUT profile` e `GET inventory` reales; sin endpoints inventados |
| Datos ficticios | Ninguno en producción; el fixture de inventario solo existe en E2E |
| Estados | Carga, error con reintento, vacío, 401, conflicto de versión y doble envío |
| Responsive | Sin overflow horizontal en 360, 390, 768, 1280 y 1366 |
| Pruebas | 83 unitarias/componentes; E2E 5 viewports |
| Regresiones | Movimiento, estado, recarga y logout siguen pasando |
| Tipado | `tsc` sin errores |
| Accesibilidad | Pestañas con `role="tab"`, flechas, foco y `aria-selected`; `Toggle` con `role="switch"`; axe pendiente |
| Documentación | Suite `docs/frontend/` actualizada |

### Decisiones nuevas

- `ADR-013`: cambio de vista local, sin router todavía.
- `ADR-014`: validación runtime en la capa API.
- `ADR-015`: perfil con `expectedVersion` y conflicto 409 explícito.
- `ADR-016`: inventario de solo lectura hasta tener operaciones autoritativas.

---

## Entrega 3 — Portal público, territorios y configuración inicial del personaje

**Estado:** COMPLETED (con deuda externa documentada)
**Fecha:** 2026-12-10

### Alcance construido

| Elemento | Estado | Evidencia |
|---|---|---|
| Router propio con History API | COMPLETED | `app/router.tsx`, `app/routes.ts`, 24 rutas |
| Portal público completo | COMPLETED | `public/pages/*`, `public/components/content.tsx` |
| Navegación responsive con menú móvil | COMPLETED | `PublicLayout`, `layouts.css` |
| Sistema de autenticación por rutas | COMPLETED | `auth/pages/AuthPages.tsx` |
| Onboarding visual en 6 pasos | COMPLETED | `character/onboarding/*` |
| Catálogo territorial de Cuba | COMPLETED | `@nemesis/territory` (184 registros, 15 provincias + municipio especial) |
| Persistencia del origen y la apariencia | COMPLETED | Migración `0018_public_portal.sql`, `PUT onboarding` |
| Debates, respuestas y reacciones | COMPLETED | `services/api/src/portal.ts` |
| Sugerencias con consentimiento | COMPLETED | `public_suggestion`, voto y estados |
| Reportes privados con seguimiento | COMPLETED | `public_report`, código `NC-XXXXXXXX` |
| Estado del servicio real | COMPLETED | `GET /public/status` (API, base de datos, migraciones, kernel) |
| Estadísticas agregadas | COMPLETED | `GET /public/stats`, regla de presencia explícita |
| Moderación administrativa | COMPLETED | Sesión `/admin` con MFA, RBAC, CSRF y auditoría; códigos de recuperación de un solo uso |
| Noticias, anuncios, eventos y ayuda | COMPLETED | CMS editorial en PostgreSQL (`editorial_entry`), siembra idempotente y lectura pública saneada |
| SEO básico | COMPLETED | Títulos, descripción, Open Graph, 404, enlaces reales |
| Sitemap y robots | COMPLETED | Generados por el Worker en `infrastructure/cloudflare/src/proxy.mjs`; rutas privadas y de autenticación fuera del sitemap |
| Correo de producción | BLOCKED | Requiere `MAIL_TRANSPORT=brevo_api`, `BREVO_API_KEY` y `MAIL_FROM`; sin ellos el registro informa `email_unavailable` |

### Datos y contratos

- `GET /public/status` y `GET /public/stats` son de solo lectura y no exponen
  correos, cuentas ni identificadores privados.
- `POST /public/reports` guarda el reporte como privado; nunca se publica.
- Una sugerencia solo aparece en el listado público con `consent_public = true`.
- El origen y la apariencia se validan contra el catálogo del servidor; el
  cliente no decide valores válidos.
- La configuración del personaje se bloquea después del primer guardado
  (`409 onboarding_locked`) y es idempotente con el mismo cuerpo.
- Las respuestas privadas (`/auth/*`, onboarding, reportes, sugerencias y detalle
  de debate personalizado) llevan `Cache-Control: no-store`.

### Verificación ejecutada

| Fecha | Comprobación | Resultado |
|---|---|---|
| 2026-12-10 | `npm run typecheck` (consolidación PR #44) | PASS |
| 2026-12-10 | `npm test` (consolidación PR #44) | PASS 472/472, 65 archivos |
| 2026-12-10 | `npm run test:e2e` (5 viewports) | PASS; artefactos en `artifacts/e2e/mxi5zcgl_5qvf` |
| 2026-12-10 | `npm run test:edge` | PASS 10/10 |
| 2026-12-10 | `node tools/security/scan-secrets.mjs` | PASS; 828 archivos sin secretos |
| 2026-12-10 | `npm run typecheck` | PASS |
| 2026-12-10 | `npm test -w @nemesis/web` | PASS 123/123, 20 archivos |
| 2026-12-10 | `npm test -w @nemesis/api` | PASS 102/102, 13 archivos |
| 2026-12-10 | `npm test` (todas las suites) | PASS 457/457, 63 archivos |
| 2026-12-10 | `node tools/portal-lab/run.mjs` | PASS 17/17 contra PostgreSQL 17.12 |
| 2026-12-10 | `npm run test:e2e` | PASS 5 viewports, 19 pasos; artefactos en `artifacts/e2e/mxhuo8oi_7vb1` |
| 2026-12-10 | `npm run test:migrations` | PASS 0017 → 0019 con datos sintéticos, PG17 y PG18 |
| 2026-12-10 | Laboratorio de runtime (desde cero) | PASS 41/41 en PostgreSQL 18; PG17 en CI |
| 2026-12-10 | axe-core (WCAG 2.2 AA) en `/`, `/registro`, `/mundo`, `/ayuda`, `/estado` | PASS sin violaciones críticas ni serias |
| 2026-12-10 | `npx eslint` sobre frontend, API y herramientas | PASS |
| 2026-12-10 | `npx prettier --check` sobre los archivos tocados | PASS |
| 2026-12-10 | Bundle inicial | 276 kB (86 kB gzip); Phaser aislado en `GameSurface` (1,4 MB) |

### Deuda real y bloqueos

1. **Correo de producción:** el registro público solo es plenamente operativo con
   `MAIL_TRANSPORT=smtp` y `SMTP_URL`. Con `capture` funciona en desarrollo; con
   `disabled` la API responde `email_unavailable` y la UI lo informa.
2. **Moderación:** la consola existe en `/admin` de `apps/web`; su extracción a
   `apps/admin` sigue pendiente y no se usa una sesión de jugador como permiso.
3. **`apps/admin`:** el shell separado no comparte todavía la consola; no se
   duplicó una segunda implementación.
4. **Presencia:** `onlineNow` usa heartbeat de 25 s con caducidad de 90 s; no hay
   medición de sockets por usuario.
5. **Avatares:** la vista previa es una composición vectorial propia de la UI, no
   un sprite del juego. No se inventaron claves fuera del catálogo del servidor.
6. **Mapa:** el catálogo territorial no contiene geometría; no se dibujan límites
   ni se presentan municipios registrados como ciudades jugables.

---

## Próxima entrega recomendada

**Etapa 3 — Economía visible.**

Dependencias:

- Contratos de cartera detallada, mercado estatal, CADECA, Revolico y transferencias.
- Endpoint de movimientos del jugador (hoy no disponible).
- Decisión de producto sobre confirmaciones, recibos e idempotencia.
- Pruebas de integración con el ledger real.

Motivo: es la siguiente funcionalidad con valor de juego y contratos parcialmente disponibles. Antes de implementar compras o transferencias debe existir un flujo de confirmación autoritativo y un endpoint de historial; no se simularán operaciones económicas.

---

## Registro de verificaciones

| Fecha | Comprobación | Resultado |
|---|---|---|
| 2026-12-09 | `npm run typecheck -w @nemesis/web` | PASS |
| 2026-12-09 | `npm run test -w @nemesis/web` | PASS 83/83, 12 archivos |
| 2026-12-09 | `npx eslint apps/web/src tools/e2e/run.mjs` | PASS |
| 2026-12-09 | `npx prettier --check apps/web/src tools/e2e/run.mjs` | PASS |
| 2026-12-09 | `npm run build -w @nemesis/web` | PASS |
| 2026-12-09 | `npm run test:e2e` | PASS 5 viewports, 13 pasos |
| 2026-12-09 | Revisión visual 360/390/768/1280/1366 | PASS |
| 2026-12-09 | axe / lector de pantalla | NO EJECUTADA |
| 2026-12-09 | PWA / offline | NO IMPLEMENTADA |
