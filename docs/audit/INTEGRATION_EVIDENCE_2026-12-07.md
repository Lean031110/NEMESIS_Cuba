# Evidencia de integración — 2026-12-07

> **HISTORICAL_SNAPSHOT — EVIDENCIA FECHADA.** Este documento conserva el estado, SHA, ramas, PR, pruebas y resultados del momento descrito en su contenido. No representa el estado actual de `main` ni autoriza a repetir acciones de integración/despliegue. Consulta [CURRENT_STATUS](../status/CURRENT_STATUS.md) y la fuente normativa del dominio antes de actuar.

**Atribución:** los resultados locales de este informe no registran un SHA de árbol probado verificable; se conservan como evidencia de su fecha y ambiente, no como PASS atribuible a un commit concreto.



**Rama:** `integration/verified-backend-foundation`
**Base:** `feature/economy-core` @ `4899ba4` (PR #21)
**Destino:** `main` @ `e7fb013` (solo documentación)
**Entorno:** Node `v24.22.3`, npm `12.2.2`, PostgreSQL embebido `17.12` para los laboratorios.

## 1. Commits de integración

| Commit | Contenido |
|---|---|
| `2e7c6aa` | Merge de `main` en la base verificada; gobernanza y documentos de producto conservados; colisión NC-074/075 registrada |
| `71ef2ed` | Merge de `@nemesis/kernel` (PR #19); decisiones WK-* sin colisión |
| `113557e` | Merge de la documentación Neon/Cloudflare (PR #7); placeholders comentados, sin credenciales |
| `98cdd5c` | Corrección de 8 errores de lint del kernel; lockfile regenerado |
| `ea38fa4` | Regla de siesta de 30 s en `@nemesis/domain`, con 8 pruebas |
| `39d0207` | `nodemailer` 10.6.4; auditoría de producción limpia |

## 2. Comandos y resultados

```text
npm ci                          → PASS
npm run build                   → PASS (runtime, domain, economy, economy-store,
                                   kernel, config, contracts, api, worker, web)
npm run lint                    → PASS (0 errores)
npm run format:check            → PASS
npm test                        → 211/211 PASS
npm run test:economy-core       → 46/46 PASS (PostgreSQL 17.12 real)
npm run test:pg-p1              → 19/19 PASS
npm run test:pg-p2              → 18/18 PASS
npm run test:auth               → 16/16 PASS
npm audit --omit=dev            → 0 vulnerabilidades
npm audit                       → 7 (5 moderate, 2 critical) solo en dependencias de desarrollo
```

Total: **310 pruebas ejecutadas y aprobadas** en esta rama.

## 3. Qué prueba cada laboratorio

- **Workspace (211):** reglas puras, runtime, kernel, economía pura, API, web y configuración.
- **Economy-core (46):** doble partida, idempotencia, CADECA, mercado estatal, Revolico,
  impuesto de vivienda, concurrencia/doble gasto, ciclos del worker, administración,
  persistencia tras reinicio, migración 0005 sobre base P2, rollback y exploits.
- **P1 (19):** migraciones, reloj, readiness exacta, outbox, worker y arranque real de la API.
- **P2 (18):** movimiento autoritativo, ETag, idempotencia, secuencia y persistencia.
- **Auth (16):** Argon2id, sesiones, CSRF, revocación, rate limit y migración 0004.

## 4. Limitaciones de la evidencia

- No se ejecutó el E2E de Chromium en esta sesión. El PR #21 tiene ese workflow en verde
  sobre su HEAD, pero **no se hereda** a esta rama.
- No se ejecutó un despliegue Cloudflare ni se creó una base Neon: no hay credenciales.
- Los laboratorios usan PostgreSQL embebido 17.12; no sustituyen una prueba de producción.
- Las 2 vulnerabilidades críticas restantes son de herramientas de desarrollo
  (`vitest`/`tinypool`); el arreglo automático exige `vitest@5` y no se aplicó a la fuerza.
- La siesta está probada como regla pura; **no** está conectada a una tabla, endpoint ni al
  reloj persistido. No debe presentarse como funcionalidad de juego terminada.

## 5. Cómo reproducir

```bash
git checkout integration/verified-backend-foundation
npm ci
npm run build
npm run lint
npm test
npm run test:economy-core
npm run test:pg-p1
npm run test:pg-p2
npm run test:auth
```

Los laboratorios PostgreSQL requieren el binario embebido de
`tools/runtime-hardening-pg17`; si `npm ci --ignore-scripts` lo omite, ejecutar
`npm install --prefix tools/runtime-hardening-pg17` y
`node node_modules/@embedded-postgres/linux-x64/scripts/hydrate-symlinks.js`.

## 6. Actualización — correcciones P0 y suite completa

**Ejecutado después de la auditoría inicial.**

| Comprobación | Comando | Resultado |
|---|---|---|
| Build | `npm run build` | PASS |
| Workspaces | `npm test` | **235/235** |
| P1 | `npm run test:pg-p1` | **19/19** |
| P2 | `npm run test:pg-p2` | **18/18** |
| Auth | `npm run test:auth` | **16/16** |
| Ledger 0006 | `npm run test:ledger` | **17/17** |
| Economía | `npm run test:economy-core` | **46/46** |
| E2E | `npm run test:e2e` | **OK** |
| Demo | `npm run demo` | **OK** |
| Suite completa | `npm run test:all` | **EXIT 0** |

### Cambios verificados

- `0006_ledger_integrity.sql`: triggers diferidos de cuadre y reconciliación,
  inmutabilidad y marca `economy_world_bootstrap`.
- `EconomyStore`: bootstrap atómico con lock asesor; lectura sin bootstrap
  devuelve `world_not_bootstrapped`; cartera ausente lanza corrupción.
- `resolveEconomyRuleSet`: TEST_ONLY en development/test, staging explícito,
  producción prohibida; checksum guardado.
- CADECA: presión de mercado desde `economy_market_observation`; tasa histórica.
- Reposición: `restockUnits`, stock de referencia y presupuesto.
- Worker: `scheduleEconomyCycleJobs` antes del bucle; ventana actual y siguiente.
- Dinero: `mulBp`/`ratioBp` con `BigInt`; sin punto flotante.

### Demo reproducida

```text
[demo] migraciones aplicadas: 6
[demo] economía inicializada (bootstrap atómico)
[demo] saldo inicial CUP: 5000
[demo] ajuste auditado: +10000 CUP, diario ...
[demo] compra: 1 × aceite, impuesto 600, total 12600
[demo] saldo final CUP: 2400
[demo] diario ...: 3 líneas, suma 0
[demo] evento persistido: world.demo.purchase (...)
[demo] tras reiniciar el pool: saldo CUP 2400
[demo] OK: flujo vertical completo y persistente
```

### Corrección de infraestructura de pruebas

`startPostgres` registra un gancho `exit` síncrono que detiene el cluster
embebido y elimina su directorio. Antes, un `process.exit()` en un laboratorio
dejaba el proceso `postgres` vivo y el siguiente laboratorio fallaba al chocar
con el puerto/directorio. Verificado con `npm run test:all` completo y 0
procesos huérfanos al final.

### Limitaciones que siguen vigentes

- No se empujó a `main` (403 de permisos).
- No se desplegó Cloudflare ni se verificó Neon en esta sesión.
- NPC, misiones, social, producción, metabolismo persistido y siesta persistida
  siguen pendientes.
