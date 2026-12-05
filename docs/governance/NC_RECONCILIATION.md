# Reconciliación de numeración NC — Fase A / Economía / Laboratorio / Runtime

**Rama de gobierno:** `governance/nc-reconciliation`
**Base:** `main@62fd86a22a70a3a8210b2ae1dc832f7e9b7e6e4d`
**Fecha:** 2026-12-05

## Distribución de referencia (autoritativa)

| Bloque | Rango NC | Contenido |
|---|---|---|
| Fase A | NC-074 a NC-081 | Identidad, visión, sostenibilidad, gates, arquitectura base |
| Economía nacional y fundación headless | NC-082 a NC-090 | Ledger, monedas (CUP/NEM/CUP-R), economía |
| Autorización del laboratorio y condición TEST_ONLY | NC-091 y NC-092 | Decisiones del laboratorio (trasladadas desde NC-074/075 de PR #5) |
| Propuestas del runtime | NC-093 a NC-097 | Propuestas del núcleo de ejecución (todavía propuestas) |

## Contenido real de NC-074/075 en main

Verificado leyendo `docs/DECISION_LOG.md` en `main@62fd86a`:

- **NC-074** (2026-12-04): Identidad oficial de NÉMESIS CUBA — «el mundo que recuerda». Aprobada por el propietario. Canónica en documentación.
- **NC-075** (2026-12-04): Visión de destino — simulador social de vida inspirado en Cuba contemporánea, abierto al mundo; sostenibilidad comunitaria voluntaria y transparente. Deshabilita monetización comercial hasta nueva aprobación.

Estas dos entradas son decisiones de identidad y visión/sostenibilidad comunitaria, parte de Fase A (NC-074 a NC-081). No son decisiones de autorización del laboratorio ni de condición TEST_ONLY.

## Reconciliación con PR #5

La PR #5 documentaba decisiones del laboratorio numeradas como NC-074/075, que colisionaban con las entradas existentes en `main`. La resolución registrada en PR #5 fue trasladar las decisiones del laboratorio a **NC-091/092**.

Por tanto:
- NC-074/075 en `main` permanecen sin cambio (identidad/visión, Fase A).
- Las decisiones del laboratorio de PR #5 se referencian como NC-091/092.
- No se renumeran NC-074...081 (Fase A).
- No se renumeran NC-082...090 (economía).
- No se renumeran NC-093...097 (propuestas de runtime).

## Tabla de correspondencias anterior → definitiva

| Anterior (PR #5 / rama laboratorio) | Definitiva | Motivo |
|---|---|---|
| NC-074 (lab) | NC-091 | Conflicto con NC-074 de main (identidad) |
| NC-075 (lab) | NC-092 | Conflicto con NC-075 de main (visión) |
| NC-076...083 (Fase A propuesto) | NC-076...081 (sin cambio) | No renumerar Fase A |
| NC-084/085 (lab propuesto) | NC-091/092 | Ya asignados |
| NC-086...090 (runtime propuesto) | NC-093...097 | Ya asignados como propuestas |

## Referencias escaneadas

Se escanearon todas las referencias `NC-###` en:
- `docs/DECISION_LOG.md` (main y ramas relevantes)
- Documentos 51-54 (Fase A)
- `docs/operations/CI_SETUP.md`
- Documentos económicos 54-55
- Documentos 56-57
- Documentos 58-59
- Índices, estados actuales y descripciones de PR #1, #4, #5, #6

## Referencias cruzadas actualizadas

Las referencias en documentos de la rama `feature/foundation-phase1-runtime` que mencionan
NC-074/075 en contexto de laboratorio deben actualizarse a NC-091/092. Las referencias
a NC-074/075 como decisiones de identidad/visión permanecen sin cambio.

## Condición

Esta rama de gobierno es solo documental. No modifica `main`, no hace merge, no fuerza
actualizaciones de ramas. La PR #6 permanece en Draft.
