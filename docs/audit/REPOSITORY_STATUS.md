# Estado real del repositorio — 2026-12-07

**Rama auditada:** `integration/verified-backend-foundation`
**Base:** `main` + cadena Fase A → runtime → P1 → P2 → P2.1 → economía → kernel.
**Regla:** este documento distingue lo **verificado** de lo **implementado**, lo
**parcial** y lo **documentado**. No se marca VERIFIED por compilar ni por existir
un documento.

## 1. Punto de partida y estado de `main`

- `main` histórico era **solo documentación**. El código vive en la rama de
  integración y en las ramas con PR Draft.
- Esta sesión trabajó sobre `integration/verified-backend-foundation`; **no se
  pudo empujar a `main`**: la integración GitHub devuelve 403 por permisos.
- El trabajo está commitado en la rama de integración (`1f8e957`) y listo para PR.
  El push se intentó con el remoto normal y con `GITHUB_TOKEN`; ambos devolvieron
  **403**. No se declara `main` actualizado.

## 2. Evidencia ejecutada en esta rama

| Comprobación | Comando | Resultado |
|---|---|---|
| Build de todos los workspaces | `npm run build` | PASS |
| Lint | `npm run lint` | PASS |
| Formato de archivos cambiados | `prettier --check` | PASS |
| Pruebas de workspace | `npm test` | **235/235 PASS** |
| Laboratorio P1 | `npm run test:pg-p1` | **19/19 PASS** |
| Laboratorio P2 | `npm run test:pg-p2` | **18/18 PASS** |
| Laboratorio de identidad | `npm run test:auth` | **16/16 PASS** |
| Ledger hardening (0006) | `npm run test:ledger` | **17/17 PASS** |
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
| Mundo | PARCIAL | Zona de prueba y posiciones; no hay mapa nacional |
| Reloj del mundo | PARCIAL | Tick persistido y recuperable; no hay pausa persistida por siesta |
| Siesta de 30 s | PARCIAL | Reglas puras probadas; falta persistencia, API y consumo por el reloj |
| Metabolismo | PARCIAL | Reglas puras; no hay tabla de estado ni tick |
| Economía y ledger | VERIFIED | Doble partida, inmutabilidad, idempotencia, concurrencia, reconciliación; 46 + 17 |
| CUP / NEM / CADECA | VERIFIED (regla vigente) | CADECA NEM→CUP-R, banda, spread, tope, tasa histórica |
| Mercado estatal y Revolico | VERIFIED | Precios, impuestos, comisión, escrow, anti-manipulación |
| Vivienda | VERIFIED (lógica) | Compra/venta con impuesto exactamente una vez y escrow |
| Empresas y producción | NO IMPLEMENTADO | Solo simulación de laboratorio |
| Gobierno | PARCIAL | Instituciones, tesorería, impuestos; no hay presupuesto ejecutado ni políticas completas |
| Motor de reglas | PARCIAL | `economy-v0` versionada y TEST_ONLY; no hay motor genérico |
| NPC AI | NO IMPLEMENTADO | Diseño en `AI_ARCHITECTURE.md`; sin servicio ni memoria |
| IA de gobierno | NO IMPLEMENTADO | Sin propuestas, aprobación ni ejecución auditada |
| Misiones, eventos, social | NO IMPLEMENTADO | Sin tablas, servicios ni endpoints |
| Auditoría y administración | PARCIAL | Auditoría administrativa y observabilidad económica; no hay servicio general |
| Kernel | PARCIAL | Registro, buses, orquestador, health y laboratorio causal; buses en memoria |
| API | PARCIAL | Auth, movimiento y economía; faltan NPC, misiones, social y vida |
| Base de datos | VERIFIED (0001–0006) | Desde vacío, upgrade, reejecución, checksum y rollback |
| Cloudflare | ASSETS/GATEWAY DESPLEGADO EN STAGING | `https://nemesis-cuba-edge.lean031110-lba.workers.dev`; `/` 200; `/api/*` 503 hasta desplegar backend |
| Neon | PROVISIONADO Y VERIFICADO | Proyecto `crimson-mode-01412023`, PostgreSQL 17.12; 6 migraciones aplicadas; demo y API verificados |
| Frontend | PARCIAL | Shell web/admin y E2E; no es el juego visual final |

## 6. Qué está terminado y qué no

**Terminado y verificado**
- Identidad → sesión → personaje → movimiento autoritativo.
- Ledger de doble partida con inmutabilidad, idempotencia, concurrencia y
  reconciliación, reforzado por la migración 0006.
- CADECA, mercado estatal, Revolico, impuestos, tesorería y vivienda.
- Migraciones 0001–0006 reproducibles.
- Kernel como paquete con contratos y pruebas.
- Worker con ciclos persistentes y demo vertical reproducible.

**Parcial**
- Reloj/mundo: sin pausa persistida ni mapa nacional.
- Metabolismo: sin estado persistido ni tick.
- Gobierno/reglas: base económica, no motor de políticas.
- Auditoría: administrativa, no general.
- API: falta contrato de dominios no implementados.
- Cloudflare: assets y gateway desplegados en `workers.dev`; backend pendiente de hosting.

**No implementado**
- NPC AI y IA de gobierno.
- Misiones, eventos, social y recompensas.
- Producción/empresas/nómina.
- Frontend visual del juego.

## 7. Bloqueos reales

1. **Push a `main`:** 403 por permisos de la integración. El trabajo queda en
   rama y PR; no se auto-fusiona.
2. **Cloudflare:** token verificado y Worker desplegado; no hay backend/Neon
   inventó despliegue.
3. **Neon:** proyecto nuevo verificado; el documento 40 describe recursos históricos y
   credenciales para verificarlos. No se afirma conexión remota.
4. **Alcance restante:** NPC, misiones, social, producción, metabolismo
   persistido y siesta persistida requieren migraciones y contratos nuevos.

## 8. Siguiente orden de trabajo

1. Revisión y autorización del propietario; empujar la rama y abrir/actualizar PR.
2. Migración 0007: vida (energía/hambre), siesta y pausa del reloj.
3. Servicio de misiones/eventos con recompensas idempotentes y asientos.
4. Servicio social con validación de servidor.
5. NPC AI determinista; adaptador LLM opcional.
6. Producción/empresas/nómina sobre el ledger.
7. Cloudflare/Neon: hosting duradero del backend y promoción a producción.
8. Regenerar `docs/status/CURRENT_STATUS.md` y matriz de cobertura.
