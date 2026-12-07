# Estado real del repositorio — 2026-12-07

**Rama auditada:** `integration/verified-backend-foundation`
**Base:** `feature/economy-core` @ `4899ba4` (PR #21) + `main` @ `e7fb013` + kernel + infra
**Regla:** este documento distingue lo **verificado** de lo **implementado**, lo
**parcial** y lo **documentado**. No se marca VERIFIED por compilar ni por existir un documento.

## 1. Punto de partida real

- `main` es **solo documentación**. No contiene `package.json`, `db/`, `packages/`,
  `services/` ni `apps/`. Por tanto, `main` no es todavía una base backend ejecutable.
- El código verificado está en ramas con PR Draft. La rama de integración parte de
  `feature/economy-core` (PR #21), que contiene la cadena Fase A → runtime → P1 → P2 →
  P2.1 → economía.
- **Nada se fusionó a `main`.** AGENT_GUIDE §2 exige autorización explícita del propietario.
  La entrega es una rama + PR Draft con evidencia reproducible.

## 2. Evidencia ejecutada en esta rama

| Comprobación | Comando | Resultado |
|---|---|---|
| Instalación reproducible | `npm ci` | PASS |
| Build de todos los workspaces | `npm run build` | PASS (incluye kernel, web, api, worker) |
| Lint | `npm run lint` | PASS (0 errores; se corrigieron 8 del kernel) |
| Formato | `npm run format:check` | PASS |
| Pruebas de workspace | `npm test` | **211/211 PASS** |
| Laboratorio económico PostgreSQL real | `npm run test:economy-core` | **46/46 PASS** (PG 17.12) |
| Laboratorio P1 | `npm run test:pg-p1` | **19/19 PASS** |
| Laboratorio P2 | `npm run test:pg-p2` | **18/18 PASS** |
| Laboratorio de identidad | `npm run test:auth` | **16/16 PASS** |
| Auditoría de dependencias de producción | `npm audit --omit=dev` | **0 vulnerabilidades** |
| Auditoría completa (incluye dev) | `npm audit` | 7 (5 moderate, 2 critical) en `vitest`/`tinypool`/`glob`/`minimatch`; el arreglo exige `vitest@5` (cambio mayor) |

**Total de pruebas ejecutadas: 310** (211 + 46 + 19 + 18 + 16).
No se ejecutó el E2E de Chromium en esta sesión; el workflow del PR #21 sí lo tiene en verde
sobre su HEAD, pero **no se hereda** ese resultado a esta rama.

## 3. Matriz de capacidades frente a la misión

| Dominio | Estado | Evidencia / límite |
|---|---|---|
| Identidad, registro, login, sesiones | VERIFIED | Argon2id, sesiones opacas, CSRF, revocación, rate limit; 16/16 auth lab |
| Jugador y personaje | VERIFIED (alcance P2) | Un personaje activo por cuenta; `player_id` derivado de la sesión, nunca del cliente |
| Movimiento autoritativo | VERIFIED | Intención + `If-Match` + `Idempotency-Key` + secuencia; 18/18 P2 lab |
| Mundo | PARCIAL | Zona de prueba y posiciones; no existe el mapa completo de Cuba ni territorios jugables |
| Reloj del mundo | PARCIAL | Tick entero 1:1 con tiempo real, epoch persistido y recuperación; no hay pausa persistida por siesta |
| Siesta de 30 s | PARCIAL | Reglas puras implementadas y probadas en `@nemesis/domain` (8 pruebas); **falta persistencia, API y consumo por el reloj** |
| Metabolismo (energía/hambre) | PARCIAL | Solo cálculo puro de desgaste/recuperación; no hay tabla de estado ni tick de metabolismo |
| Economía y ledger | VERIFIED | Doble partida, inmutabilidad, idempotencia, concurrencia, reconciliación; 46/46 PG |
| CUP / NEM / CADECA | VERIFIED (decisión vigente) | CADECA es **NEM→CUP-R unidireccional**; NEM permanece apagada; no hay ruta a CUP |
| Mercado estatal y Revolico | VERIFIED | Precios, impuestos, comisión, escrow de existencias, anti-manipulación |
| Vivienda | VERIFIED (lógica) | Compra/venta con impuesto exactamente una vez y escrow; sin capa visual |
| Empresas y producción | NO IMPLEMENTADO | Solo simulación de laboratorio; no hay servicio productivo ni nómina |
| Gobierno | PARCIAL | Instituciones, tesorería, impuestos y administración; no hay presupuesto ejecutado ni políticas completas |
| Motor de reglas | PARCIAL | `economy-v0` versionada y **TEST_ONLY**; no hay motor genérico de políticas |
| NPC AI | NO IMPLEMENTADO | Solo una referencia en pruebas del kernel; no hay servicio, memoria ni decisiones |
| IA de gobierno | NO IMPLEMENTADO | Sin propuestas, aprobación ni ejecución auditada |
| Misiones, eventos, social | NO IMPLEMENTADO | No hay tablas, servicios ni endpoints |
| Auditoría y administración | PARCIAL | Auditoría administrativa y observabilidad económica; no hay servicio general de auditoría de acciones |
| Kernel | PARCIAL | `@nemesis/kernel` integrado: registry, buses, orquestador, health y laboratorio causal TEST_ONLY; buses en memoria, sin adaptadores de dominio ni persistencia propia |
| API | PARCIAL | Fastify con auth, movimiento y economía; faltan NPC, misiones, social, vida y gobierno completo |
| Base de datos | VERIFIED (0001–0005) | Migraciones desde vacío, upgrade sobre P2, reejecución, checksum y rollback probados; no hay 0006 de vida |
| Cloudflare | DOCUMENTADO | Solo documentación y placeholders; no hay `wrangler.toml`, binding Hyperdrive, preview ni despliegue |
| Neon | DOCUMENTADO | Placeholders en `.env.example`; no se creó ni verificó ninguna base remota |
| Frontend | PARCIAL | Shell web, panel de auth y zona Phaser de prueba; no es el juego visual final |

## 4. Qué está terminado y qué no

**Terminado y verificado**
- Cadena de identidad → sesión → personaje → movimiento autoritativo.
- Núcleo contable de doble partida con idempotencia, concurrencia y reconciliación.
- CADECA, mercado estatal, Revolico, impuestos, tesorería y vivienda.
- Migraciones 0001–0005 reproducibles y probadas contra PostgreSQL real.
- Kernel como paquete con contratos y pruebas; lint corregido.
- Regla de siesta de 30 s a nivel de dominio, con pruebas.

**Parcial**
- Reloj/mundo: no existe pausa persistida ni mapa nacional.
- Metabolismo: sin estado persistido ni tick.
- Gobierno/reglas: base económica, no motor de políticas completo.
- Auditoría: administrativa, no general.
- API: falta el contrato de los dominios no implementados.

**No implementado**
- NPC AI y IA de gobierno.
- Misiones, eventos, social y recompensas.
- Producción/empresas/nómina.
- Cloudflare/Neon operativos.
- Frontend visual del juego.

## 5. Bloqueos reales

1. **Autorización de fusión:** AGENT_GUIDE §2 prohíbe fusionar a `main` sin decisión del
   propietario. La rama y el PR quedan preparados; no se auto-fusiona.
2. **Credenciales de Cloudflare/Neon:** no hay token ni recurso aprovisionado. No se inventó
   un despliegue. Falta `wrangler.toml`, Hyperdrive y secretos del propietario.
3. **Alcance restante:** NPC, misiones, social, producción y metabolismo persistido requieren
   migraciones nuevas (0006+) y contratos de API; no se pueden declarar terminados.
4. **Dependencias de desarrollo:** las 2 vulnerabilidades críticas restantes son de
   `vitest`/`tinypool` y exigen un salto mayor a `vitest@5`; no se aplicó a la fuerza.

## 6. Siguiente orden de trabajo

1. Revisión y autorización del propietario sobre este PR.
2. Resolver la colisión de IDs NC-074/075 con `governance/nc-reconciliation`.
3. Migración 0006: estado de vida (energía/hambre), siestas y pausa del reloj; API y tick.
4. Servicio de misiones/eventos con recompensas idempotentes y asientos contables.
5. Servicio social (visitas, regalos, reputación) con validación de servidor.
6. NPC AI con memoria, percepción y decisiones deterministas; adaptador LLM opcional.
7. Producción/empresas/nómina sobre el ledger existente.
8. Cloudflare/Neon: Wrangler, Hyperdrive, preview aislada y verificación post-despliegue.
9. E2E de Chromium sobre esta rama y regeneración de `CURRENT_STATUS.md`.
