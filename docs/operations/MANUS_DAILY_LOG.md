# MANUS — Registro diario de microtareas

## 2026-12-05 — Sistema visual de notificaciones

- **Branch / base / PR:** `feature/web-visual-notifications`, basada en `origin/feature/phase-a-foundation` (PR #1 Draft, porque `main` aún no contiene el frontend React/Vite); PR Draft propia pendiente de abrir tras validar.
- **HEAD inicial inspeccionado:** `3d48639` (`docs(audit): record daily production repository review`). `main` remoto inspeccionado: `62fd86a`; no se modificó.
- **Estado previo:** no existía `docs/operations/MANUS_DAILY_LOG.md`; no había sistema de notificaciones en la rama base del frontend. Las notificaciones persistentes de 24 horas siguen siendo diseño, no código.
- **Cambios:** se añadió `apps/web/src/notifications/notificationStore.ts` con categorías `SUCCESS/INFO/WARNING/ERROR`, expiración, cierre, apilado y `dedupeKey` opcional; `NotificationCenter.tsx` y CSS accesible/responsive; integración en `apps/web/src/main.tsx`; pruebas unitarias; contrato en `docs/implementation/NOTIFICATIONS_UI.md`; decisión `UI-001`.
- **Restricciones respetadas:** sin economía, monedas, autenticación, API, base de datos, migraciones, despliegue ni merge; sin sobrescribir cambios ajenos.
- **Pruebas previstas:** `npm run --workspace @nemesis/web test`, `npm run --workspace @nemesis/web typecheck`, `npm run --workspace @nemesis/web build`, `npm run format:check` y `npm run lint`.
- **Bloqueos / límites:** la rama depende de que PR #1 aporte el shell frontend; la persistencia servidor, eventos, acciones contextuales y E2E móvil quedan pendientes de los contratos/runtime correspondientes.
- **Siguiente recomendación única:** integrar primero la PR Draft #1 o establecer formalmente la rama base del frontend antes de conectar esta bandeja a eventos reales del servidor.
