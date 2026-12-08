# Estado actual de NÉMESIS CUBA

**Fecha de corte:** 2026-12-08.
**Rama de trabajo:** `main` (PR #23 fusionado).
**Fuente de verdad:** código + pruebas ejecutadas; este documento resume, no sustituye
`docs/audit/REPOSITORY_STATUS.md`.

## 1. Entrega actual

- Backend modular ejecutable: API Fastify, worker, kernel, runtime, dominio y
  economía/ledger.
- Migraciones 0001–0007 reproducibles desde vacío y sobre versiones anteriores.
- `npm run demo` ejecuta un flujo vertical real contra PostgreSQL y verifica
  persistencia tras reiniciar el pool.
- `npm run test:all` termina en 0: build, 251 pruebas de workspace, 128 pruebas de
  laboratorios PostgreSQL, E2E de navegador y demo.
- El backend está integrado en `main`; CI de `main` ejecuta la misma batería.

## 2. Verificado

| Área | Estado |
|---|---|
| Identidad, registro, login, sesiones | PASS (16 auth lab) |
| Movimiento autoritativo | PASS (18 P2 lab) |
| Ledger de doble partida, idempotencia, reconciliación | PASS (46 economy + 17 ledger) |
| Reloj, vida, siesta, inventario y auditoría | PASS (8 unit + 5 API + 12 game lab) |
| Administración por `ADMIN_TOKEN` | PASS (deny-by-default) |
| CADECA, mercado estatal, Revolico, vivienda | PASS |
| Worker y ciclos económicos | PASS (11 unitarias + laboratorio) |
| Migraciones y bootstrap atómico | PASS |
| E2E web | PASS |
| Demo backend | PASS |

## 3. Parcial o pendiente

- Mundo: zona de prueba, sin mapa nacional.
- Metabolismo: energía/hambre persistidos; falta alimentación y tick del worker.
- Gobierno/reglas: base económica; falta motor genérico de políticas.
- NPC: motor determinista implementado y probado; faltan persistencia, percepción y endpoints.
- IA de gobierno, misiones, social, producción/empresas: **no implementados**.
- Cloudflare: Worker `nemesis-cuba-edge` desplegado; assets 200 y `/api/health` 200 contra la API de esta sesión. El backend no tiene hosting duradero.
- Neon: proyecto `crimson-mode-01412023` verificado con PostgreSQL 17.12, migraciones y escrituras reales.

## 4. Bloqueos

1. Cloudflare: Worker y assets publicados; backend enlazado temporalmente a esta sesión, sin hosting duradero.
2. Neon: base verificada hasta 0006; falta aplicar 0007, backups y hosting duradero.
3. Fases 6–7 requieren migraciones y servicios nuevos (NPC persistido, misiones, social, producción).

## 5. Comandos

```bash
npm run build
npm run demo
npm run test:all
```

Guías:

- `docs/operations/LOCAL_DEVELOPMENT.md`
- `docs/architecture/FRONTEND_CONTRACT.md`
- `docs/testing/TEST_MATRIX.md`
- `docs/roadmap/PHASES_AND_ACCEPTANCE.md`
- `docs/operations/CLOUDFLARE_DEPLOYMENT.md`
