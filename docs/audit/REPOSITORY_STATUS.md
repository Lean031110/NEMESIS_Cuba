# Estado real del repositorio — 2026-12-08

**Rama auditada:** `main` (PR #23, #25 y #27 fusionados)
**Base:** `main` + cadena Fase A → runtime → P1 → P2 → P2.1 → economía → kernel.
**Regla:** este documento distingue lo **verificado** de lo **implementado**, lo
**parcial** y lo **documentado**. No se marca VERIFIED por compilar ni por existir
un documento.

## 1. Punto de partida y estado de `main`

- `main` histórico era **solo documentación**. El backend se construyó en la
  rama de integración y se fusionó mediante el **PR #23** (squash
  `00a8872b2e9bd43dd69ce2ccab3d53dacbd2f8f1`) y el **PR #25** (squash
  `8ec606c`, núcleo lúdico, NPC, misiones, eventos y social) y el **PR #27**
  (squash `3dde162`, motor de políticas).
- `main` contiene ahora el backend ejecutable, las migraciones `0001`–`0011`, el
  demo, los laboratorios y la documentación operativa.
- El CI de `main` ejecuta la misma batería que la rama fusionada. No se declara
  producción: el hosting duradero del backend sigue pendiente.

## 2. Evidencia ejecutada en esta rama

| Comprobación | Comando | Resultado |
|---|---|---|
| Build de todos los workspaces | `npm run build` | PASS |
| Lint | `npm run lint` | PASS |
| Formato de archivos cambiados | `prettier --check` | PASS |
| Pruebas de workspace | `npm test` | **282/282 PASS** |
| Laboratorio P1 | `npm run test:pg-p1` | **19/19 PASS** |
| Laboratorio P2 | `npm run test:pg-p2` | **18/18 PASS** |
| Laboratorio de identidad | `npm run test:auth` | **16/16 PASS** |
| Ledger hardening (0006) | `npm run test:ledger` | **17/17 PASS** |
| Núcleo lúdico + NPC + misiones + eventos + social + políticas (0007–0011) | `npm run test:game` | **23/23 PASS** |
| Economía PostgreSQL real | `npm run test:economy-core` | **46/46 PASS** (PG 17.12) |
| E2E navegador | `npm run test:e2e` | **PASS** |
| Demo backend | `npm run demo` | **PASS** (flujo vertical + reinicio) |
| Suite completa | `npm run test:all` | **EXIT 0** |
| Auditoría de producción | `npm audit --omit=dev --audit-level=high` | **0 vulnerabilidades** |
| Escaneo de secretos | `node tools/security/scan-secrets.mjs --root .` | **0 secretos en 422 archivos** |

**Total de pruebas de workspace + laboratorios: 351.** El E2E y la demo se
ejecutan aparte y también terminaron en 0.

## 3. Correcciones P0 de esta sesión

| ID | Problema | Corrección | Evidencia |
|---|---|---|---|
| P0-01 | Un `INSERT` directo en asientos podía dejar saldo y libro inconsistentes | triggers diferidos `economy_account_balance_must_match` y `economy_posting_reconcile_account` | `test:ledger` 17/17 |
| P0-02 | Lecturas podían inicializar la economía | marca atómica `economy_world_bootstrap`; lecturas devuelven `world_not_bootstrapped` | ledger + demo |
| P0-03 | API y worker podían usar reglas distintas | `resolveEconomyRuleSet` + checksum guardado en bootstrap | `rulePolicy.test.ts` 6/6, env tests |
| P0-04 | CADECA no usaba presión real de mercado | `getMarketPressureBp` desde observaciones; payload de ciclo | `economy.test.ts` |
| P0-05 | El worker no programaba los ciclos al arrancar | `scheduleEconomyCycleJobs` antes del bucle; ventana actual + siguiente | `services/worker/src/economy.test.ts` 3/3 |
| P0-06 | Faltaban pruebas de regresión | 17 ledger + 6 política + 3 scheduler + 5 dinero + 4 env | `test:all` |
| P0-07 | `process.exit()` en un laboratorio dejaba vivo el PostgreSQL embebido y hacía fallar al siguiente laboratorio | gancho `exit` síncrono en `startPostgres` que detiene el cluster y borra el directorio | `test:all` completo + 0 procesos huérfanos |

## 4. Correcciones P1

- P1-04: una cartera ausente ya no se interpreta como saldo 0; lanza
  `account_not_found` (corrupción explícita).
- P1-01: comisiones, impuestos, bandas y variaciones usan `mulBp`/`ratioBp` con
  `BigInt`; no hay punto flotante para dinero.
- P1-05: `TEST_ONLY` aceptado en development/test, explícito en staging y
  prohibido en producción.
- P1-07: reposición acotada por `restockUnits`, stock de referencia y
  presupuesto real.
- P1-08: ciclos del worker persistentes y deduplicados.

## 5. Matriz de capacidades

| Dominio | Estado | Evidencia / límite |
|---|---|---|
| Identidad, registro, login, sesiones | VERIFIED | Argon2id, sesiones opacas, CSRF, revocación, rate limit; 16/16 auth lab |
| Jugador y personaje | VERIFIED (alcance P2) | Un personaje activo por cuenta; `player_id` derivado de la sesión |
| Movimiento autoritativo | VERIFIED | `If-Match` + `Idempotency-Key` + secuencia; 18/18 P2 |
| Mundo | PARCIAL | Zona de prueba, posiciones y reloj; no hay mapa nacional |
| Reloj del mundo | VERIFIED | Epoch, tick, pausa/reanudación persistida y vista por personaje; 12 game lab |
| Siesta de 30 s | VERIFIED | Persistida, API `rest`, sin desgaste ni avance de reloj; recuperación única |
| Metabolismo | PARCIAL | Energía/hambre persistidos y desgaste; falta alimentación y tick del worker |
| Economía y ledger | VERIFIED | Doble partida, inmutabilidad, idempotencia, concurrencia, reconciliación; 46 + 17 |
| CUP / NEM / CADECA | VERIFIED (regla vigente) | CADECA NEM→CUP-R, banda, spread, tope, tasa histórica |
| Mercado estatal y Revolico | VERIFIED | Precios, impuestos, comisión, escrow, anti-manipulación |
| Vivienda | VERIFIED (lógica) | Compra/venta con impuesto exactamente una vez y escrow |
| Empresas y producción | NO IMPLEMENTADO | Solo simulación de laboratorio |
| Gobierno | PARCIAL | Instituciones, tesorería, impuestos; no hay presupuesto ejecutado ni políticas completas |
| Motor de reglas | PARCIAL | `economy-v0` versionada y motor genérico de políticas con versiones y traza; falta aplicarlo en los flujos |
| NPC AI | PARCIAL | Motor determinista, estado/decisiones persistidos y API admin; faltan percepción automática y rutinas por lotes |
| IA de gobierno | NO IMPLEMENTADO | Sin propuestas, aprobación ni ejecución auditada |
| Misiones | PARCIAL | Condición, progreso, reclamo idempotente y recompensa contabilizada; faltan expiraciones |
| Eventos | PARCIAL | Lectura autenticada del log durable `runtime_events`; falta emisión de eventos de dominio |
| Social | PARCIAL | Relaciones unidireccionales, idempotentes y auditadas; faltan reputación, visitas y juegos |
| Auditoría y administración | PARCIAL | `game_audit_log`, `ADMIN_TOKEN` deny-by-default y economía admin; falta detección de anomalías |
| Kernel | PARCIAL | Registro, buses, orquestador, health y laboratorio causal; buses en memoria |
| API | PARCIAL | Auth, movimiento, economía, vida, NPC, misiones, eventos y social; falta producción |
| Base de datos | VERIFIED (0001–0011) | Desde vacío, upgrade, reejecución, checksum y rollback |
| Cloudflare | ASSETS/GATEWAY + BACKEND TEMPORAL | `https://nemesis-cuba-edge.lean031110-lba.workers.dev`; `/` 200; `/api/health` 200 contra la API de esta sesión |
| Neon | PROVISIONADO Y VERIFICADO | Proyecto `crimson-mode-01412023`, PostgreSQL 17.12; migraciones aplicadas hasta 0006; faltan 0007–0011 |
| Frontend | PARCIAL | Shell web/admin y E2E; no es el juego visual final |

## 6. Qué está terminado y qué no

**Terminado y verificado**
- Identidad → sesión → personaje → movimiento autoritativo.
- Ledger de doble partida con inmutabilidad, idempotencia, concurrencia y
  reconciliación, reforzado por la migración 0006.
- CADECA, mercado estatal, Revolico, impuestos, tesorería y vivienda.
- Reloj, vida, siesta de 30 s, inventario y auditoría general.
- NPC persistido: estado, decisión registrada y acciones validadas.
- Misiones con progreso verificado, reclamo idempotente y recompensa contabilizada.
- Relaciones sociales unidireccionales, idempotentes y auditadas.
- Políticas versionadas, activables y evaluables con traza explicable.
- Migraciones 0001–0011 reproducibles.
- Kernel como paquete con contratos y pruebas.
- Worker con ciclos persistentes y demo vertical reproducible.

**Parcial**
- Mundo: sin mapa nacional ni localizaciones completas.
- Metabolismo: sin alimentación ni tick automático.
- Gobierno/reglas: base económica, no motor de políticas.
- Auditoría: administrativa, no general.
- NPC: persistencia y API listas; faltan percepción automática y rutinas.
- API: falta contrato de producción.
- Eventos: lectura lista; falta emisión de eventos de dominio.
- Social: relaciones listas; faltan reputación, visitas y juegos.
- Cloudflare: assets y gateway desplegados; backend sin hosting duradero.

**No implementado**
- IA de gobierno.
- Producción, reputación y juegos sociales.
- Producción/empresas/nómina.
- Frontend visual del juego.

## 7. Bloqueos reales

1. **Cloudflare:** Worker desplegado y enlazado a la API de esta sesión; falta
   hosting duradero del backend para un staging permanente.
2. **Neon:** proyecto `crimson-mode-01412023` verificado; faltan backups
   comprobados y promoción a producción.
3. **Alcance restante:** emisión de eventos de dominio, reputación/visitas,
   producción, alimentación, rutinas NPC y aplicación automática de políticas.

## 8. Siguiente orden de trabajo

1. Percepción automática y rutinas NPC por lotes.
2. Alimentación y tick de metabolismo en el worker.
3. Eventos del mundo, expiraciones y catálogo de misiones.
4. Servicio social con validación de servidor.
5. Producción/empresas/nómina sobre el ledger.
6. Aplicar 0007–0011 en Neon y verificar `/ready`.
7. Cloudflare/Neon: hosting duradero y promoción a producción.
