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
| Router | PENDING | Se resolvió la segunda superficie con vista local; ver ADR-013 |
| `apps/admin` | BLOCKED | RBAC/MFA |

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
