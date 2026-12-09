# Progreso del frontend — NÉMESIS CUBA

**Rama:** `feature/frontend-progressive-development`
**Base:** `main` @ `5a71004`
**Fecha de la Entrega 1:** 2026-12-09

Estados: `PENDING`, `IN_PROGRESS`, `BLOCKED`, `TESTING`, `COMPLETED`, `FAILED`.
`IMPLEMENTED` no equivale a `COMPLETED`: solo se marca completado lo verificado.

---

## Entrega 1 — Fundamentos visuales, integración y HUD

**Estado:** COMPLETED

### Alcance construido

| Elemento | Estado | Evidencia |
|---|---|---|
| Auditoría del repositorio | COMPLETED | `FRONTEND_AUDIT.md` |
| Tokens visuales | COMPLETED | `ui/tokens.css` |
| Primitivas compartidas | COMPLETED | `ui/ui.css`, 10 componentes |
| Capa HTTP compartida | COMPLETED | `api/client.ts`, `api/csrf.ts`, `api/messages.ts` |
| Shell responsive | COMPLETED | `App.tsx`, `styles.css` |
| Panel de estado del jugador | COMPLETED | `player/PlayerStatusPanel.tsx` |
| Phaser fuera del bundle inicial | COMPLETED | `React.lazy`, build |
| Pruebas de primitivas/cliente/panel | COMPLETED | 44 pruebas |
| E2E con backend real | COMPLETED | 3 viewports, 9 pasos |
| Revisión visual | COMPLETED | capturas 360/390/768/1366 |
| PWA | PENDING | Etapa 7 |
| Router | PENDING | Etapa 2 |
| `apps/admin` | BLOCKED | RBAC/MFA |

### Criterios de aceptación

| Criterio | Resultado |
|---|---|
| Objetivo funcional | Cumple: entrar, ver estado real, moverse, persistir, salir |
| Arquitectura | Capas `ui` / `api` / features / app; sin dependencias invertidas |
| Reutilización | AuthPanel y HUD usan Button, Card, Field, Badge, Meter, StatusBanner |
| Design System | Tokens en todos los componentes nuevos; sin colores literales |
| Contratos | Solo endpoints existentes; `playerId` nunca enviado por el cliente |
| Datos ficticios | Ninguno en producción; fixtures solo en pruebas |
| Estados | Carga, error por sección, vacío, 401 y fallo total |
| Responsive | Sin overflow en 360, 390, 768, 1366 |
| Pruebas | 44 unitarias/componentes + E2E 3 viewports |
| Regresiones | Movimiento y persistencia siguen pasando |
| Tipado | `tsc` sin errores |
| Accesibilidad | Foco, etiquetas, ARIA de medidores, `prefers-reduced-motion`; axe pendiente |
| Documentación | Suite `docs/frontend/` actualizada |

---

## Próxima entrega recomendada

**Etapa 2 — Perfil e inventario.**

Dependencias:

- `GET /worlds/:id/players/me/inventory` (disponible).
- `GET .../players/me/life` (ya usado).
- Datos de personaje de la sesión.
- Catálogo de objetos del dominio.

Motivo: es la siguiente funcionalidad con contrato disponible, aporta valor visible y no requiere mapa ni datos inexistentes. Antes de implementarla, añadir pruebas de `AuthPanel` y decidir si el perfil es un panel o una ruta.

---

## Registro de verificaciones

| Fecha | Comprobación | Resultado |
|---|---|---|
| 2026-12-09 | `npm run typecheck -w @nemesis/web` | PASS |
| 2026-12-09 | `npm run test -w @nemesis/web` | PASS 44/44 |
| 2026-12-09 | `npx eslint apps/web/src tools/e2e/run.mjs` | PASS |
| 2026-12-09 | `npm run build` | PASS |
| 2026-12-09 | `npm run test:e2e` | PASS 3 viewports |
| 2026-12-09 | Revisión visual 360/390/768/1366 | PASS |
| 2026-12-09 | axe / lector de pantalla | NO EJECUTADA |
| 2026-12-09 | PWA / offline | NO IMPLEMENTADA |
