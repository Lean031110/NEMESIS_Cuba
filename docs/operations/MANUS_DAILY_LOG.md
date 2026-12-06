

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
