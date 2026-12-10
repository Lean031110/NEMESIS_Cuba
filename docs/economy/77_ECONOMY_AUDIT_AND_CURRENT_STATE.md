# 77 — Auditoría del estado económico y núcleo implementado

> **Estado documental:** CONTEXTO HISTÓRICO. Este documento describe una fase anterior y no es fuente de estado vigente. Prevalece `docs/status/CURRENT_STATUS.md`; la evidencia actual está en `docs/audit/TEST_EVIDENCE_2026-12-10.md`.

**Estado:** auditoría VERIFIED el 2026-12-07 con ejecución real, no lectura de documentación.
**Rama:** `feature/economy-core` (base `feature/p2-account-auth-browser-e2e`, PR #18).
**Relacionado:** docs 04, 25, 30, 31, 37, 41, 44, 45, 54/55/56 (rama `feature/economy-simulation-lab` y `docs/national-economy-world-foundation`), PHASE2_IDENTITY_AND_LEDGER_PLAN (PR #8).

## 1. Método

La auditoría ejecutó el código, no lo leyó: clonado completo del repositorio,
re-ejecución de las 66 pruebas del laboratorio 1.1.0, lectura de los informes
de la campaña previa (doc 55) y de todas las ramas abiertas con trabajo
económico. Ninguna cifra de este documento proviene de documentación no
verificada.

## 2. Inventario con evidencia

| Componente | Ubicación | Estado al empezar | Estado al terminar |
|---|---|---|---|
| Laboratorio de simulación económica 1.1.0 | `tools/economy-lab` (rama PR #4, basada en un `main` obsoleto de solo documentación) | VERIFIED pero **aislado**: no existía en la cadena viva del juego (P1→P2) | **Portado a la cadena viva como v1.2.0** (66/66 pruebas, sin cambios de comportamiento; +5 escenarios de misión y suite de misión) |
| Cadena viva del juego (runtime determinista, API Fastify con auth, worker durable, PostgreSQL 0001→0004) | PRs #15→#17→#18 | **Sin ningún módulo económico**: sin ledger, sin cuentas de jugador, sin mercados, sin CADECA, sin Tesorería | Recibe `0005_economy_core` + `@nemesis/economy` + `@nemesis/economy-store` + rutas/servicios/worker |
| Documentos canónicos de economía (25, 30, 31, 37, 41, 56) | `docs/` | SPECIFIED (diseño aprobado, sin implementación) | Implementados en su primer tramo jugable; el resto sigue SPECIFIED y está listado en el doc 84 |
| Plan de ledger provincial (libros por banco territorial) | PR #8, conceptual | SPECIFIED, pendiente del modelo territorial | Honrado en el modelo de datos (`institution`/`book`/`territory_code='national'`): la segregación provincial será un cambio de datos, no de esquema |

## 3. Problemas de la campaña anterior que persistían y su tratamiento

El doc 55 documentó los hallazgos del motor 1.1.0. Esta misión los volvió a
ejecutar y clasificó:

1. **Deflación estructural** (mediana −75 % anualizada a 90 días): persiste.
   No es un defecto contable: los precios convergen al coste unitario porque
   la producción repone la demanda efectiva. La suite de misión (doc 81)
   confirma −27 % a −40 % anual a 365 días con el libro cuadrado. Tratamiento:
   la decisión fiscal (ECON-003, PENDING en doc 44) es la palanca; el
   escenario `fiscal-balanced` del laboratorio ya la ejercita.
2. **Agotamiento de la Tesorería** (5 M → 22 K CUP en un año sin impuestos):
   persiste en el baseline sin impuestos. La implementación del juego sí da a
   la Tesorería ingresos reales (impuesto estatal de ventas, impuesto de
   transmisión inmobiliaria, comisión de Revolico) contabilizados en
   `TREASURY_TAXES_INCOME`, y el cierre de período los agrega.
3. **Gini alto y creciente** (0,60→0,76): persiste en el laboratorio; la
   transferencia universal sigue siendo decisión del propietario (doc 44
   ECON-003). El juego ya ofrece la infraacción contable para ejecutarla
   cuando se apruebe.
4. **Escasez de alimentos no cubierta**: persiste; el racionamiento por precio
   sigue siendo el mecanismo visible. El mercado estatal del juego acota la
   reposición al nivel de referencia (`planRestock`) y paga cada unidad al
   sector exterior: no hay grifo infinito.
5. **Contabilidad**: 36/36 escenarios cuadrados en la campaña previa; la suite
   de misión re-ejecutada (28 ejecuciones) mantiene 14/14 conciliados.

## 4. Contradicciones detectadas y resolución

| Contradicción | Resolución |
|---|---|
| La misión de producto describe CADECA como cambio CUP↔NEM; los docs 25/41/44 (aprobados) definen NEM→CUP-R unidireccional con catálogo restringido | **Se respeta la decisión del repositorio.** Una conversión a CUP compraría ventaja económica (pay-to-win) y violaría el principio de sustitución del doc 41 §12. No existe ruta CUP-R→CUP ni CUP-R→NEM: ni en tipos, ni en endpoints, ni en pruebas (el exploit `cupr-leak` del laboratorio sigue bloqueándola). Registrado en DECISION_LOG. |
| El número de documento 54 se usa dos veces (PHASE_A_OWNER_AUDIT en la cadena viva vs ECONOMIC_SIMULATION_LAB en la rama PR #5) | No se toca (PR ajena abierta); los documentos de esta misión usan 77-84. Colisión documentada para cuando PR #5 se integre. |
| El laboratorio 1.1.0 vivía fuera del monorepo vivo | Portado tal cual + versionado 1.2.0; su calidad ahora la exige el mismo lint/formato/typecheck del monorepo (23 errores corregidos, comportamiento intacto verificado por la regresión dorada). |

## 5. Qué existe ahora (resumen técnico; detalles en 78-80)

- **Migración `0005_economy_core.sql`**: instituciones, libros por divisa, plan
  de cuentas, diario/asientos con trigger diferido de cuadre, idempotencia de
  operaciones, reglas versionadas, tasas CADECA, mercado estatal, Revolico con
  escrow, transmisiones de vivienda, ajustes administrativos, períodos
  fiscales, observaciones de mercado y vista de conciliación.
- **`@nemesis/economy`** (reglas puras, 28 pruebas) y **`@nemesis/economy-store`**
  (implementación PostgreSQL autoritativa).
- **API** (`services/api`): 13 endpoints económicos con `Idempotency-Key`
  obligatorio y errores tipados; administración con proveedor propio
  deny-by-default.
- **Worker**: tres ciclos durables (reposición, revisión de tasa, cierre de
  período) decididos en el motor determinista y aplicados en el ledger por un
  consumidor de outbox idempotente.
- **Laboratorio `tools/economy-core`**: 46 pruebas de integración contra
  PostgreSQL 17 real, incluidos exploits deliberados y el ciclo completo de la
  migración 0005 (upgrade sobre base P2, reejecución, checksum y rollback).

## 6. Evidencia exacta de esta auditoría

| Verificación | Resultado |
|---|---|
| Pruebas del laboratorio 1.1.0 re-ejecutadas antes de tocar nada | 66/66 PASS (79,8 s) |
| `npm test` (workspaces) tras la implementación | 194/194 PASS |
| `tools/economy-core` (PostgreSQL 17 real) | 46/46 PASS |
| Laboratorios de regresión P1/P2/auth | 19/19, 18/18, 16/16 PASS |
| `npm run lint` / `format:check` / `scan-secrets` | 0 errores / OK / 0 secretos |
| Suite de misión (14 escenarios × 2 semillas × 365 días) | 28 ejecuciones, 14/14 conciliadas |
