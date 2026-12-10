# Estado y aceptación

**Corte:** 2026-12-10. **Base:** `main` @ `71e9eae`.

## Fuentes

| Documento | Función | Estado |
|---|---|---|
| `CURRENT_STATUS.md` | Estado vigente del producto, lo verificado, lo parcial y lo bloqueado. | **VIGENTE** |
| `42_IMPLEMENTATION_READINESS_CHECKLIST.md` | Snapshot de aceptación 2026-12-10 en §0; las secciones F0–F10 y el addendum NC-067 son históricos. | **VIGENTE en §0 / CONTEXTO en el resto** |
| `44_PARAMETER_REGISTRY_AND_CONFIG_GATES.md` | Parámetros, valores pendientes y gates de configuración. | **CANÓNICO** |
| `../audit/TEST_EVIDENCE_2026-12-10.md` | Comandos, resultados y límites de la última auditoría. | **EVIDENCIA** |
| `../audit/REPOSITORY_STATUS.md` | Estado del repositorio, GitHub, ramas y riesgos. | **VIGENTE** |
| `../audit/FINDINGS_REGISTER.md` | Hallazgos `AUD-001`–`AUD-021`. | **VIGENTE** |
| `50`, `59`, `60`, `62`, `66`, `67`, `68`, `69`, `70`, `72`, `74`, `76` | Informes de fases anteriores. | **CONTEXTO** |
| `DAILY_REVIEW_LOG.md` | Registro cronológico de revisión. | **HISTÓRICO** |

## Estados permitidos

- `SPECIFIED`: especificado, sin código.
- `IMPLEMENTED`: código integrado en una rama o en `main`.
- `VERIFIED`: pruebas reproducibles PASS y evidencia enlazada.
- `APPROVED_FOR_RELEASE`: funcionalidad, seguridad, privacidad, licencia, legalidad y operación aprobadas.
- `BLOCKED` / `DEFERRED` / `REOPENED`: bloqueada, diferida o invalidada.

No se marca `VERIFIED` por documentación o compilación solamente. Un CI verde de una rama no se hereda tras un rebase. Los informes históricos no se actualizan salvo para corregir una contradicción peligrosa; se etiquetan como `CONTEXTO`.

## Regla de precedencia

1. `CURRENT_STATUS.md` para el estado vigente.
2. `42` §0 para el snapshot de aceptación de la fecha.
3. `44` para parámetros y gates.
4. `../audit/TEST_EVIDENCE_2026-12-10.md` para la evidencia ejecutada.
5. Los informes históricos solo como contexto.
