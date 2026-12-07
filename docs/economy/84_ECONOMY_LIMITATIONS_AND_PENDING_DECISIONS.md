# 84 — Limitaciones conocidas y decisiones pendientes de la economía

**Estado:** honesto y al día con el código. Nada de lo listado como hecho se
documenta como completo sin estarlo.

## 1. Decisiones de producto respetadas y conflicto registrado

- **CADECA**: la misión original describía un cambio CUP↔NEM. El repositorio
  (docs 25/41/44, aprobados) define NEM→CUP-R unidireccional con catálogo
  restringido. Se implementa la decisión del repositorio y se registra el
  conflicto en DECISION_LOG: una conversión a CUP sería ventaja económica
  comprada, contraria al principio de no pay-to-win del producto.
- **Pagos reales**: no se implementa ninguna pasarela. El diseño queda
  preparado (NEM se acredita solo por ajuste administrativo auditado hasta
  que PAYMENT-001 supere sus gates legales).

## 2. Limitaciones técnicas de este primer tramo

| # | Limitación | Impacto | Camino previsto |
|---|---|---|---|
| 1 | La economía NPC nacional completa (doc 56: fábricas, recetas, cadenas, hogares por cohortes en el juego) sigue siendo simulación de laboratorio; el juego tiene los mercados de jugador/estatal | El mundo "vivo" a nivel de juego aún no produce NPC por sí mismo | El runtime ya soporta los ciclos; el catálogo data-driven de doc 56 §4 es el siguiente tramo |
| 2 | `property_ref` de vivienda es opaco: el módulo de propiedades no existe | La liquidación contable está lista, la titularidad física no | El módulo de vivienda llamará `housingTransfer` |
| 3 | Inventario por producto sin lotes/perecibilidad | No hay deterioro ni trazabilidad por lote en el juego | Extender `economy_inventory` (el lab ya modela pérdidas) |
| 4 | Contadores diarios por fecha UTC del servidor, no por día de juego (doc 45 §8) | Un cambio de día de juego no coincide con el calendario | Migrar a period IDs del reloj del mundo cuando el dominio los exponga |
| 5 | Reparto de impuesto entre comprador/vendedor pactado en contrato (doc 30 §3) no implementado: siempre paga el comprador | Caso de uso menor documentado | Parámetro de regla cuando se apruebe |
| 6 | Rate limiting específico de endpoints económicos ausente | Depende del límite general de la API | Añadir tras el benchmark de carga (SERVER-001) |
| 7 | Tasa CADECA automática del worker es una deriva acotada del RNG, no el índice de cesta del doc 25 §3 | La tasa viva no refleja poder adquisitivo real | Calibrar con datos del mercado estatal (observaciones ya se registran) |
| 8 | La revisión manual de tasa con dos aprobadores no existe | Solo existe la vía automática | Requiere RBAC de administración |
| 9 | CI remoto: la rama está validada en local; GitHub Actions corre al publicar | La evidencia CI queda pendiente del push | El PR ejecutará los workflows existentes |

## 3. Parámetros PENDING relevantes (doc 44, siguen sin resolverse solos)

- ECON-001 (tasa NEM→CUP-R): la v0 TEST_ONLY existe; falta aprobación.
- ECON-003 (salarios/precios/impuestos/rentas): el juego ya los hace
  configurables y versionados; los valores siguen TEST_ONLY.
- ECON-004 (impuesto inmobiliario): mecanismo completo, tasa v0 = 400 bp
  TEST_ONLY, pendiente de decisión.
- ECON-005 (tarifas de energía/agua): no implementadas (facturas no habilitadas).
- REM-003/004 (remesas): la infraestructura del laboratorio existe; el juego
  no las paga todavía.
- EVENT-001 (recompensas): la vía auditada existe (`adminAdjust`); el
  presupuesto y antifarming siguen PENDING.
- BANK-001/002/003 (ahorro/préstamos/garantías): DISABLED/PENDING/DEFERRED
  como en el registro; el ledger ya soportaría el asiento de préstamo.
- SOCIAL-001 (límites de regalos/transferencias): implementado con un rango
  v0 (1,00–50 000,00 CUP, 20/día, TEST_ONLY) que deberá calibrarse.

## 4. Deuda documentada

- Numeración: el 54 está duplicado entre ramas (ver doc 77 §4); resolver al
  integrar PR #5.
- El plan de ledger provincial (PR #8) adelanta `financial_institutions` con
  UUID; este núcleo usa códigos estables (`BCN`, `NEMESIS_BANK`,
  `TREASURY`). La conciliación de ambos modelos es decisión de arquitectura
  cuando el modelo territorial se apruebe.

## 5. Criterios de aceptación de la misión: estado

| Criterio | Estado |
|---|---|
| Auditoría terminada | Sí (doc 77) |
| Decisiones económicas importantes definidas | Sí (docs 78-79; conflicto CADECA registrado) |
| Modelo CUP/NEM especificado | Sí (doc 78 §2) |
| Contabilidad consistente y verificable | Sí (28/28 + 46/46 + vista de conciliación) |
| Fuentes y salidas de dinero identificadas | Sí (doc 78 §7) |
| Mercados con reglas claras | Sí (doc 79 §2-3) |
| Empresas y producción con reglas coherentes | Macro: laboratorio; juego: tramo pendiente (limitación 1) |
| NPC participan en el modelo | Macro: sí (hogares por cohortes); juego: pendiente (limitación 1) |
| CADECA sin arbitraje infinito | Sí (doc 79 §1, probado) |
| Impuestos y tesorería definidos e implementados | Sí (doc 79 §4-5) |
| Simulador determinista | Sí (semilla fija reproduce serie; regresión dorada) |
| Problemas previos resueltos o documentados | Documentados con evidencia (doc 77 §3, 81) |
| Pruebas económicas/seguridad/integración verdes | Sí (doc 83) |
| Contratos claros para integración | Sí (doc 80) |
| Documentación coincide con el código | Sí (verificada contra los archivos reales) |
| Sin errores críticos conocidos | Sí (limitaciones listadas, ninguna crítica abierta) |
