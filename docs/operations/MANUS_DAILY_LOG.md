

## 2026-12-06 — Reparación y endurecimiento de UI-001

- **Estado:** continuación exacta de la PR #11 en `feature/web-visual-notifications`, basada en `feature/phase-a-foundation`; PR #11 permanece abierta y Draft.
- **Defecto encontrado:** `NotificationProvider` pasaba `store.dismiss` como callback desnudo; al invocarlo desde la tarjeta podía perder `this` y fallar el cierre manual.
- **Correcciones:** callback encapsulado mediante `createDismissHandler`; `dismiss`/`clear`/`dispose` conservan contexto; cleanup del proveedor solo para el store interno; almacenes externos no se destruyen.
- **Endurecimiento:** timers con generación para ignorar callbacks obsoletos; deduplicación reemplaza y reinicia correctamente; IDs únicos ante colisiones; duraciones inválidas usan fallback seguro y las superiores a 24 horas se limitan a ese máximo documentado; listeners y timers se limpian en las rutas correspondientes.
- **Pruebas añadidas:** 12 casos nuevos en `notificationStore.test.ts`, incluyendo el callback extraído usado por la tarjeta, fake timers, callbacks antiguos, duraciones inválidas, colisiones, suscripciones y `clear`/`dispose`. No se añadió biblioteca DOM porque el entorno actual no incluye `jsdom` ni testing de componentes React.
- **Validación específica:** `npm run --workspace @nemesis/web test` PASS — 2 archivos, 14 pruebas.
- **Validación completa ejecutada:** `npm test` PASS — 10 archivos, 46 pruebas; `npm run typecheck` PASS; `npm run build` PASS; `npm run format:check` PASS; `npm run lint` PASS; `git diff --check` PASS. La suite específica web también pasó con 2 archivos y 14 pruebas.
- **SHA de código validado:** `3c956a0` (`fix(web): harden notification lifecycle`).
- **Limitaciones:** GitHub Actions no tiene ejecuciones ni checks para esta PR; los resultados serán evidencia local, no CI remota. Persistencia servidor, eventos y E2E móvil siguen fuera del alcance.
- **Siguiente recomendación única:** añadir una prueba de montaje/desmontaje del `NotificationProvider` cuando el frontend incorpore un entorno DOM de testing, sin conectar todavía eventos reales del servidor.


## 2026-12-06 — UI-002: gestión inteligente de prioridades y cola

- **Estado:** implementación local en `feature/ui-002-notification-queue-management`, basada en `feature/web-visual-notifications`; UI-001/PR #11 no se modifica ni se fusiona.
- **Implementación:** prioridades `CRITICAL/HIGH/NORMAL/LOW`, defaults por categoría, 3 visibles y 50 pendientes por defecto, orden prioridad+FIFO, promoción al cerrar, deduplicación global, overflow contabilizado y consultable, límites configurables, IDs únicos y expiración/cleanup también para pendientes.
- **Interfaz:** contador y panel expandible de pendientes, prioridad textual accesible, indicador de overflow revisable, responsive móvil y reducción de movimiento; sin modal ni robo de foco para `CRITICAL`.
- **Pruebas:** 31 pruebas de store con Vitest/fake timers, incluyendo ráfagas de 10 y 100, límites, promoción, cierre de pendientes, overflow, deduplicación visible/pendiente, expiración pendiente, timers huérfanos, IDs y cleanup. No se añadió entorno DOM; la prueba de montaje React queda pendiente.
- **Validación:** `npm test` PASS; 6 workspaces, 12 archivos y 63 pruebas. `npm run typecheck` PASS; `npm run build` PASS; `npm run format:check` PASS; `npm run lint` PASS; `git diff --check` PASS. Los tres comandos específicos de `@nemesis/web` también PASS: 2 archivos, 31 pruebas; typecheck; build.
- **Documentación:** `docs/implementation/NOTIFICATIONS_UI.md` actualizado con la política exacta y sus límites.
- **SHA de implementación validado:** `2cd1c9f` (`feat(web): add notification queue management`).
- **GitHub:** PR Draft #14 abierta en `https://github.com/Lean031110/NEMESIS_Cuba/pull/14`, base `feature/web-visual-notifications`, head `feature/ui-002-notification-queue-management`; no hay checks remotos reportados. La PR #11 sigue abierta y Draft, con base `feature/phase-a-foundation` y head `feature/web-visual-notifications`; no se modificó ni fusionó.
- **Siguiente recomendación única:** añadir una prueba de montaje/desmontaje del `NotificationProvider` cuando el frontend incorpore un entorno DOM de testing, sin conectar todavía eventos reales del servidor.
